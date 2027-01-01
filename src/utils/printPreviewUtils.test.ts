import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCleanPrintDocumentHtml,
  buildPrintableTabHtml,
} from './printPreviewUtils';

const sampleSection = {
  title: 'Titration <Run 1>',
  notebookName: 'Lab Bench',
  updatedAt: 1_760_000_000_000,
  contentHtml:
    '<p>Formula: H<sub>2</sub>O + SO<sub>4</sub><sup>2-</sup></p><table><tbody><tr><th>Item</th><td>5 mL</td></tr></tbody></table><script>alert(1)</script><img src="data:image/png;base64,AAAA" alt="curve" />',
};

test('buildCleanPrintDocumentHtml forces white paper, honors toggles, and strips scripts', () => {
  const withAll = buildCleanPrintDocumentHtml(sampleSection, {
    includeDivider: true,
    includeMeta: true,
  });
  assert.ok(withAll.includes('color-scheme: light'));
  assert.ok(withAll.includes('note-header with-divider'));
  assert.ok(withAll.includes('Lab Bench'));
  assert.ok(withAll.includes('H<sub>2</sub>O'));
  assert.ok(withAll.includes('SO<sub>4</sub><sup>2-</sup>'));
  assert.ok(withAll.includes('data:image/png;base64,AAAA'));
  assert.ok(!withAll.includes('<script>alert(1)</script>'));
  assert.ok(withAll.includes('Titration &lt;Run 1&gt;'));

  const minimal = buildCleanPrintDocumentHtml(sampleSection, {
    includeDivider: false,
    includeMeta: false,
  });
  assert.ok(!minimal.includes('note-header with-divider'));
  assert.ok(!minimal.includes('class="note-meta"'));
});

test('buildPrintableTabHtml includes sticky no-print toolbar, white-paper sheet, and zero external URLs', () => {
  const tabHtml = buildPrintableTabHtml(sampleSection, {
    includeDivider: true,
    includeMeta: true,
  });
  assert.ok(tabHtml.includes('ln-tab-bar'));
  assert.ok(tabHtml.includes('.ln-tab-bar { display: none !important; }'));
  assert.ok(tabHtml.includes('Print / Save PDF'));
  assert.ok(tabHtml.includes('Close Tab'));
  assert.ok(tabHtml.includes('ln-paper-sheet'));
  assert.ok(tabHtml.includes("addEventListener('click'"));
  assert.ok(!tabHtml.includes('onclick='));
  assert.ok(!/https?:\/\//i.test(tabHtml));
  assert.ok(!tabHtml.includes('<script>alert(1)</script>'));
});

test('print copy unfolds collapsible sections and keeps "$" in titles', () => {
  const tabHtml = buildPrintableTabHtml(
    {...sampleSection, title: "Cost $& and $'", contentHtml: '<details><summary>S</summary><p>x</p></details>'},
    {includeDivider: true, includeMeta: true},
  );
  assert.ok(tabHtml.includes('<details open>'));
  assert.ok(tabHtml.includes("Print Preview: Cost $&amp; and $'</span>"));
});
