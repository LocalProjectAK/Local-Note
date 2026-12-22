import test from 'node:test';
import assert from 'node:assert/strict';
import type {Note} from '../types/notebook';
import {
  DEFAULT_TRASH_RETENTION_DAYS,
  MS_PER_DAY,
  formatTrashCountdown,
  normalizeTrashPreferences,
  normalizeTrashRetentionDays,
  normalizeTrashedNotes,
  partitionExpiredTrashedNotes,
} from './trashUtils';

function makeNote(overrides: Partial<Note>): Note {
  return {
    id: 'n1',
    notebookId: 'nb1',
    title: 'Sample',
    contentHtml: '<p>hello</p>',
    plainText: 'hello',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    trashedAt: null,
    ...overrides,
  };
}

test('normalizeTrashPreferences defaults safely to 7 days and prompt enabled', () => {
  assert.equal(normalizeTrashRetentionDays(undefined), DEFAULT_TRASH_RETENTION_DAYS);
  assert.equal(normalizeTrashRetentionDays(99), 7);
  assert.equal(normalizeTrashRetentionDays(30), 30);
  assert.deepEqual(normalizeTrashPreferences(null), {
    trashRetentionDays: 7,
    skipTrashRetentionPrompt: false,
  });
  assert.deepEqual(
    normalizeTrashPreferences({
      trashRetentionDays: 14,
      skipTrashRetentionPrompt: true,
    }),
    {
      trashRetentionDays: 14,
      skipTrashRetentionPrompt: true,
    },
  );
});

test('normalizeTrashedNotes backfills invalid trashedAt without touching active or valid trashed notes', () => {
  const now = 1_700_000_500_000;
  const active = makeNote({id: 'active', trashedAt: null});
  const validTrashed = makeNote({id: 'valid', trashedAt: now - 10_000});
  const missingTrashedAt = {
    ...makeNote({id: 'legacy'}),
    trashedAt: undefined as unknown as null,
  };
  const nanTrashedAt = makeNote({id: 'nan', trashedAt: Number.NaN});

  const {notes, backfilledNotes} = normalizeTrashedNotes(
    [active, validTrashed, missingTrashedAt, nanTrashedAt],
    now,
  );

  assert.equal(backfilledNotes.length, 2);
  assert.deepEqual(
    backfilledNotes.map((n) => n.id),
    ['legacy', 'nan'],
  );
  assert.equal(notes[0].trashedAt, null);
  assert.equal(notes[1].trashedAt, now - 10_000);
  assert.equal(notes[2].trashedAt, now);
  assert.equal(notes[3].trashedAt, now);
});

test('partitionExpiredTrashedNotes deletes notes at or past retention threshold only', () => {
  const now = 1_700_000_000_000 + 10 * MS_PER_DAY;
  const active = makeNote({id: 'active', trashedAt: null});
  const freshTrashed = makeNote({id: 'fresh', trashedAt: now - 2 * MS_PER_DAY});
  const exactEdge = makeNote({id: 'exact', trashedAt: now - 7 * MS_PER_DAY});
  const olderTrashed = makeNote({id: 'older', trashedAt: now - 9 * MS_PER_DAY});

  const {remainingNotes, expiredNotes} = partitionExpiredTrashedNotes(
    [active, freshTrashed, exactEdge, olderTrashed],
    7,
    now,
  );

  assert.deepEqual(
    remainingNotes.map((n) => n.id),
    ['active', 'fresh'],
  );
  assert.deepEqual(
    expiredNotes.map((n) => n.id),
    ['exact', 'older'],
  );
});

test('formatTrashCountdown shows exact day buckets and < 1 day near expiration', () => {
  const now = 1_700_000_000_000;
  assert.equal(formatTrashCountdown(now, 7, now), 'Deletes in 7 days');
  assert.equal(
    formatTrashCountdown(now - MS_PER_DAY - 1000, 7, now),
    'Deletes in 6 days',
  );
  assert.equal(
    formatTrashCountdown(now - 6 * MS_PER_DAY, 7, now),
    'Deletes in 1 day',
  );
  assert.equal(
    formatTrashCountdown(now - 6 * MS_PER_DAY - 1000, 7, now),
    'Deletes in < 1 day',
  );
});
