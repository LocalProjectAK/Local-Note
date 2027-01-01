import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMarkdownExport,
  buildPlainTextExport,
  buildStandaloneHtml,
  countWordsAndChars,
  estimateExportBytes,
  formatFileSize,
  htmlToFormattedPlainText,
  htmlToMarkdown,
  htmlToPlainText,
  htmlToRtf,
  PREVIEW_MAX_BYTES,
  sanitizeFilename,
  sanitizeHtmlForPreview,
} from './exportUtils';

test('htmlToMarkdown preserves sub/sup tags, headings, task lists, and tables', () => {
  const html = `
    <h2>Reaction Summary</h2>
    <p>Combustion of <strong>glucose</strong>: C<sub>6</sub>H<sub>12</sub>O<sub>6</sub> + 6 O<sub>2</sub> → 6 CO<sub>2</sub> + 6 H<sub>2</sub>O, 10<sup>-5</sup> M Fe<sup>3+</sup>.</p>
    <ul data-type="taskList">
      <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Dry glassware</p></div></li>
      <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Weigh Na<sub>2</sub>SO<sub>4</sub></p></div></li>
    </ul>
    <table>
      <tbody>
        <tr><th><p>Compound</p></th><th><p>Conc.</p></th></tr>
        <tr><td><p>SO<sub>4</sub><sup>2-</sup></p></td><td><p>0.5 M</p></td></tr>
      </tbody>
    </table>
  `;

  const md = htmlToMarkdown(html, 'Glucose Assay');
  assert.match(md, /^# Glucose Assay/);
  assert.match(md, /## Reaction Summary/);
  assert.match(md, /C<sub>6<\/sub>H<sub>12<\/sub>O<sub>6<\/sub>/);
  assert.match(md, /Fe<sup>3\+<\/sup>/);
  assert.match(md, /- \[x\] Dry glassware/);
  assert.match(md, /- \[ \] Weigh Na<sub>2<\/sub>SO<sub>4<\/sub>/);
  assert.match(md, /\| Compound \| Conc\. \|/);
  assert.match(md, /\| SO<sub>4<\/sub><sup>2-<\/sup> \| 0\.5 M \|/);
});

test('buildStandaloneHtml includes UTF-8 meta, embedded styles, and escapes untrusted titles', () => {
  const doc = buildStandaloneHtml('Lab <Test> & "Report"', [
    {
      title: 'Note <A>',
      notebookName: 'Chem & Bio',
      updatedAt: 1700000000000,
      contentHtml: '<p>H<sub>2</sub>O ⇌ H<sup>+</sup> + OH<sup>−</sup></p>',
    },
  ]);

  assert.match(doc, /<meta charset="UTF-8" \/>/);
  assert.match(doc, /Lab &lt;Test&gt; &amp; &quot;Report&quot;/);
  assert.match(doc, /<h1>Note &lt;A&gt;<\/h1>/);
  assert.match(doc, /H<sub>2<\/sub>O ⇌ H<sup>\+<\/sup>/);
});

test('htmlToPlainText, countWordsAndChars, and sanitizeFilename handle Unicode cleanly', () => {
  const plain = htmlToPlainText('<p>Buffer H<sub>2</sub>O at 25 °C</p><p>Yield: 92%</p>');
  assert.equal(plain, 'Buffer H2O at 25 °C\nYield: 92%');

  const counts = countWordsAndChars(plain);
  assert.equal(counts.words, 7);
  assert.equal(counts.chars, plain.length);

  assert.equal(sanitizeFilename('Lab: Prep / pH 7.4*'), 'Lab-_Prep_-_pH_7.4-');
});

test('htmlToFormattedPlainText converts sub/sup digits and signs to Unicode, lists, checkboxes, and tables', () => {
  const html = `
    <h1>Buffer Prep</h1>
    <p>Equilibrium: H<sub>2</sub>O ⇌ H<sup>+</sup> + OH<sup>-</sup>, 10<sup>-5</sup> M Fe<sup>3+</sup> &amp; SO<sub>4</sub><sup>2-</sup> at 25 °C (µ = 0.1)</p>
    <ul data-type="taskList">
      <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Calibrate pH meter</p></div></li>
      <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Add Na<sub>2</sub>CO<sub>3</sub></p></div></li>
    </ul>
    <table>
      <tr><th><p>Ion</p></th><th><p>Charge</p></th></tr>
      <tr><td><p>SO<sub>4</sub><sup>2-</sup></p></td><td><p>2-</p></td></tr>
    </table>
  `;

  const txt = htmlToFormattedPlainText(html, 'Titration Log');
  assert.match(txt, /^Titration Log\n=+/);
  assert.match(txt, /Buffer Prep\n-+/);
  assert.match(txt, /H₂O ⇌ H⁺ \+ OH⁻/);
  assert.match(txt, /10⁻⁵ M Fe³⁺ & SO₄²⁻ at 25 °C \(µ = 0\.1\)/);
  assert.match(txt, /\[x\] Calibrate pH meter/);
  assert.match(txt, /\[ \] Add Na₂CO₃/);
  assert.match(txt, /\| Ion\s+\| Charge \|/);
  assert.match(txt, /\| SO₄²⁻\s*\| 2-\s+\|/);
});

test('htmlToRtf emits valid RTF with Unicode \\uN? escapes and formatting controls', () => {
  const rtf = htmlToRtf(
    [
      {
        title: 'Equilibrium ΔH°',
        notebookName: 'Lab Notes',
        updatedAt: 1700000000000,
        contentHtml:
          '<p><strong>Water</strong>: <em>H</em><sub>2</sub>O ⇌ <u>H</u><sup>+</sup> at 25 °C, 5 µL</p>' +
          '<table><tr><th>Species</th><th>State</th></tr><tr><td>H<sub>2</sub>O</td><td>liquid</td></tr></table>',
      },
    ],
    'Equilibrium ΔH°',
  );

  assert.match(rtf, /^\{\\rtf1\\ansi/);
  assert.match(rtf, /\\uc1/);
  assert.match(rtf, /\{\\b Water\}/);
  assert.match(rtf, /\{\\i H\}\{\\sub 2\}O/);
  assert.match(rtf, /\{\\ul H\}\{\\super \+\}/);
  // ⇌ (U+21CC = 8652), Δ (U+0394 = 916), ° (U+00B0 = 176), µ (U+00B5 = 181)
  assert.match(rtf, /\\u8652\?/);
  assert.match(rtf, /\\u916\?/);
  assert.match(rtf, /\\u176\?/);
  assert.match(rtf, /\\u181\?/);
  assert.match(rtf, /\\trowd/);
  assert.match(rtf, /\\row/);
  assert.ok(rtf.trim().endsWith('}'));
});

test('ExportOptions omit divider, metadata, and page breaks across MD, TXT, HTML, and RTF', () => {
  const sections = [
    {
      title: 'Note One',
      notebookName: 'Lab Bench',
      updatedAt: 1700000000000,
      contentHtml: '<p>Sample A</p>',
    },
    {
      title: 'Note Two',
      notebookName: 'Lab Bench',
      updatedAt: 1700000001000,
      contentHtml: '<p>Sample B</p>',
    },
  ];

  const offOpts = {
    includeDivider: false,
    includeMeta: false,
    pageBreakBetweenNotes: false,
  };

  const mdOff = buildMarkdownExport(sections, offOpts);
  assert.equal(mdOff.includes('---'), false);
  assert.equal(mdOff.includes('Lab Bench'), false);
  assert.equal(mdOff.includes('Updated'), false);
  assert.match(mdOff, /^# Note One\n\nSample A\n\n# Note Two\n\nSample B/);

  const txtOff = buildPlainTextExport(sections, offOpts);
  assert.equal(txtOff.includes('==='), false);
  assert.equal(txtOff.includes('Lab Bench'), false);
  assert.match(txtOff, /^Note One\n\nSample A\n\nNote Two\n\nSample B/);

  const htmlOff = buildStandaloneHtml('Notebook', sections, offOpts);
  assert.equal(htmlOff.includes('class="note-header with-divider"'), false);
  assert.equal(htmlOff.includes('<p class="note-meta">'), false);
  assert.equal(htmlOff.includes('<hr class="note-divider"'), false);
  assert.ok(htmlOff.includes('<div class="note-gap"></div>'));

  const rtfOff = htmlToRtf(sections, 'Notebook', offOpts);
  assert.equal(rtfOff.includes('\\brdrb'), false);
  assert.equal(rtfOff.includes('Updated'), false);
  assert.equal(rtfOff.includes('\\page'), false);
});

test('estimateExportBytes detects >5 MB payload and formatFileSize formats cleanly', () => {
  const bigHtml = `<p>${'A'.repeat(5 * 1024 * 1024 + 5000)}</p>`;
  const bigSections = [
    {
      title: 'Huge Note',
      notebookName: 'Archive',
      updatedAt: 1700000000000,
      contentHtml: bigHtml,
    },
  ];
  const docxBytes = estimateExportBytes('docx', bigSections, 'Huge Note');
  const pdfBytes = estimateExportBytes('pdf', bigSections, 'Huge Note');
  assert.ok(docxBytes > PREVIEW_MAX_BYTES);
  assert.ok(pdfBytes > PREVIEW_MAX_BYTES);
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.match(formatFileSize(5.5 * 1024 * 1024), /5\.50 MB/);
});

test('htmlToPlainText excludes img data/URLs while MD, TXT, and RTF preserve text after void <img> tags', () => {
  const html =
    '<p>Titration curve:</p>' +
    '<img data-image-id="img_42" src="local-img://img_42" alt="pH Curve">' +
    '<p>Equivalence point at pH 7.00</p>';

  const plain = htmlToPlainText(html);
  assert.equal(plain.includes('local-img'), false);
  assert.equal(plain.includes('img_42'), false);
  assert.equal(plain.includes('pH Curve'), false);
  assert.equal(plain, 'Titration curve:\nEquivalence point at pH 7.00');

  const md = buildMarkdownExport([
    {title: 'Lab', updatedAt: 1700000000000, contentHtml: html},
  ]);
  assert.match(md, /\[Image: pH Curve\]/);
  assert.match(md, /Equivalence point at pH 7\.00/);

  const txt = buildPlainTextExport([
    {title: 'Lab', updatedAt: 1700000000000, contentHtml: html},
  ]);
  assert.match(txt, /\[Image: pH Curve\]/);
  assert.match(txt, /Equivalence point at pH 7\.00/);

  const rtf = htmlToRtf([
    {title: 'Lab', updatedAt: 1700000000000, contentHtml: html},
  ]);
  assert.match(rtf, /\[Image: pH Curve\]/);
  assert.match(rtf, /Equivalence point at pH 7\.00/);
});

const TRICKY_HTML =
  '<p>If <strong>p &lt; 0.05 and q &gt; 3</strong>. <strong>Note: </strong>CO<sub>2</sub> <s>gone</s></p>' +
  '<ul><li><p>one</p><ul><li><p>nested</p></li></ul><p>after nested</p></li><li><p>two</p><p>two again</p></li></ul>' +
  '<ol start="3"><li><p>third</p></li></ol>' +
  '<details><summary>Sum</summary><div data-details-content=""><p>hidden one</p><p>hidden two</p></div></details>' +
  '<table><tr><th><p>H</p></th><th><p>I</p></th></tr><tr><td><p>a</p><p>b</p></td><td><p>1 | 2</p></td></tr></table>';

test('Markdown keeps "<" in bold text, text after nested lists, start numbers and separate paragraphs', () => {
  assert.equal(
    htmlToMarkdown(TRICKY_HTML),
    `If **p < 0.05 and q > 3**. **Note:** CO<sub>2</sub> ~~gone~~

- one
  - nested

  after nested
- two

  two again

3. third

**Sum**

hidden one

hidden two

| H | I |
| --- | --- |
| a<br>b | 1 \\| 2 |
`,
  );
});

test('plain text and RTF keep the same content apart', () => {
  const txt = htmlToFormattedPlainText(TRICKY_HTML);
  assert.match(txt, /p < 0\.05 and q > 3/);
  assert.match(txt, /• one\n  • nested\n  after nested\n• two\n  two again\n\n3\. third\n\nSum\n\nhidden one/);
  const rtf = htmlToRtf([
    {title: 'T', updatedAt: 0, contentHtml: `${TRICKY_HTML}<p><a href="https://example.com">x</a></p>`},
  ]);
  assert.match(rtf, /\{\\b p < 0\.05 and q > 3\}/);
  assert.match(rtf, / after nested\\par/);
  assert.match(rtf, /3\. third\\par/);
  assert.match(rtf, / hidden one\\par\n.* hidden two\\par/);
  assert.match(rtf, /HYPERLINK "https:\/\/example\.com"/);
});

test('the line under a Markdown title stays a line, not a heading', () => {
  const md = buildMarkdownExport([{title: 'T', updatedAt: 0, contentHtml: '<p>x</p>'}]);
  assert.match(md, /\*\n\n---\n\nx\n$/);
});

test('sanitizeHtmlForPreview removes scripts and handlers but not text that looks like one', () => {
  const clean = sanitizeHtmlForPreview(
    '<p>Peak onset = 120 min</p><script>x()</script><img src="a" onerror="x()">' +
      '<a href="java&#115;cript:x()">l</a><img alt=">" onerror=x()><img src=x \' onerror=x()>',
  );
  assert.equal(
    clean,
    '<p>Peak onset = 120 min</p><img src="a"><a>l</a><img alt=">">&lt;img src=x \' onerror=x()>',
  );
});
