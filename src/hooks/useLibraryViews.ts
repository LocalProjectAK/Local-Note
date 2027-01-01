import {useMemo} from 'react';
import type {
  Note,
  NoteSortOrder,
  Notebook,
  SidebarFilter,
} from '../types/notebook';
import {collectTagsWithCounts} from '../utils/organizationUtils';
import {filterAndSortNotes} from '../utils/searchUtils';

interface LibraryViewOptions {
  notes: Note[];
  notebooks: Notebook[];
  filter: SidebarFilter;
  searchQuery: string;
  sortOrder: NoteSortOrder;
}

export function useLibraryViews({
  notes,
  notebooks,
  filter,
  searchQuery,
  sortOrder,
}: LibraryViewOptions) {
  const notebooksById = useMemo(
    () => new Map(notebooks.map((nb) => [nb.id, nb])),
    [notebooks],
  );

  const activeNotesCount = useMemo(
    () => notes.filter((n) => n.trashedAt === null).length,
    [notes],
  );
  const trashNotesCount = notes.length - activeNotesCount;

  const notebookNoteCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notes) {
      if (n.trashedAt === null) {
        counts.set(n.notebookId, (counts.get(n.notebookId) ?? 0) + 1);
      }
    }
    return counts;
  }, [notes]);

  const tagsWithCounts = useMemo(() => collectTagsWithCounts(notes), [notes]);
  const allTagNames = useMemo(
    () => tagsWithCounts.map((entry) => entry.tag),
    [tagsWithCounts],
  );

  const visibleNotes = useMemo(
    () =>
      filterAndSortNotes(notes, notebooksById, {
        filter,
        searchQuery,
        sortOrder,
      }),
    [notes, notebooksById, filter, searchQuery, sortOrder],
  );

  return {
    notebooksById,
    activeNotesCount,
    trashNotesCount,
    notebookNoteCounts,
    tagsWithCounts,
    allTagNames,
    visibleNotes,
  };
}
