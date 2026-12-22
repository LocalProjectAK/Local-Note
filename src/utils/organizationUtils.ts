import type {Note, NoteSortOrder} from '../types/notebook';

export const SORT_PREFERENCE_STORAGE_KEY = 'localnote-note-sort';
export const MAX_TAG_LENGTH = 32;
export const MAX_TAGS_PER_NOTE = 20;

export interface SortOptionMeta {
  value: NoteSortOrder;
  label: string;
  shortLabel: string;
}

export const SORT_OPTIONS: SortOptionMeta[] = [
  {value: 'updated_desc', label: 'Updated (newest)', shortLabel: 'Updated ↓'},
  {value: 'updated_asc', label: 'Updated (oldest)', shortLabel: 'Updated ↑'},
  {value: 'created_desc', label: 'Created (newest)', shortLabel: 'Created ↓'},
  {value: 'created_asc', label: 'Created (oldest)', shortLabel: 'Created ↑'},
  {value: 'title_asc', label: 'Title (A–Z)', shortLabel: 'Title A–Z'},
  {value: 'title_desc', label: 'Title (Z–A)', shortLabel: 'Title Z–A'},
];

const VALID_SORT_ORDERS = new Set<string>(SORT_OPTIONS.map((o) => o.value));

export function isValidSortOrder(value: unknown): value is NoteSortOrder {
  return typeof value === 'string' && VALID_SORT_ORDERS.has(value);
}

export function loadSortPreference(): NoteSortOrder {
  try {
    const raw = window.localStorage.getItem(SORT_PREFERENCE_STORAGE_KEY);
    if (isValidSortOrder(raw)) return raw;
  } catch {
    // Ignore storage errors (private mode / blocked storage)
  }
  return 'updated_desc';
}

export function saveSortPreference(order: NoteSortOrder): void {
  try {
    window.localStorage.setItem(SORT_PREFERENCE_STORAGE_KEY, order);
  } catch {
    // Ignore storage errors
  }
}

export function normalizeTag(raw: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .replace(/^#+/, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/,+/g, '')
    .toLowerCase();
  return cleaned.slice(0, MAX_TAG_LENGTH);
}

export function normalizeTags(tags?: string[]): string[] {
  if (!Array.isArray(tags) || tags.length === 0) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const norm = normalizeTag(raw);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    result.push(norm);
    if (result.length >= MAX_TAGS_PER_NOTE) break;
  }
  return result;
}

export function addTagToList(existing: string[] | undefined, raw: string): string[] {
  const norm = normalizeTag(raw);
  const current = normalizeTags(existing);
  if (!norm || current.includes(norm) || current.length >= MAX_TAGS_PER_NOTE) {
    return current;
  }
  return [...current, norm];
}

export function removeTagFromList(
  existing: string[] | undefined,
  tagToRemove: string,
): string[] {
  const target = normalizeTag(tagToRemove);
  return normalizeTags(existing).filter((t) => t !== target);
}

export function noteHasTag(note: Pick<Note, 'tags'>, tag: string): boolean {
  const target = normalizeTag(tag);
  if (!target || !Array.isArray(note.tags) || note.tags.length === 0) {
    return false;
  }
  return note.tags.some((t) => normalizeTag(t) === target);
}

export interface TagCountEntry {
  tag: string;
  count: number;
}

export function collectTagsWithCounts(notes: Note[]): TagCountEntry[] {
  const counts = new Map<string, number>();
  for (const note of notes) {
    if (note.trashedAt !== null) continue;
    for (const tag of normalizeTags(note.tags)) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({tag, count}))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export function applyBulkTagOperation(
  existing: string[] | undefined,
  rawTag: string,
  mode: 'add' | 'remove',
): string[] {
  return mode === 'add'
    ? addTagToList(existing, rawTag)
    : removeTagFromList(existing, rawTag);
}

/**
 * If any selected note is unpinned, bulk Pin action pins all of them.
 * Only when every selected note is already pinned does it unpin all.
 */
export function shouldBulkPin(selectedNotes: Pick<Note, 'isPinned'>[]): boolean {
  return selectedNotes.some((n) => !n.isPinned);
}
