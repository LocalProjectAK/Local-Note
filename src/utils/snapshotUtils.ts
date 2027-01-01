import type {Note, NoteSnapshot} from '../types/notebook';

export const SNAPSHOT_INTERVAL_MS = 3 * 60 * 1000;
export const MAX_SNAPSHOTS_PER_NOTE = 10;

export function sortSnapshotsNewestFirst(
  snapshots: NoteSnapshot[],
): NoteSnapshot[] {
  return [...snapshots].sort((a, b) => {
    if (b.createdAt !== a.createdAt) return b.createdAt - a.createdAt;
    return b.updatedAt - a.updatedAt;
  });
}

export function shouldCreateSnapshot(
  note: Pick<Note, 'title' | 'contentHtml' | 'trashedAt'>,
  existingSnapshots: NoteSnapshot[],
  now: number,
  options: {force?: boolean; intervalMs?: number} = {},
): boolean {
  if (note.trashedAt !== null) return false;
  const intervalMs = options.intervalMs ?? SNAPSHOT_INTERVAL_MS;
  const sorted = sortSnapshotsNewestFirst(existingSnapshots);
  const latest = sorted[0];

  if (!latest) {
    const hasTitle = note.title.trim().length > 0;
    const stripped = note.contentHtml.replace(/<[^>]+>/g, '').trim();
    const hasImage = /<img\b/i.test(note.contentHtml);
    return hasTitle || stripped.length > 0 || hasImage;
  }

  const changed =
    latest.title !== note.title || latest.contentHtml !== note.contentHtml;
  if (!changed) return false;

  if (options.force) return true;
  // createdAt is when that version was written, updatedAt is when it was stored
  return now - latest.updatedAt >= intervalMs;
}

export function pruneSnapshotsForNote(
  snapshots: NoteSnapshot[],
  maxCount: number = MAX_SNAPSHOTS_PER_NOTE,
): {kept: NoteSnapshot[]; deleteIds: string[]} {
  const sorted = sortSnapshotsNewestFirst(snapshots);
  const kept = sorted.slice(0, maxCount);
  const deleteIds = sorted.slice(maxCount).map((s) => s.id);
  return {kept, deleteIds};
}
