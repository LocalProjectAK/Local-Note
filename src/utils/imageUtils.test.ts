import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocalImageSrc,
  computeScaledDimensions,
  extractImageIdsFromHtml,
  parseLocalImageId,
  resolveNoteImages,
} from './imageUtils';
import type {StoredImage} from '../types/notebook';

test('computeScaledDimensions scales proportionally when exceeding max dimension', () => {
  assert.deepEqual(computeScaledDimensions(800, 600, 1600), {
    width: 800,
    height: 600,
  });
  assert.deepEqual(computeScaledDimensions(3200, 1600, 1600), {
    width: 1600,
    height: 800,
  });
  assert.deepEqual(computeScaledDimensions(1000, 2000, 1600), {
    width: 800,
    height: 1600,
  });
});

test('extractImageIdsFromHtml and parseLocalImageId extract unique local image IDs', () => {
  const html =
    '<p>Spectrum:</p>' +
    '<img data-image-id="img_1" src="local-img://img_1" alt="IR" />' +
    '<img src="local-img://img_2" />' +
    '<img data-image-id="img_1" src="local-img://img_1" />';

  assert.equal(parseLocalImageId(buildLocalImageSrc('img_9')), 'img_9');
  assert.equal(parseLocalImageId('https://example.com/a.png'), null);
  assert.deepEqual(extractImageIdsFromHtml(html), ['img_1', 'img_2']);
});

test('resolveNoteImages rewrites local-img references to data URLs or Object URLs cleanly', async () => {
  const mockImg: StoredImage = {
    id: 'img_abc',
    mimeType: 'image/png',
    dataBase64: 'AAAA',
    width: 400,
    height: 300,
    createdAt: 100,
    updatedAt: 100,
  };
  const getter = async (id: string) => (id === 'img_abc' ? mockImg : null);

  const html =
    '<p>Chart:</p><img data-image-id="img_abc" src="local-img://img_abc" alt="Plot"><img src="local-img://missing_1">';

  const dataRes = await resolveNoteImages(html, getter, 'dataUrl');
  assert.match(dataRes.html, /src="data:image\/png;base64,AAAA"/);
  assert.doesNotMatch(dataRes.html, /local-img:\/\//);
  assert.equal(dataRes.imagesById.get('img_abc')?.width, 400);

  const objRes = await resolveNoteImages(
    html,
    getter,
    'objectUrl',
    (img) => `blob:local/${img.id}`,
  );
  assert.match(objRes.html, /src="blob:local\/img_abc"/);
});
