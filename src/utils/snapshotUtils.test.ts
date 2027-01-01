import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SNAPSHOTS_PER_NOTE,
  SNAPSHOT_INTERVAL_MS,
  pruneSnapshotsForNote,
  shouldCreateSnapshot,
} from './snapshotUtils';
import type {NoteSnapshot} from '../types/notebook';

function makeSnapshot(
  id: string,
  createdAt: number,
  title = 'Titration',
  contentHtml = '<p>Step 1</p>',
): NoteSnapshot {
  return {
    id,
    noteId: 'note_1',
    title,
    contentHtml,
    createdAt,
    updatedAt: createdAt,
  };
}

test('shouldCreateSnapshot enforces 3-minute throttle and content diff check', () => {
  const baseTime = 1_000_000;
  const existing = [makeSnapshot('s1', baseTime, 'Titration', '<p>v1</p>')];

  // Same content even after 10 minutes -> no snapshot
  assert.equal(
    shouldCreateSnapshot(
      {title: 'Titration', contentHtml: '<p>v1</p>', trashedAt: null},
      existing,
      baseTime + 10 * 60_000,
    ),
    false,
  );

  // Changed content before 3 minutes -> throttled
  assert.equal(
    shouldCreateSnapshot(
      {title: 'Titration', contentHtml: '<p>v2</p>', trashedAt: null},
      existing,
      baseTime + SNAPSHOT_INTERVAL_MS - 1000,
    ),
    false,
  );

  // Changed content at or after 3 minutes -> allowed
  assert.equal(
    shouldCreateSnapshot(
      {title: 'Titration', contentHtml: '<p>v2</p>', trashedAt: null},
      existing,
      baseTime + SNAPSHOT_INTERVAL_MS,
    ),
    true,
  );

  // Force (e.g., safety snapshot before restore) ignores throttle when content changed
  assert.equal(
    shouldCreateSnapshot(
      {title: 'Titration', contentHtml: '<p>v2</p>', trashedAt: null},
      existing,
      baseTime + 5000,
      {force: true},
    ),
    true,
  );

  // Trashed notes never create snapshots
  assert.equal(
    shouldCreateSnapshot(
      {title: 'Titration', contentHtml: '<p>v2</p>', trashedAt: baseTime + 5000},
      existing,
      baseTime + SNAPSHOT_INTERVAL_MS * 2,
    ),
    false,
  );
});

test('pruneSnapshotsForNote caps at 10 newest snapshots and marks oldest for deletion', () => {
  const snaps: NoteSnapshot[] = Array.from({length: 13}, (_, idx) =>
    makeSnapshot(`snap_${idx}`, 1000 + idx * 100),
  );
  const {kept, deleteIds} = pruneSnapshotsForNote(snaps, MAX_SNAPSHOTS_PER_NOTE);

  assert.equal(kept.length, 10);
  assert.equal(kept[0].id, 'snap_12');
  assert.equal(kept[9].id, 'snap_3');
  assert.deepEqual(deleteIds, ['snap_2', 'snap_1', 'snap_0']);
});

test('shouldCreateSnapshot waits from when the last version was stored, not from how old its text is', () => {
  const now = 10_000_000;
  const old = {...makeSnapshot('s1', now - 86_400_000, 'T', '<p>v1</p>'), updatedAt: now - 1000};
  const next = {title: 'T', contentHtml: '<p>v2</p>', trashedAt: null};
  assert.equal(shouldCreateSnapshot(next, [old], now), false);
  assert.equal(shouldCreateSnapshot(next, [old], now + SNAPSHOT_INTERVAL_MS), true);
});
