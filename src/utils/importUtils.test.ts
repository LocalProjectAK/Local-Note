import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectImportFormat,
  groupPdfTextItemsToHtml,
  markdownToHtmlRaw,
  parseCsvRows,
  plainTextToHtml,
  rowsToEditableTableHtml,
  shouldSkipZipEntry,
  stripFileExtension,
} from './importUtils.ts';

test('detectImportFormat and stripFileExtension handle all supported formats and paths', () => {
  assert.equal(detectImportFormat('Notes/Reaction.docx'), 'docx');
  assert.equal(detectImportFormat('data.XLSX'), 'xlsx');
  assert.equal(detectImportFormat('legacy.xls'), 'xls');
  assert.equal(detectImportFormat('measurements.csv'), 'csv');
  assert.equal(detectImportFormat('paper.pdf'), 'pdf');
  assert.equal(detectImportFormat('readme.md'), 'md');
  assert.equal(detectImportFormat('log.txt'), 'txt');
  assert.equal(detectImportFormat('export.html'), 'html');
  assert.equal(detectImportFormat('image.png'), null);
  assert.equal(stripFileExtension('folder/01 - Lab Log.docx'), '01 - Lab Log');
});

test('shouldSkipZipEntry ignores __MACOSX, dotfiles, directories, and unsupported extensions', () => {
  assert.equal(shouldSkipZipEntry('__MACOSX/._note.md', false), true);
  assert.equal(shouldSkipZipEntry('sub/__MACOSX/note.md', false), true);
  assert.equal(shouldSkipZipEntry('.DS_Store', false), true);
  assert.equal(shouldSkipZipEntry('folder/', true), true);
  assert.equal(shouldSkipZipEntry('notes/photo.png', false), true);
  assert.equal(shouldSkipZipEntry('notes/01 - Valid.md', false), false);
  assert.equal(shouldSkipZipEntry('notes/02 - Data.xlsx', false), false);
});

test('parseCsvRows parses UTF-8 BOM, quoted commas, and escaped quotes cleanly', () => {
  const csv = '\uFEFFSample,Formula,Notes\r\n"A, 1","H₂O","Contains ""pure"" reagent"\r\nB,NaCl,OK\r\n';
  assert.deepEqual(parseCsvRows(csv), [
    ['Sample', 'Formula', 'Notes'],
    ['A, 1', 'H₂O', 'Contains "pure" reagent'],
    ['B', 'NaCl', 'OK'],
  ]);
});

test('rowsToEditableTableHtml generates TipTap table and caps rows gracefully at limit', () => {
  const rows = [
    ['Col A', 'Col B'],
    ['1', 'H₂O'],
    ['2', 'NaCl'],
    ['3', 'KCl'],
  ];
  const full = rowsToEditableTableHtml(rows, {maxRows: 10});
  assert.equal(full.truncated, false);
  assert.ok(full.html.includes('<table><tbody><tr><th><p>Col A</p></th>'));
  assert.ok(full.html.includes('<td><p>H₂O</p></td>'));

  const capped = rowsToEditableTableHtml(rows, {maxRows: 2});
  assert.equal(capped.truncated, true);
  assert.equal(capped.keptRows, 2);
  assert.equal(capped.totalRows, 4);
  assert.ok(capped.html.includes('Showing first 2 of 4 rows'));
});

test('plainTextToHtml preserves Unicode symbols and paragraph breaks', () => {
  const html = plainTextToHtml('\uFEFFLine 1: H₂O\nLine 2: ΔH°\n\nSecond paragraph → done');
  assert.equal(
    html,
    '<p>Line 1: H₂O<br />Line 2: ΔH°</p><p>Second paragraph → done</p>',
  );
});

test('groupPdfTextItemsToHtml groups items by Y-coordinate into lines/paragraphs and detects empty scans', () => {
  const empty = groupPdfTextItemsToHtml([[{str: '   ', x: 10, y: 700}]]);
  assert.equal(empty.hasText, false);

  const pages = [
    [
      {str: 'Hello', x: 50, y: 720, width: 28, height: 12},
      {str: 'World', x: 84, y: 720.5, width: 30, height: 12},
      {str: 'Next', x: 50, y: 705, width: 24, height: 12},
      {str: 'line.', x: 78, y: 705, width: 22, height: 12},
      {str: 'New paragraph', x: 50, y: 660, width: 70, height: 12},
    ],
  ];
  const res = groupPdfTextItemsToHtml(pages);
  assert.equal(res.hasText, true);
  assert.equal(res.html, '<p>Hello World Next line.</p><p>New paragraph</p>');
});

test('markdownToHtmlRaw preserves sub/sup, tables, and converts GFM checklists to TipTap taskList', () => {
  const md = [
    '# Lab Protocol',
    '',
    'Water is H<sub>2</sub>O and ion is SO<sub>4</sub><sup>2-</sup>.',
    '',
    '- [x] Weigh sample',
    '- [ ] Record yield',
    '',
    '| Reagent | Mass |',
    '| --- | --- |',
    '| NaOH | 4.0 g |',
  ].join('\n');

  const html = markdownToHtmlRaw(md);
  assert.ok(html.includes('<h1>Lab Protocol</h1>'));
  assert.ok(html.includes('H<sub>2</sub>O'));
  assert.ok(html.includes('SO<sub>4</sub><sup>2-</sup>'));
  assert.ok(html.includes('data-type="taskList"'));
  assert.ok(html.includes('data-type="taskItem" data-checked="true"'));
  assert.ok(html.includes('data-type="taskItem" data-checked="false"'));
  assert.ok(html.includes('<table>'));
});
