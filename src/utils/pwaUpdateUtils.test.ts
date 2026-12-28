import assert from 'node:assert/strict';
import test from 'node:test';
import {
  areSnapshotsIdentical,
  extractAppShellAssetUrls,
  getCanonicalIndexUrl,
  isAppUrl,
  normalizeSameOriginUrls,
  PINNED_STAGING_CACHE_NAME,
  formatTransferBytes,
  getAssetDisplayName,
  computeDownloadPercent,
  buildAppReloadUrl,
} from './pwaUpdateUtils';

test('isAppUrl detects app=1 query param with root and subpath URLs', () => {
  assert.equal(isAppUrl('https://example.com/?app=1'), true);
  assert.equal(isAppUrl('https://example.com/local-note/?app=1'), true);
  assert.equal(
    isAppUrl('https://example.com/local-note/index.html?foo=bar&app=1'),
    true,
  );
  assert.equal(isAppUrl('https://example.com/'), false);
  assert.equal(isAppUrl('https://example.com/local-note/'), false);
  assert.equal(isAppUrl('https://example.com/local-note/?app=0'), false);
  assert.equal(isAppUrl('https://example.com/local-note/?app=2'), false);
});

test('extractAppShellAssetUrls collects strictly same-origin assets and ignores external/data URLs', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <link rel="icon" href="/local-note/icon.svg" />
        <link rel="stylesheet" crossorigin href="/local-note/assets/index-abc.css" />
        <link rel="manifest" href="/local-note/manifest.webmanifest" />
        <link rel="stylesheet" href="https://cdn.example.com/evil.css" />
        <link rel="icon" href="data:image/svg+xml,<svg></svg>" />
        <script type="module" crossorigin src="/local-note/assets/index-123.js"></script>
      </head>
    </html>
  `;

  const urls = extractAppShellAssetUrls(
    html,
    'https://user.github.io/local-note/',
  );
  assert.deepEqual(urls, [
    'https://user.github.io/local-note/assets/index-123.js',
    'https://user.github.io/local-note/assets/index-abc.css',
    'https://user.github.io/local-note/icon.svg',
    'https://user.github.io/local-note/manifest.webmanifest',
  ]);
});

test('areSnapshotsIdentical detects both HTML changes and asset hash changes', () => {
  const baseHtml = '<script src="/assets/index-aaa.js"></script>';
  const sameHtmlWhitespace = '<script   src="/assets/index-aaa.js"></script>\r\n';
  const changedHtml = '<script src="/assets/index-bbb.js"></script>';

  assert.equal(
    areSnapshotsIdentical(
      baseHtml,
      sameHtmlWhitespace,
      ['https://x/assets/index-aaa.js'],
      ['https://x/assets/index-aaa.js'],
    ),
    true,
  );
  assert.equal(
    areSnapshotsIdentical(
      baseHtml,
      changedHtml,
      ['https://x/assets/index-aaa.js'],
      ['https://x/assets/index-bbb.js'],
    ),
    false,
  );
  assert.equal(
    areSnapshotsIdentical(
      baseHtml,
      baseHtml,
      ['https://x/assets/index-aaa.js'],
      ['https://x/assets/index-aaa.js', 'https://x/assets/extra-bbb.js'],
    ),
    false,
  );
});

test('getCanonicalIndexUrl and normalizeSameOriginUrls handle trailing slashes cleanly', () => {
  assert.equal(
    getCanonicalIndexUrl('https://user.github.io/local-note'),
    'https://user.github.io/local-note/index.html',
  );
  assert.equal(
    getCanonicalIndexUrl('https://user.github.io/local-note/'),
    'https://user.github.io/local-note/index.html',
  );
  assert.deepEqual(
    normalizeSameOriginUrls(
      [
        'assets/app.js#v1',
        'https://other.example/x.js',
        './assets/app.js',
      ],
      'https://user.github.io/local-note/',
    ),
    ['https://user.github.io/local-note/assets/app.js'],
  );
});

test('staging cache constant and progress helpers compute honest percentages', () => {
  assert.equal(PINNED_STAGING_CACHE_NAME, 'pinned-app-cache-staging');
  assert.equal(formatTransferBytes(0), '0 B');
  assert.equal(formatTransferBytes(420), '420 B');
  assert.equal(formatTransferBytes(1536), '1.5 KB');
  assert.equal(formatTransferBytes(1024 * 1024 * 1.4), '1.4 MB');

  assert.equal(
    getAssetDisplayName('https://user.github.io/local-note/assets/index-a1b2.js'),
    'index-a1b2.js',
  );
  assert.equal(
    getAssetDisplayName('https://user.github.io/local-note/'),
    'index.html',
  );

  // Uses byte percentage when totalBytes is known
  assert.deepEqual(
    computeDownloadPercent({
      completedFiles: 1,
      totalFiles: 10,
      receivedBytes: 500,
      totalBytes: 1000,
    }),
    {percent: 50, mode: 'bytes'},
  );

  // Clamps bytes to 100% max
  assert.deepEqual(
    computeDownloadPercent({
      completedFiles: 10,
      totalFiles: 10,
      receivedBytes: 1200,
      totalBytes: 1000,
    }),
    {percent: 100, mode: 'bytes'},
  );

  // Falls back strictly to completedFiles / totalFiles when Content-Length is missing
  assert.deepEqual(
    computeDownloadPercent({
      completedFiles: 5,
      totalFiles: 14,
      receivedBytes: 204800,
      totalBytes: null,
    }),
    {percent: 36, mode: 'files'},
  );
});

test('buildAppReloadUrl preserves ?app=1 query parameter cleanly', () => {
  assert.equal(
    buildAppReloadUrl('https://user.github.io/local-note/?app=1', false),
    'https://user.github.io/local-note/?app=1',
  );
  assert.equal(
    buildAppReloadUrl('https://user.github.io/local-note/?app=1&foo=bar#top', true),
    'https://user.github.io/local-note/?app=1&foo=bar#top',
  );
  assert.equal(
    buildAppReloadUrl('https://user.github.io/local-note/', true),
    'https://user.github.io/local-note/?app=1',
  );
  assert.equal(
    buildAppReloadUrl('https://user.github.io/local-note/', false),
    'https://user.github.io/local-note/',
  );
});
