import test from 'node:test';
import assert from 'node:assert/strict';
import * as docx from 'docx';
import JSZip from 'jszip';
import {buildDocxDocument, choosePageStarts} from './richExports';

test('choosePageStarts moves a cut line to the next page and never loops on tall content', () => {
  const lines = Array.from({length: 30}, (_, i) => ({top: i * 30, bottom: i * 30 + 25}));
  assert.deepEqual(choosePageStarts(lines, 895, 400), [0, 390, 780]);
  assert.deepEqual(choosePageStarts([{top: 0, bottom: 1000}], 1000, 400), [0, 400, 800]);
  assert.deepEqual(choosePageStarts([], 100, 400), [0]);
});

test('Word export keeps paragraphs apart, text after nested lists, links and highlights', async () => {
  const doc = buildDocxDocument(docx, [
    {
      title: 'T',
      updatedAt: 0,
      contentHtml:
        '<ul><li><p>one</p><ul><li><p>nested</p></li></ul><p>after</p></li></ul>' +
        '<ol start="3"><li><p>third</p></li></ol>' +
        '<blockquote><p>quote one</p><p>quote two</p></blockquote>' +
        '<details><summary>Sum</summary><div><p>hidden one</p><p>hidden two</p></div></details>' +
        '<p><a href="https://example.com/x">link</a> <mark data-color="#bbf7d0">green</mark></p>',
    },
  ]);
  const zip = await JSZip.loadAsync(await docx.Packer.toBuffer(doc));
  const xml = await zip.file('word/document.xml')!.async('string');
  const paragraphs = xml
    .split('</w:p>')
    .map((p) => p.replace(/<[^>]+>/g, ''))
    .slice(2);
  assert.deepEqual(paragraphs, [
    'one', 'nested', 'after', '3. third', 'quote one', 'quote two',
    'Sum', 'hidden one', 'hidden two', 'link green', '',
  ]);
  assert.match(xml, /<w:hyperlink /);
  assert.match(xml, /w:fill="bbf7d0"/);
});
