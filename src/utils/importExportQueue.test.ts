import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInsertFragmentHtml,
  detectQueueFormat,
  formatQueueBadge,
  getImportButtonLabel,
  getZipNotebookName,
  mergeQueuedFiles,
} from './importExportQueue';

test('detectQueueFormat recognizes all supported single formats plus zip and rejects others', () => {
  assert.equal(detectQueueFormat('report.DOCX'), 'docx');
  assert.equal(detectQueueFormat('data.xlsx'), 'xlsx');
  assert.equal(detectQueueFormat('legacy.xls'), 'xls');
  assert.equal(detectQueueFormat('results.csv'), 'csv');
  assert.equal(detectQueueFormat('paper.pdf'), 'pdf');
  assert.equal(detectQueueFormat('notes.markdown'), 'md');
  assert.equal(detectQueueFormat('page.htm'), 'html');
  assert.equal(detectQueueFormat('log.txt'), 'txt');
  assert.equal(detectQueueFormat('bundle.zip'), 'zip');
  assert.equal(detectQueueFormat('photo.png'), null);
  assert.equal(detectQueueFormat('script.exe'), null);
  assert.equal(detectQueueFormat('README'), null);
  assert.equal(detectQueueFormat('.hidden'), null);
});

test('formatQueueBadge, getImportButtonLabel, and getZipNotebookName format cleanly', () => {
  assert.equal(formatQueueBadge('docx'), 'DOCX');
  assert.equal(formatQueueBadge('zip'), 'ZIP');
  assert.equal(getImportButtonLabel(0), 'Import Files');
  assert.equal(getImportButtonLabel(1), 'Import 1 File');
  assert.equal(getImportButtonLabel(3), 'Import 3 Files');
  assert.equal(getZipNotebookName('Lab Notes 2026.zip'), 'Lab Notes 2026');
  assert.equal(getZipNotebookName('folder/archive.ZIP'), 'archive');
});

test('mergeQueuedFiles skips duplicates and reports unsupported filenames', () => {
  const existing = [{name: 'a.md', size: 120, lastModified: 1}];
  const incoming = [
    {name: 'a.md', size: 120, lastModified: 1},
    {name: 'b.docx', size: 500, lastModified: 2},
    {name: 'bad.png', size: 99, lastModified: 3},
    {name: 'c.zip', size: 2048, lastModified: 4},
  ];
  const res = mergeQueuedFiles(existing, incoming);
  assert.deepEqual(
    res.accepted.map((f) => f.name),
    ['b.docx', 'c.zip'],
  );
  assert.deepEqual(res.rejectedNames, ['bad.png']);
});

test('buildInsertFragmentHtml preserves single HTML and separates multiple drafts safely', () => {
  assert.equal(buildInsertFragmentHtml([]), '');
  assert.equal(
    buildInsertFragmentHtml([
      {title: 'One', contentHtml: '<p>H<sub>2</sub>O &amp; SO<sub>4</sub><sup>2-</sup></p>'},
    ]),
    '<p>H<sub>2</sub>O &amp; SO<sub>4</sub><sup>2-</sup></p>',
  );
  const multi = buildInsertFragmentHtml([
    {title: 'Sample <A>', contentHtml: '<p>First</p>'},
    {title: 'Sample B', contentHtml: '<table><tbody><tr><td>1</td></tr></tbody></table>'},
  ]);
  assert.equal(
    multi,
    '<h2>Sample &lt;A&gt;</h2><p>First</p><hr /><h2>Sample B</h2><table><tbody><tr><td>1</td></tr></tbody></table>',
  );
});
