import type {Note} from '../types/notebook';

export interface BacklinkItem {
  id: string;
  title: string;
  notebookId: string;
}

const NOTE_LINK_ID_RE = /data-note-link-id\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

/**
 * Extracts deduplicated internal note IDs referenced via data-note-link-id
 * inside a note's HTML content.
 */
export function extractNoteLinkIdsFromHtml(html: string): string[] {
  if (!html) return [];
  const found = new Set<string>();
  NOTE_LINK_ID_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = NOTE_LINK_ID_RE.exec(html)) !== null) {
    const id = (match[1] ?? match[2] ?? '').trim();
    if (id) found.add(id);
  }
  return Array.from(found);
}

/**
 * Computes non-trashed notes that link to targetNoteId purely in memory
 * (excludes self-links and trashed notes).
 */
export function computeBacklinks(
  notes: readonly Note[],
  targetNoteId: string | null,
): BacklinkItem[] {
  if (!targetNoteId) return [];
  const results: BacklinkItem[] = [];
  for (const note of notes) {
    if (note.trashedAt !== null || note.id === targetNoteId) continue;
    const ids = extractNoteLinkIdsFromHtml(note.contentHtml || '');
    if (ids.includes(targetNoteId)) {
      results.push({
        id: note.id,
        title: note.title.trim() || 'Untitled Note',
        notebookId: note.notebookId,
      });
    }
  }
  return results.sort((a, b) => a.title.localeCompare(b.title));
}
