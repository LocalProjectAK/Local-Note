import type {
  Note,
  NoteSortOrder,
  Notebook,
  SidebarFilter,
} from '../types/notebook';
import {normalizeTags, noteHasTag} from './organizationUtils';

export interface SearchFilterOptions {
  filter: SidebarFilter;
  searchQuery: string;
  sortOrder?: NoteSortOrder;
}

/** Lower case, with H₂O and H2O treated as the same text. */
function foldForSearch(text: string): string {
  return text.normalize('NFKC').toLowerCase();
}

export function filterAndSortNotes(
  notes: Note[],
  notebooksById: Map<string, Notebook>,
  options: SearchFilterOptions,
): Note[] {
  const query = foldForSearch(options.searchQuery.trim());
  const terms = query ? query.split(/\s+/).filter(Boolean) : [];
  const sortOrder: NoteSortOrder = options.sortOrder ?? 'updated_desc';

  const filtered = notes.filter((note) => {
    const isTrashed = note.trashedAt !== null;

    if (options.filter.type === 'trash') {
      if (!isTrashed) return false;
    } else {
      if (isTrashed) return false;
      if (
        options.filter.type === 'notebook' &&
        note.notebookId !== options.filter.notebookId
      ) {
        return false;
      }
      if (
        options.filter.type === 'tag' &&
        !noteHasTag(note, options.filter.tag)
      ) {
        return false;
      }
    }

    if (terms.length === 0) return true;

    const notebookName = notebooksById.get(note.notebookId)?.name ?? '';
    const tagsText = normalizeTags(note.tags)
      .map((t) => `${t} #${t}`)
      .join(' ');
    const haystack = foldForSearch(
      `${note.title}\n${note.plainText}\n${notebookName}\n${tagsText}`,
    );
    return terms.every((term) => haystack.includes(term));
  });

  return filtered.sort((a, b) => {
    if (options.filter.type !== 'trash') {
      const pinDiff = (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
    }

    switch (sortOrder) {
      case 'updated_asc':
        return a.updatedAt - b.updatedAt;
      case 'created_desc':
        return b.createdAt - a.createdAt;
      case 'created_asc':
        return a.createdAt - b.createdAt;
      case 'title_asc': {
        const titleA = a.title.trim() || 'Untitled Note';
        const titleB = b.title.trim() || 'Untitled Note';
        return (
          titleA.localeCompare(titleB, undefined, {
            sensitivity: 'base',
            numeric: true,
          }) || b.updatedAt - a.updatedAt
        );
      }
      case 'title_desc': {
        const titleA = a.title.trim() || 'Untitled Note';
        const titleB = b.title.trim() || 'Untitled Note';
        return (
          titleB.localeCompare(titleA, undefined, {
            sensitivity: 'base',
            numeric: true,
          }) || b.updatedAt - a.updatedAt
        );
      }
      case 'updated_desc':
      default:
        return b.updatedAt - a.updatedAt;
    }
  });
}

export function getSnippet(
  plainText: string,
  searchQuery = '',
  maxLength = 120,
): string {
  const normalized = plainText.replace(/\s+/g, ' ').trim();
  if (!normalized) return 'Empty note';

  const trimmedQuery = foldForSearch(searchQuery.trim());
  if (trimmedQuery) {
    const firstTerm = trimmedQuery.split(/\s+/)[0];
    const idx = foldForSearch(normalized).indexOf(firstTerm);
    if (idx > 32) {
      const start = Math.max(0, idx - 28);
      const slice = normalized.slice(start, start + maxLength);
      return `…${slice}${start + maxLength < normalized.length ? '…' : ''}`;
    }
  }

  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength).trimEnd()}…`;
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year:
      new Date(timestamp).getFullYear() !== new Date(now).getFullYear()
        ? 'numeric'
        : undefined,
  });
}
