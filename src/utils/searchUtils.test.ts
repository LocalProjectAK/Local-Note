import test from 'node:test';
import assert from 'node:assert/strict';
import {filterAndSortNotes, getSnippet} from './searchUtils';
import type {Note, Notebook} from '../types/notebook';

const notebooks: Notebook[] = [
  {id: 'nb_chem', name: 'Analytical Chemistry', color: 'cyan', icon: 'flask', createdAt: 1, updatedAt: 1},
  {id: 'nb_hr', name: 'Office Admin', color: 'slate', icon: 'clipboard', createdAt: 1, updatedAt: 1},
];
const nbMap = new Map(notebooks.map((nb) => [nb.id, nb]));

const notes: Note[] = [
  {
    id: 'n1',
    notebookId: 'nb_chem',
    title: 'Titration Protocol',
    contentHtml: '<p>Standardize NaOH with KHP</p>',
    plainText: 'Standardize NaOH with KHP',
    createdAt: 100,
    updatedAt: 500,
    trashedAt: null,
  },
  {
    id: 'n2',
    notebookId: 'nb_hr',
    title: 'Weekly Agenda',
    contentHtml: '<p>Order pipettes and printer paper</p>',
    plainText: 'Order pipettes and printer paper',
    createdAt: 100,
    updatedAt: 800,
    trashedAt: null,
  },
  {
    id: 'n3',
    notebookId: 'nb_chem',
    title: 'Old Draft',
    contentHtml: '<p>Obsolete NaOH note</p>',
    plainText: 'Obsolete NaOH note',
    createdAt: 100,
    updatedAt: 900,
    trashedAt: 950,
  },
];

test('filterAndSortNotes matches title, plainText, and notebook name while isolating Trash', () => {
  const allActive = filterAndSortNotes(notes, nbMap, {
    filter: {type: 'all'},
    searchQuery: '',
  });
  assert.deepEqual(allActive.map((n) => n.id), ['n2', 'n1']);

  const byNotebookName = filterAndSortNotes(notes, nbMap, {
    filter: {type: 'all'},
    searchQuery: 'analytical',
  });
  assert.deepEqual(byNotebookName.map((n) => n.id), ['n1']);

  const byBody = filterAndSortNotes(notes, nbMap, {
    filter: {type: 'all'},
    searchQuery: 'pipettes',
  });
  assert.deepEqual(byBody.map((n) => n.id), ['n2']);

  const trashOnly = filterAndSortNotes(notes, nbMap, {
    filter: {type: 'trash'},
    searchQuery: '',
  });
  assert.deepEqual(trashOnly.map((n) => n.id), ['n3']);
});

test('getSnippet returns centered context around search match', () => {
  const longText = 'First we prepare the aqueous buffer solution and equilibrate the column at 25 °C before injecting the standard reagent.';
  const snippet = getSnippet(longText, 'equilibrate', 60);
  assert.match(snippet, /equilibrate/);
});

test('filterAndSortNotes keeps pinned notes at the top of active views', () => {
  const withPinned: Note[] = [
    {...notes[0], isPinned: true},
    notes[1],
    {...notes[2], isPinned: true},
  ];
  const sorted = filterAndSortNotes(withPinned, nbMap, {
    filter: {type: 'all'},
    searchQuery: '',
  });
  assert.deepEqual(
    sorted.map((n) => n.id),
    ['n1', 'n2'],
  );
});

test('search treats H₂O and H2O as the same text', () => {
  const note = {id: 'n', notebookId: 'b', title: 'Water', plainText: 'H2O and CO₂', tags: [], isPinned: false, trashedAt: null, createdAt: 1, updatedAt: 1} as unknown as Note;
  for (const searchQuery of ['H₂O', 'h2o', 'CO2']) {
    assert.equal(filterAndSortNotes([note], new Map(), {filter: {type: 'all'}, searchQuery}).length, 1);
  }
});
