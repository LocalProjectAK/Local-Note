import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDuplicateTitle,
  computeStorageUsagePercent,
  countPlainTextStats,
  formatSavedAgo,
  formatStorageBytes,
  normalizeEditorFontSize,
  rewriteImageIdsInHtml,
} from './convenienceUtils.ts';

test('formatStorageBytes formats bytes across units', () => {
  assert.equal(formatStorageBytes(0), '0 B');
  assert.equal(formatStorageBytes(512), '512 B');
  assert.equal(formatStorageBytes(1536), '1.5 KB');
  assert.equal(formatStorageBytes(1024 * 1024 * 2.4), '2.4 MB');
  assert.equal(formatStorageBytes(1024 * 1024 * 150), '150 MB');
  assert.equal(formatStorageBytes(1024 * 1024 * 1024 * 1.25), '1.25 GB');
});

test('computeStorageUsagePercent clamps and gives small non-zero usage visibility', () => {
  assert.equal(computeStorageUsagePercent(0, 1000), 0);
  assert.equal(computeStorageUsagePercent(5, 10000), 1);
  assert.equal(computeStorageUsagePercent(250, 1000), 25);
  assert.equal(computeStorageUsagePercent(1500, 1000), 100);
  assert.equal(computeStorageUsagePercent(200, undefined), 0);
});

test('formatSavedAgo renders concise relative timestamps', () => {
  const base = 1_700_000_000_000;
  assert.equal(formatSavedAgo(null, base), 'just now');
  assert.equal(formatSavedAgo(base - 10_000, base), 'just now');
  assert.equal(formatSavedAgo(base - 50_000, base), 'just now');
  assert.equal(formatSavedAgo(base - 60_000, base), '1m ago');
  assert.equal(formatSavedAgo(base - 5 * 60_000, base), '5m ago');
  assert.equal(formatSavedAgo(base - 2 * 3600_000, base), '2h ago');
  assert.equal(formatSavedAgo(base - 3 * 86_400_000, base), '3d ago');
});

test('normalizeEditorFontSize accepts only 14, 16, 18', () => {
  assert.equal(normalizeEditorFontSize('14'), 14);
  assert.equal(normalizeEditorFontSize(16), 16);
  assert.equal(normalizeEditorFontSize('18'), 18);
  assert.equal(normalizeEditorFontSize('24'), 16);
  assert.equal(normalizeEditorFontSize(null), 16);
});

test('countPlainTextStats counts plain words and characters cleanly', () => {
  assert.deepEqual(countPlainTextStats(''), { words: 0, chars: 0 });
  assert.deepEqual(countPlainTextStats('Hello   world\n\nNext line'), { words: 4, chars: 23 });
});

test('buildDuplicateTitle appends (Copy) with fallback', () => {
  assert.equal(buildDuplicateTitle('Lab Notes'), 'Lab Notes (Copy)');
  assert.equal(buildDuplicateTitle('   '), 'Untitled Note (Copy)');
});

test('rewriteImageIdsInHtml rewrites data-image-id and local-img URLs without corrupting other attrs', () => {
  const html =
    '<p><img data-image-id="img_1" src="local-img://img_1" data-chart-spec="{&quot;x&quot;:&quot;img_10&quot;}" /></p>' +
    '<p><img data-image-id="img_10" src="local-img://img_10" /></p>';
  const map = new Map([
    ['img_1', 'img_new_a'],
    ['img_10', 'img_new_b'],
  ]);
  const out = rewriteImageIdsInHtml(html, map);
  assert.ok(out.includes('data-image-id="img_new_a"'));
  assert.ok(out.includes('src="local-img://img_new_a"'));
  assert.ok(out.includes('data-image-id="img_new_b"'));
  assert.ok(out.includes('src="local-img://img_new_b"'));
  // Ensure chart spec string wasn't accidentally altered
  assert.ok(out.includes('data-chart-spec="{&quot;x&quot;:&quot;img_10&quot;}"'));
});
