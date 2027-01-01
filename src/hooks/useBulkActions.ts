import {
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import {saveManyNotes} from '../db/storage';
import type {Note} from '../types/notebook';
import {
  applyBulkTagOperation,
  normalizeTags,
  shouldBulkPin,
} from '../utils/organizationUtils';

interface BulkActionsOptions {
  notes: Note[];
  setNotes: Dispatch<SetStateAction<Note[]>>;
  visibleNotes: Note[];
  inTrash: boolean;
  vaultKeyRef: RefObject<CryptoKey | null>;
  takePendingDraft: (note: Note) => Note;
  markSavedIfIdle: () => void;
}

/** Multi-select state for the note list and the actions on the selected notes. */
export function useBulkActions({
  notes,
  setNotes,
  visibleNotes,
  inTrash,
  vaultKeyRef,
  takePendingDraft,
  markSavedIfIdle,
}: BulkActionsOptions) {
  const [selectMode, setSelectMode] = useState(false);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);

  const exitSelectMode = () => {
    setSelectMode(false);
    setCheckedIds([]);
  };

  useEffect(() => {
    if (inTrash) exitSelectMode();
  }, [inTrash]);

  // Checked notes can drop out of view when the filter or search changes
  const selectedIds = useMemo(() => {
    if (checkedIds.length === 0) return [];
    const activeVisible = new Set(
      visibleNotes.filter((n) => n.trashedAt === null).map((n) => n.id),
    );
    return checkedIds.filter((id) => activeVisible.has(id));
  }, [checkedIds, visibleNotes]);

  const selectedNotes = useMemo(() => {
    if (selectedIds.length === 0) return [];
    const idSet = new Set(selectedIds);
    return notes.filter((n) => idSet.has(n.id) && n.trashedAt === null);
  }, [notes, selectedIds]);

  const toggleSelected = (noteId: string) => {
    setSelectMode(true);
    setCheckedIds((prev) =>
      prev.includes(noteId)
        ? prev.filter((id) => id !== noteId)
        : [...prev, noteId],
    );
  };

  const selectAllVisible = () => {
    setSelectMode(true);
    setCheckedIds(
      visibleNotes.filter((n) => n.trashedAt === null).map((n) => n.id),
    );
  };

  const pickNotes = (targetIds: string[], sourceNotes: Note[]) => {
    const idSet = new Set(targetIds);
    return sourceNotes.filter((n) => idSet.has(n.id));
  };

  const saveUpdated = async (updated: Note[], sourceNotes?: Note[]) => {
    const byId = new Map(updated.map((n) => [n.id, n]));
    setNotes((prev) => (sourceNotes ?? prev).map((n) => byId.get(n.id) ?? n));
    await saveManyNotes(updated, vaultKeyRef.current);
    markSavedIfIdle();
  };

  const moveSelected = async (targetNotebookId: string) => {
    if (selectedIds.length === 0) return;
    const now = Date.now();
    const updated = pickNotes(selectedIds, notes)
      .filter((note) => note.notebookId !== targetNotebookId)
      .map((note) => ({
        ...takePendingDraft(note),
        notebookId: targetNotebookId,
        updatedAt: now,
      }));
    if (updated.length > 0) await saveUpdated(updated);
    exitSelectMode();
  };

  const tagSelected = async (rawTag: string, mode: 'add' | 'remove') => {
    if (selectedIds.length === 0) return;
    const now = Date.now();
    const updated: Note[] = [];
    for (const note of pickNotes(selectedIds, notes)) {
      const prevTags = normalizeTags(note.tags);
      const nextTags = applyBulkTagOperation(prevTags, rawTag, mode);
      const changed =
        nextTags.length !== prevTags.length ||
        nextTags.some((t, i) => t !== prevTags[i]);
      if (!changed) continue;
      updated.push({...takePendingDraft(note), tags: nextTags, updatedAt: now});
    }
    if (updated.length > 0) await saveUpdated(updated);
  };

  const togglePinSelected = async () => {
    if (selectedNotes.length === 0) return;
    const nextPin = shouldBulkPin(selectedNotes);
    const now = Date.now();
    const updated = pickNotes(selectedIds, notes)
      .filter((note) => Boolean(note.isPinned) !== nextPin)
      .map((note) => ({
        ...takePendingDraft(note),
        isPinned: nextPin,
        updatedAt: now,
      }));
    if (updated.length > 0) await saveUpdated(updated);
  };

  const trashNotes = async (targetIds: string[], sourceNotes: Note[]) => {
    const now = Date.now();
    const updated = pickNotes(targetIds, sourceNotes)
      .filter((note) => note.trashedAt === null)
      .map((note) => ({
        ...takePendingDraft(note),
        trashedAt: now,
        updatedAt: now,
      }));
    if (updated.length > 0) {
      await saveUpdated(updated, sourceNotes);
    } else if (sourceNotes.length !== notes.length) {
      setNotes(sourceNotes);
    }
    exitSelectMode();
  };

  return {
    selectMode,
    selectedIds,
    selectedNotes,
    enterSelectMode: () => setSelectMode(true),
    exitSelectMode,
    toggleSelected,
    selectAllVisible,
    moveSelected,
    tagSelected,
    togglePinSelected,
    trashNotes,
  };
}
