import {useCallback, useRef, useState, type RefObject} from 'react';
import {
  getSnapshotsForNote,
  saveManyNotes,
  saveNote,
  saveSnapshotWithCap,
} from '../db/storage';
import type {Note, NoteSnapshot} from '../types/notebook';
import {createId} from '../utils/createId';
import {shouldCreateSnapshot} from '../utils/snapshotUtils';

const AUTOSAVE_DELAY_MS = 300;

/**
 * Debounced note saving. Edits that are not on disk yet live in
 * `pendingNotesRef`, so anything that changes a note outside the editor has to
 * start from `takePendingDraft` or the last keystrokes are lost.
 */
export function useNoteAutosave(
  vaultKeyRef: RefObject<CryptoKey | null>,
  onSnapshotsChange: (noteId: string, snapshots: NoteSnapshot[]) => void,
) {
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);

  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const pendingNotesRef = useRef<Map<string, Note>>(new Map());
  const snapshotCacheRef = useRef<Map<string, NoteSnapshot[]>>(new Map());

  const recordSnapshot = useCallback(
    async (note: Note, force = false): Promise<NoteSnapshot[]> => {
      if (note.trashedAt !== null) return [];
      let existing = snapshotCacheRef.current.get(note.id);
      if (!existing) {
        existing = await getSnapshotsForNote(note.id, vaultKeyRef.current);
        snapshotCacheRef.current.set(note.id, existing);
      }
      const now = Date.now();
      if (!shouldCreateSnapshot(note, existing, now, {force})) {
        return existing;
      }
      const snap: NoteSnapshot = {
        id: createId('snap'),
        noteId: note.id,
        title: note.title,
        contentHtml: note.contentHtml,
        createdAt: now,
        updatedAt: now,
      };
      const kept = await saveSnapshotWithCap(snap, vaultKeyRef.current);
      snapshotCacheRef.current.set(note.id, kept);
      onSnapshotsChange(note.id, kept);
      return kept;
    },
    [vaultKeyRef, onSnapshotsChange],
  );

  const flushPendingSaves = useCallback(async () => {
    for (const timer of saveTimersRef.current.values()) {
      clearTimeout(timer);
    }
    saveTimersRef.current.clear();
    const pending = Array.from(pendingNotesRef.current.values());
    pendingNotesRef.current.clear();
    if (pending.length > 0) {
      await saveManyNotes(pending, vaultKeyRef.current);
      for (const n of pending) {
        await recordSnapshot(n);
      }
      setSaveState('saved');
      setLastSavedAt(Date.now());
    }
  }, [vaultKeyRef, recordSnapshot]);

  const scheduleNoteSave = useCallback(
    (updatedNote: Note) => {
      setSaveState('saving');
      pendingNotesRef.current.set(updatedNote.id, updatedNote);
      const existingTimer = saveTimersRef.current.get(updatedNote.id);
      if (existingTimer) clearTimeout(existingTimer);

      const timer = setTimeout(async () => {
        saveTimersRef.current.delete(updatedNote.id);
        const latest = pendingNotesRef.current.get(updatedNote.id);
        pendingNotesRef.current.delete(updatedNote.id);
        if (latest) {
          await saveNote(latest, vaultKeyRef.current);
          await recordSnapshot(latest);
        }
        if (pendingNotesRef.current.size === 0) {
          setSaveState('saved');
          setLastSavedAt(Date.now());
        }
      }, AUTOSAVE_DELAY_MS);

      saveTimersRef.current.set(updatedNote.id, timer);
    },
    [vaultKeyRef, recordSnapshot],
  );

  /** Latest version of a note, including edits that are still waiting to be saved. */
  const peekDraft = useCallback(
    (note: Note): Note => pendingNotesRef.current.get(note.id) ?? note,
    [],
  );

  const cancelPendingSave = useCallback((noteId: string) => {
    const timer = saveTimersRef.current.get(noteId);
    if (timer) {
      clearTimeout(timer);
      saveTimersRef.current.delete(noteId);
    }
    pendingNotesRef.current.delete(noteId);
  }, []);

  /** Like `peekDraft`, but cancels the queued save. The caller must save the result. */
  const takePendingDraft = useCallback(
    (note: Note): Note => {
      const draft = peekDraft(note);
      cancelPendingSave(note.id);
      return draft;
    },
    [peekDraft, cancelPendingSave],
  );

  const markSavedIfIdle = useCallback(() => {
    if (pendingNotesRef.current.size === 0) setSaveState('saved');
  }, []);

  return {
    saveState,
    setSaveState,
    lastSavedAt,
    setLastSavedAt,
    snapshotCacheRef,
    recordSnapshot,
    flushPendingSaves,
    scheduleNoteSave,
    peekDraft,
    cancelPendingSave,
    takePendingDraft,
    markSavedIfIdle,
  };
}
