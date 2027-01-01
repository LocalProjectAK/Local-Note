import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {
  getSnapshotsForNote,
  saveManyNotes,
  saveSnapshotWithCap,
} from '../db/storage';
import type {Note, NoteSnapshot} from '../types/notebook';
import {createId} from '../utils/createId';
import {shouldCreateSnapshot} from '../utils/snapshotUtils';

const AUTOSAVE_DELAY_MS = 300;

export type SaveState = 'saved' | 'saving' | 'error';

/**
 * Debounced note saving. Edits that are not on disk yet live in
 * `pendingNotesRef`, so anything that changes a note outside the editor has to
 * start from `takePendingDraft` or the last keystrokes are lost.
 */
export function useNoteAutosave(
  vaultKeyRef: RefObject<CryptoKey | null>,
  onSnapshotsChange: (noteId: string, snapshots: NoteSnapshot[]) => void,
) {
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);

  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const pendingNotesRef = useRef<Map<string, Note>>(new Map());
  // The version on disk of each pending note, for the history
  const savedVersionsRef = useRef<Map<string, Note>>(new Map());
  const snapshotCacheRef = useRef<Map<string, NoteSnapshot[]>>(new Map());
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());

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
        createdAt: note.updatedAt,
        updatedAt: now,
      };
      const kept = await saveSnapshotWithCap(snap, vaultKeyRef.current);
      snapshotCacheRef.current.set(note.id, kept);
      onSnapshotsChange(note.id, kept);
      return kept;
    },
    [vaultKeyRef, onSnapshotsChange],
  );

  const writePending = useCallback(
    async (noteIds: string[]) => {
      const drafts: Note[] = [];
      const previous: Note[] = [];
      for (const id of noteIds) {
        const draft = pendingNotesRef.current.get(id);
        if (!draft) continue;
        drafts.push(draft);
        const saved = savedVersionsRef.current.get(id);
        if (saved) previous.push(saved);
        pendingNotesRef.current.delete(id);
        savedVersionsRef.current.delete(id);
      }
      if (drafts.length === 0) return;
      try {
        await saveManyNotes(drafts, vaultKeyRef.current);
      } catch {
        // Full disk or blocked storage: keep the edits so the next save retries
        for (const draft of drafts) {
          if (!pendingNotesRef.current.has(draft.id)) {
            pendingNotesRef.current.set(draft.id, draft);
          }
        }
        for (const saved of previous) savedVersionsRef.current.set(saved.id, saved);
        setSaveState('error');
        return;
      }
      if (pendingNotesRef.current.size === 0) {
        setSaveState('saved');
        setLastSavedAt(Date.now());
      }
      for (const note of previous) {
        // The note itself is safe by now, so a failed history entry is not an error
        await recordSnapshot(note).catch(() => undefined);
      }
    },
    [vaultKeyRef, recordSnapshot],
  );

  // One write at a time: a slow save must not land after a newer one, or after
  // the vault key has changed
  const queueWrite = useCallback(
    (noteIds: string[]) => {
      writeQueueRef.current = writeQueueRef.current.then(() =>
        writePending(noteIds),
      );
      return writeQueueRef.current;
    },
    [writePending],
  );

  /** Saves everything now. Resolves to false if some edits could not be saved. */
  const flushPendingSaves = useCallback(async () => {
    for (const timer of saveTimersRef.current.values()) {
      clearTimeout(timer);
    }
    saveTimersRef.current.clear();
    await queueWrite(Array.from(pendingNotesRef.current.keys()));
    return pendingNotesRef.current.size === 0;
  }, [queueWrite]);

  // Closing or reloading the page inside the autosave delay must not lose text
  useEffect(() => {
    const flush = () => {
      if (pendingNotesRef.current.size > 0) void flushPendingSaves();
    };
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('beforeunload', flush);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flushWhenHidden);
    return () => {
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flushWhenHidden);
    };
  }, [flushPendingSaves]);

  const scheduleNoteSave = useCallback(
    (updatedNote: Note, previousNote: Note) => {
      setSaveState('saving');
      if (!pendingNotesRef.current.has(updatedNote.id)) {
        savedVersionsRef.current.set(updatedNote.id, previousNote);
      }
      pendingNotesRef.current.set(updatedNote.id, updatedNote);
      const existingTimer = saveTimersRef.current.get(updatedNote.id);
      if (existingTimer) clearTimeout(existingTimer);

      const timer = setTimeout(() => {
        saveTimersRef.current.delete(updatedNote.id);
        void queueWrite([updatedNote.id]);
      }, AUTOSAVE_DELAY_MS);

      saveTimersRef.current.set(updatedNote.id, timer);
    },
    [queueWrite],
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
    savedVersionsRef.current.delete(noteId);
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
