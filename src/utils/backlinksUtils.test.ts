import assert from 'node:assert/strict';
import test from 'node:test';
import type {Note} from '../types/notebook';
import {
  computeBacklinks,
  extractNoteLinkIdsFromHtml,
} from './backlinksUtils';

function makeNote(partial: Partial<Note> & {id: string; notebookId: string}): Note {
  return {
    title: 'Note',
    contentHtml: '<p></p>',
    plainText: '',
    createdAt: 1,
    updatedAt: 1,
    trashedAt: null,
    ...partial,
  };
}

test('extractNoteLinkIdsFromHtml handles double quotes, single quotes, and deduplication', () => {
  const html =
    '<p><span data-note-link-id="note_1">A</span> <span data-note-link-id=\'note_2\'>B</span> <span data-note-link-id="note_1">A2</span></p>';
  assert.deepEqual(extractNoteLinkIdsFromHtml(html), ['note_1', 'note_2']);
  assert.deepEqual(extractNoteLinkIdsFromHtml(''), []);
});

test('computeBacklinks returns sorted non-trashed referencing notes and excludes self/trashed', () => {
  const notes: Note[] = [
    makeNote({
      id: 'target',
      notebookId: 'nb1',
      title: 'Target',
      contentHtml: '<p><span data-note-link-id="target">Self</span></p>',
    }),
    makeNote({
      id: 'ref_b',
      notebookId: 'nb2',
      title: 'Zeta Observation',
      contentHtml: '<p>See <span data-note-link-id="target">Target</span></p>',
    }),
    makeNote({
      id: 'ref_a',
      notebookId: 'nb1',
      title: 'Alpha Setup',
      contentHtml: "<p>From <span data-note-link-id='target'>Target</span></p>",
    }),
    makeNote({
      id: 'trashed_ref',
      notebookId: 'nb1',
      title: 'Deleted',
      trashedAt: 123,
      contentHtml: '<p><span data-note-link-id="target">Target</span></p>',
    }),
  ];

  const backlinks = computeBacklinks(notes, 'target');
  assert.deepEqual(
    backlinks.map((b) => b.id),
    ['ref_a', 'ref_b'],
  );
  assert.deepEqual(computeBacklinks(notes, null), []);
});
