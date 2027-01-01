import {useCallback, useMemo} from 'react';
import type {Note} from '../types/notebook';
import {computeBacklinks} from '../utils/backlinksUtils';

export function useNoteLinks(notes: Note[], selectedNoteId: string | null) {
  const backlinks = useMemo(
    () => computeBacklinks(notes, selectedNoteId),
    [notes, selectedNoteId],
  );

  const linkableNotes = useMemo(
    () =>
      notes
        .filter((n) => n.trashedAt === null)
        .map((n) => ({
          id: n.id,
          title: n.title,
          notebookId: n.notebookId,
        })),
    [notes],
  );

  const getNoteLinkInfo = useCallback(
    (targetId: string) => {
      const found = notes.find((n) => n.id === targetId);
      if (!found) {
        return {title: '', exists: false, trashed: false};
      }
      return {
        title: found.title.trim() || 'Untitled Note',
        exists: true,
        trashed: found.trashedAt !== null,
      };
    },
    [notes],
  );

  return {backlinks, linkableNotes, getNoteLinkInfo};
}
