import assert from 'node:assert/strict';
import test from 'node:test';
import type {Note, Notebook} from '../types/notebook';
import {
  addTagToList,
  applyBulkTagOperation,
  collectTagsWithCounts,
  isValidSortOrder,
  normalizeTag,
  normalizeTags,
  removeTagFromList,
  shouldBulkPin,
} from './organizationUtils';
import {filterAndSortNotes} from './searchUtils';

function makeNote(partial: Partial<Note> & {id: string}): Note {
  return {
    id: partial.id,
    notebookId: partial.notebookId ?? 'nb_1',
    title: partial.title ?? partial.id,
    contentHtml: partial.contentHtml ?? '<p></p>',
    plainText: partial.plainText ?? '',
    createdAt: partial.createdAt ?? 1000,
    updatedAt: partial.updatedAt ?? 1000,
    trashedAt: partial.trashedAt ?? null,
    isPinned: partial.isPinned,
    tags: partial.tags,
  };
}

const notebooks = new Map<string, Notebook>([
  [
    'nb_1',
    {
      id: 'nb_1',
      name: 'Lab Bench',
      color: 'cyan',
      icon: 'flask',
      createdAt: 1,
      updatedAt: 1,
    },
  ],
]);

test('normalizeTag and normalizeTags clean prefixes, spaces, duplicates, and length', () => {
  assert.equal(normalizeTag('  #Organic Chem  '), 'organic-chem');
  assert.equal(normalizeTag('###   '), '');
  assert.equal(normalizeTag('a'.repeat(50)).length, 32);
  assert.deepEqual(
    normalizeTags(['#Lab', 'lab', ' Assay  2026 ', '', '   ']),
    ['lab', 'assay-2026'],
  );
});

test('addTagToList, removeTagFromList, and applyBulkTagOperation work idempotently', () => {
  const added = addTagToList(['chem'], '#Buffer Lab');
  assert.deepEqual(added, ['chem', 'buffer-lab']);
  assert.deepEqual(addTagToList(added, 'CHEM'), ['chem', 'buffer-lab']);
  assert.deepEqual(removeTagFromList(added, '#Chem'), ['buffer-lab']);
  assert.deepEqual(applyBulkTagOperation(added, 'urgent', 'add'), [
    'chem',
    'buffer-lab',
    'urgent',
  ]);
  assert.deepEqual(applyBulkTagOperation(added, 'buffer-lab', 'remove'), [
    'chem',
  ]);
});

test('collectTagsWithCounts ignores trashed notes and sorts by count then alpha', () => {
  const notes = [
    makeNote({id: '1', tags: ['alpha', 'beta']}),
    makeNote({id: '2', tags: ['beta', 'gamma']}),
    makeNote({id: '3', tags: ['alpha', 'beta'], trashedAt: 5000}),
  ];
  assert.deepEqual(collectTagsWithCounts(notes), [
    {tag: 'beta', count: 2},
    {tag: 'alpha', count: 1},
    {tag: 'gamma', count: 1},
  ]);
});

test('shouldBulkPin pins when any note is unpinned and unpins only when all are pinned', () => {
  assert.equal(shouldBulkPin([{isPinned: false}, {isPinned: true}]), true);
  assert.equal(shouldBulkPin([{isPinned: undefined}]), true);
  assert.equal(shouldBulkPin([{isPinned: true}, {isPinned: true}]), false);
});

test('filterAndSortNotes supports tag filter, tag search, and all sort orders with pinned first', () => {
  const notes = [
    makeNote({
      id: 'n1',
      title: 'Beta Note',
      createdAt: 100,
      updatedAt: 300,
      tags: ['organic'],
    }),
    makeNote({
      id: 'n2',
      title: 'Alpha Note',
      createdAt: 300,
      updatedAt: 100,
      tags: ['organic', 'urgent'],
    }),
    makeNote({
      id: 'n3',
      title: 'Zebra Pinned',
      createdAt: 200,
      updatedAt: 200,
      isPinned: true,
      tags: ['organic'],
    }),
    makeNote({
      id: 'n4',
      title: 'Untagged',
      createdAt: 500,
      updatedAt: 500,
    }),
  ];

  // Tag filter isolates active notes with that tag
  const tagged = filterAndSortNotes(notes, notebooks, {
    filter: {type: 'tag', tag: '#Organic'},
    searchQuery: '',
    sortOrder: 'title_asc',
  });
  assert.deepEqual(
    tagged.map((n) => n.id),
    ['n3', 'n2', 'n1'],
  );

  // Title Z-A keeps pinned note n3 first
  assert.deepEqual(
    filterAndSortNotes(notes, notebooks, {
      filter: {type: 'tag', tag: 'organic'},
      searchQuery: '',
      sortOrder: 'title_desc',
    }).map((n) => n.id),
    ['n3', 'n1', 'n2'],
  );

  // Created newest / oldest keep pinned note n3 first
  assert.deepEqual(
    filterAndSortNotes(notes, notebooks, {
      filter: {type: 'all'},
      searchQuery: '',
      sortOrder: 'created_desc',
    }).map((n) => n.id),
    ['n3', 'n4', 'n2', 'n1'],
  );
  assert.deepEqual(
    filterAndSortNotes(notes, notebooks, {
      filter: {type: 'all'},
      searchQuery: '',
      sortOrder: 'created_asc',
    }).map((n) => n.id),
    ['n3', 'n1', 'n2', 'n4'],
  );

  // Updated oldest keeps pinned first
  assert.deepEqual(
    filterAndSortNotes(notes, notebooks, {
      filter: {type: 'all'},
      searchQuery: '',
      sortOrder: 'updated_asc',
    }).map((n) => n.id),
    ['n3', 'n2', 'n1', 'n4'],
  );

  // Instant search matches #tag queries
  assert.deepEqual(
    filterAndSortNotes(notes, notebooks, {
      filter: {type: 'all'},
      searchQuery: '#urgent',
    }).map((n) => n.id),
    ['n2'],
  );

  assert.equal(isValidSortOrder('title_asc'), true);
  assert.equal(isValidSortOrder('bogus'), false);
});
