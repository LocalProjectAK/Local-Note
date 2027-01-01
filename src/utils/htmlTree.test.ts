import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeHtmlEntities, parseHtml, serializeHtml} from './htmlTree';

test('decodeHtmlEntities decodes once and survives impossible character codes', () => {
  assert.equal(decodeHtmlEntities('a &lt; b &amp;&nbsp;c &#8594; &#x2192;'), 'a < b & c → →');
  assert.equal(decodeHtmlEntities('&amp;lt;'), '&lt;');
  assert.equal(decodeHtmlEntities('&#99999999; &#xFFFFFFFF; &nope;'), '&#99999999; &#xFFFFFFFF; &nope;');
});

test('parseHtml reads nesting, void tags, comments and ">" inside attributes', () => {
  const html = '<p>a<br>b <sub>2</sub></p><img alt="x > y"><p>c</p>';
  assert.equal(serializeHtml(parseHtml(`<!-- <p> -->${html}</div>`)), html);
  assert.equal(serializeHtml(parseHtml('1 < 2')), '1 &lt; 2');
});
