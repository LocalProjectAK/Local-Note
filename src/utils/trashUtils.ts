import type {Note, TrashPreferences, TrashRetentionDays} from '../types/notebook';

export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const TRASH_RETENTION_STOPS: readonly TrashRetentionDays[] = [
  3,
  7,
  14,
  30,
];

export const DEFAULT_TRASH_RETENTION_DAYS: TrashRetentionDays = 7;

export const DEFAULT_TRASH_PREFERENCES: TrashPreferences = {
  trashRetentionDays: DEFAULT_TRASH_RETENTION_DAYS,
  skipTrashRetentionPrompt: false,
};

export function normalizeTrashRetentionDays(value: unknown): TrashRetentionDays {
  if (value === 3 || value === 7 || value === 14 || value === 30) {
    return value;
  }
  return DEFAULT_TRASH_RETENTION_DAYS;
}

export function normalizeTrashPreferences(
  raw: Partial<TrashPreferences> | null | undefined,
): TrashPreferences {
  return {
    trashRetentionDays: normalizeTrashRetentionDays(raw?.trashRetentionDays),
    skipTrashRetentionPrompt: Boolean(raw?.skipTrashRetentionPrompt),
  };
}

/**
 * Ensures any pre-existing trashed note missing a valid numeric `trashedAt`
 * timestamp safely initializes `trashedAt = now` so it is never surprise-purged.
 */
export function normalizeTrashedNotes(
  notes: Note[],
  now: number = Date.now(),
): {notes: Note[]; backfilledNotes: Note[]} {
  const backfilledNotes: Note[] = [];
  const normalized = notes.map((note) => {
    if (note.trashedAt === null) {
      return note;
    }
    if (
      typeof note.trashedAt !== 'number' ||
      !Number.isFinite(note.trashedAt) ||
      note.trashedAt <= 0
    ) {
      const fixed: Note = {
        ...note,
        trashedAt: now,
      };
      backfilledNotes.push(fixed);
      return fixed;
    }
    return note;
  });
  return {notes: normalized, backfilledNotes};
}

/**
 * Splits notes into those retained and those expired past `retentionDays`.
 */
export function partitionExpiredTrashedNotes(
  notes: Note[],
  retentionDays: TrashRetentionDays,
  now: number = Date.now(),
): {remainingNotes: Note[]; expiredNotes: Note[]} {
  const retentionMs = retentionDays * MS_PER_DAY;
  const remainingNotes: Note[] = [];
  const expiredNotes: Note[] = [];

  for (const note of notes) {
    if (
      note.trashedAt !== null &&
      typeof note.trashedAt === 'number' &&
      Number.isFinite(note.trashedAt) &&
      now - note.trashedAt >= retentionMs
    ) {
      expiredNotes.push(note);
    } else {
      remainingNotes.push(note);
    }
  }

  return {remainingNotes, expiredNotes};
}

export function formatTrashCountdown(
  trashedAt: number | null,
  retentionDays: TrashRetentionDays,
  now: number = Date.now(),
): string {
  const safeTrashedAt =
    typeof trashedAt === 'number' && Number.isFinite(trashedAt) && trashedAt > 0
      ? trashedAt
      : now;
  const expiresAt = safeTrashedAt + retentionDays * MS_PER_DAY;
  const msRemaining = Math.max(0, expiresAt - now);

  if (msRemaining < MS_PER_DAY) {
    return 'Deletes in < 1 day';
  }

  const daysRemaining = Math.ceil(msRemaining / MS_PER_DAY);
  return daysRemaining === 1
    ? 'Deletes in 1 day'
    : `Deletes in ${daysRemaining} days`;
}
