import {useCallback, type RefObject} from 'react';
import {
  deleteImageRecord,
  deleteNoteRecord,
  deleteSnapshotsForNote,
  saveManyNotes,
} from '../db/storage';
import type {Note, NoteSnapshot, TrashRetentionDays} from '../types/notebook';
import {extractImageIdsFromHtml} from '../utils/imageUtils';
import {
  normalizeTrashedNotes,
  partitionExpiredTrashedNotes,
} from '../utils/trashUtils';

export function useTrashCleanup(
  vaultKeyRef: RefObject<CryptoKey | null>,
  snapshotCacheRef: RefObject<Map<string, NoteSnapshot[]>>,
  cancelPendingSave: (noteId: string) => void,
) {
  const permanentlyDeleteNotes = useCallback(
    async (notesToDelete: Note[], currentNotes: Note[]) => {
      if (notesToDelete.length === 0) return;
      const deleteIds = new Set(notesToDelete.map((n) => n.id));
      const remainingImageIds = new Set<string>();
      for (const note of currentNotes) {
        if (deleteIds.has(note.id)) continue;
        for (const id of extractImageIdsFromHtml(note.contentHtml)) {
          remainingImageIds.add(id);
        }
      }

      const candidateImageIds = new Set<string>();
      for (const note of notesToDelete) {
        for (const id of extractImageIdsFromHtml(note.contentHtml)) {
          if (!remainingImageIds.has(id)) {
            candidateImageIds.add(id);
          }
        }
        snapshotCacheRef.current.delete(note.id);
        cancelPendingSave(note.id);
        await deleteNoteRecord(note.id);
        await deleteSnapshotsForNote(note.id);
      }

      for (const imageId of candidateImageIds) {
        await deleteImageRecord(imageId);
      }
    },
    [snapshotCacheRef, cancelPendingSave],
  );

  /** Deletes notes that are past the retention period and returns the rest. */
  const runTrashMaintenance = useCallback(
    async (
      sourceNotes: Note[],
      retentionDays: TrashRetentionDays,
    ): Promise<Note[]> => {
      const now = Date.now();
      const {notes: normalizedNotes, backfilledNotes} = normalizeTrashedNotes(
        sourceNotes,
        now,
      );
      if (backfilledNotes.length > 0) {
        await saveManyNotes(backfilledNotes, vaultKeyRef.current);
      }
      const {remainingNotes, expiredNotes} = partitionExpiredTrashedNotes(
        normalizedNotes,
        retentionDays,
        now,
      );
      if (expiredNotes.length > 0) {
        await permanentlyDeleteNotes(expiredNotes, normalizedNotes);
      }
      return remainingNotes;
    },
    [vaultKeyRef, permanentlyDeleteNotes],
  );

  return {permanentlyDeleteNotes, runTrashMaintenance};
}
