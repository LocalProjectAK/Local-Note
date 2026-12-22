import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildArchiveNoteFilenames,
  estimateZipExportBytes,
  sanitizeArchiveTitle,
} from './zipExportUtils.ts';
import type {HtmlExportSection} from './exportUtils.ts';

test('sanitizeArchiveTitle strips illegal path characters and preserves clean spacing', () => {
  assert.equal(sanitizeArchiveTitle('  Reaction: A/B <Test>?  '), 'Reaction- A-B -Test');
  assert.equal(sanitizeArchiveTitle('...'), 'Untitled Note');
  assert.equal(sanitizeArchiveTitle(''), 'Untitled Note');
});

test('buildArchiveNoteFilenames generates zero-padded ordered filenames with dynamic extension', () => {
  const sections: Pick<HtmlExportSection, 'title'>[] = [
    {title: 'Lab Reaction Log'},
    {title: 'Titration Results: Batch #4'},
    {title: ''},
  ];
  assert.deepEqual(buildArchiveNoteFilenames(sections, 'md'), [
    '01 - Lab Reaction Log.md',
    '02 - Titration Results- Batch #4.md',
    '03 - Untitled Note.md',
  ]);
  assert.deepEqual(buildArchiveNoteFilenames(sections, 'docx'), [
    '01 - Lab Reaction Log.docx',
    '02 - Titration Results- Batch #4.docx',
    '03 - Untitled Note.docx',
  ]);
});

test('buildArchiveNoteFilenames pads 3 digits when notebook has 100+ notes', () => {
  const sections = Array.from({length: 100}, (_, i) => ({
    title: `Note ${i + 1}`,
  }));
  const names = buildArchiveNoteFilenames(sections, 'txt');
  assert.equal(names[0], '001 - Note 1.txt');
  assert.equal(names[99], '100 - Note 100.txt');
});

test('estimateZipExportBytes respects image embedding only for html and docx', () => {
  const sections: HtmlExportSection[] = [
    {
      title: 'Sample',
      notebookName: 'Lab',
      updatedAt: 1700000000000,
      contentHtml: '<p>H<sub>2</sub>O calibration</p>',
    },
  ];
  const mdSize = estimateZipExportBytes(sections, 'md', undefined, 500_000);
  const htmlSize = estimateZipExportBytes(sections, 'html', undefined, 500_000);
  assert.ok(mdSize < 50_000);
  assert.ok(htmlSize >= 500_000);
});
