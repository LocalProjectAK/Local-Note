import {
  PINNED_CACHE_NAME,
  PINNED_STAGING_CACHE_NAME,
  UPDATE_FETCH_HEADER,
  getAssetDisplayName,
  getCanonicalAppAssetsUrl,
  getCanonicalIndexUrl,
  parseAppAssetsManifest,
  resolveManifestAssetUrls,
  type AppAssetsManifest,
  type UpdateDownloadProgress,
} from './pwaUpdateUtils';

function isAbortError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  return false;
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new DOMException('Update download cancelled.', 'AbortError');
  }
}

/**
 * Only trust Content-Length when the response is uncompressed so streamed
 * decoded byte counts match the header 1:1.
 */
function getReliableContentLength(res: Response): number | null {
  if (res.headers.get('content-encoding')) return null;
  const raw = res.headers.get('content-length');
  if (!raw) return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.floor(parsed);
}

function buildDecodedResponseHeaders(
  original: Headers,
  decodedByteLength: number,
): Headers {
  const headers = new Headers(original);
  // Response.body.getReader() yields decoded bytes, so strip wire-encoding headers
  headers.delete('content-encoding');
  headers.delete('transfer-encoding');
  headers.set('content-length', String(decodedByteLength));
  return headers;
}

async function readResponseStream(
  res: Response,
  signal: AbortSignal,
  onChunk: (bytes: number) => void,
): Promise<{blob: Blob; byteLength: number; headers: Headers}> {
  const contentType = res.headers.get('content-type') || undefined;

  if (!res.body || typeof res.body.getReader !== 'function') {
    throwIfAborted(signal);
    const buffer = await res.arrayBuffer();
    throwIfAborted(signal);
    onChunk(buffer.byteLength);
    return {
      blob: new Blob([buffer], {type: contentType}),
      byteLength: buffer.byteLength,
      headers: buildDecodedResponseHeaders(res.headers, buffer.byteLength),
    };
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let totalRead = 0;

  try {
    while (true) {
      if (signal.aborted) {
        await reader.cancel().catch(() => {});
        throw new DOMException('Update download cancelled.', 'AbortError');
      }
      const {done, value} = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        const copy = new Uint8Array(value.byteLength);
        copy.set(value);
        chunks.push(copy);
        totalRead += copy.byteLength;
        onChunk(copy.byteLength);
      }
    }
  } finally {
    reader.releaseLock();
  }

  throwIfAborted(signal);
  return {
    blob: new Blob(chunks, {type: contentType}),
    byteLength: totalRead,
    headers: buildDecodedResponseHeaders(res.headers, totalRead),
  };
}

/**
 * Deletes any abandoned or failed staging cache without touching pinned-app-cache.
 */
export async function cleanupStagedCache(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    if (await caches.has(PINNED_STAGING_CACHE_NAME)) {
      await caches.delete(PINNED_STAGING_CACHE_NAME);
    }
  } catch {
    // Ignore transient cache storage errors during cleanup
  }
}

/**
 * Fetches ./app-assets.json strictly from 'self' with cache: 'no-store'
 * and UPDATE_FETCH_HEADER so the Service Worker never serves a pinned copy.
 */
export async function fetchServerAppAssetsManifest(
  scopeUrl: string,
  signal?: AbortSignal,
): Promise<{manifest: AppAssetsManifest; rawText: string; status: number; statusText: string; headers: Headers} | null> {
  const manifestUrl = getCanonicalAppAssetsUrl(scopeUrl);
  const res = await fetch(manifestUrl, {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: {[UPDATE_FETCH_HEADER]: '1'},
    signal,
  });
  if (!res.ok) {
    return null;
  }
  const rawText = await res.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return null;
  }
  const manifest = parseAppAssetsManifest(parsed);
  if (!manifest) {
    return null;
  }
  return {
    manifest,
    rawText,
    status: res.status,
    statusText: res.statusText,
    headers: new Headers(res.headers),
  };
}

/**
 * Reads the currently pinned app-assets.json from pinned-app-cache.
 * Returns null if pinned-app-cache is missing or predates app-assets.json.
 */
export async function readPinnedAppAssetsManifest(
  scopeUrl: string,
): Promise<AppAssetsManifest | null> {
  if (typeof caches === 'undefined') return null;
  if (!(await caches.has(PINNED_CACHE_NAME))) return null;
  const pinnedCache = await caches.open(PINNED_CACHE_NAME);
  const manifestUrl = getCanonicalAppAssetsUrl(scopeUrl);
  const res = await pinnedCache.match(manifestUrl, {ignoreSearch: true});
  if (!res) return null;
  try {
    const parsed = await res.json();
    return parseAppAssetsManifest(parsed);
  } catch {
    return null;
  }
}

export interface StageUpdateOptions {
  scopeUrl: string;
  signal: AbortSignal;
  onProgress: (progress: UpdateDownloadProgress) => void;
}

/**
 * Downloads EVERY asset listed in ./app-assets.json (plus index.html and
 * app-assets.json itself) from 'self' with cache: 'no-store' into
 * pinned-app-cache-staging with real streamed progress.
 * NEVER touches pinned-app-cache. Deletes staging cache on cancel or any error.
 */
export async function stagePinnedUpdate({
  scopeUrl,
  signal,
  onProgress,
}: StageUpdateOptions): Promise<{
  buildId: string;
  fileCount: number;
  receivedBytes: number;
}> {
  if (typeof caches === 'undefined') {
    throw new Error('Cache Storage is unavailable in this browser.');
  }

  const normalizedScope = scopeUrl.endsWith('/') ? scopeUrl : `${scopeUrl}/`;
  const indexUrl = getCanonicalIndexUrl(normalizedScope);
  const manifestUrl = getCanonicalAppAssetsUrl(normalizedScope);
  const updateHeaders = {[UPDATE_FETCH_HEADER]: '1'};

  let receivedBytes = 0;
  let currentFileReceived = 0;
  let currentFileLength: number | null = null;
  let completedFiles = 0;
  let totalFiles = 1;
  let anyFileWithLength = false;
  let lastEmitTs = 0;

  const emitProgress = (currentFile: string, force = false) => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!force && now - lastEmitTs < 50) return;
    lastEmitTs = now;

    const fileFraction =
      currentFileLength !== null && currentFileLength > 0
        ? Math.min(1, currentFileReceived / currentFileLength)
        : 0;
    const rawPercent =
      totalFiles > 0
        ? Math.round(((completedFiles + fileFraction) / totalFiles) * 100)
        : 0;
    const mode: 'bytes' | 'files' = anyFileWithLength ? 'bytes' : 'files';

    onProgress({
      completedFiles,
      totalFiles,
      currentFile,
      receivedBytes,
      totalBytes: null,
      percent: Math.max(0, Math.min(100, rawPercent)),
      mode,
    });
  };

  await cleanupStagedCache();

  try {
    throwIfAborted(signal);
    const stagingCache = await caches.open(PINNED_STAGING_CACHE_NAME);

    emitProgress('app-assets.json', true);

    const serverManifestPayload = await fetchServerAppAssetsManifest(
      normalizedScope,
      signal,
    );
    if (!serverManifestPayload) {
      throw new Error(
        'Could not download app-assets.json. Update cancelled and current version kept.',
      );
    }

    const {manifest, rawText} = serverManifestPayload;
    const allTargetUrls = resolveManifestAssetUrls(manifest, normalizedScope);
    const downloadUrls = allTargetUrls.filter((u) => u !== manifestUrl);
    totalFiles = 1 + downloadUrls.length;

    const manifestBlob = new Blob([rawText], {
      type: 'application/json; charset=utf-8',
    });
    receivedBytes += manifestBlob.size;
    await stagingCache.put(
      manifestUrl,
      new Response(manifestBlob, {
        status: serverManifestPayload.status,
        statusText: serverManifestPayload.statusText,
        headers: buildDecodedResponseHeaders(
          serverManifestPayload.headers,
          manifestBlob.size,
        ),
      }),
    );
    completedFiles = 1;
    emitProgress('app-assets.json', true);

    // Download every single app-shell asset sequentially (gentle on 8GB RAM laptops)
    for (const url of downloadUrls) {
      throwIfAborted(signal);
      const displayName = getAssetDisplayName(url, normalizedScope);
      currentFileReceived = 0;
      currentFileLength = null;
      emitProgress(displayName, true);

      const res = await fetch(url, {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: updateHeaders,
        signal,
      });

      if (!res.ok) {
        throw new Error(
          `Could not download ${displayName} (status ${res.status}). Update cancelled and current version kept.`,
        );
      }

      currentFileLength = getReliableContentLength(res);
      if (currentFileLength !== null) {
        anyFileWithLength = true;
      }

      const fileStream = await readResponseStream(res, signal, (chunk) => {
        receivedBytes += chunk;
        currentFileReceived += chunk;
        emitProgress(displayName);
      });

      const responseToStore = () =>
        new Response(fileStream.blob, {
          status: res.status,
          statusText: res.statusText,
          headers: fileStream.headers,
        });

      await stagingCache.put(url, responseToStore());
      // Ensure canonical scope entry mirrors index.html for Installed App navigation
      if (url === indexUrl) {
        await stagingCache.put(normalizedScope, responseToStore());
      }

      currentFileReceived = 0;
      currentFileLength = null;
      completedFiles += 1;
      emitProgress(displayName, true);
    }

    // Verify EVERY required entry exists in pinned-app-cache-staging
    const verifyIndex = await stagingCache.match(indexUrl, {ignoreSearch: true});
    const verifyManifest = await stagingCache.match(manifestUrl, {
      ignoreSearch: true,
    });
    if (!verifyIndex || !verifyManifest) {
      throw new Error(
        'Staged update is missing core files (index.html or app-assets.json). Your current version was kept.',
      );
    }

    for (const requiredUrl of allTargetUrls) {
      const matched = await stagingCache.match(requiredUrl, {
        ignoreSearch: true,
      });
      if (!matched) {
        throw new Error(
          `Staged update is missing ${getAssetDisplayName(requiredUrl, normalizedScope)}. Your current version was kept.`,
        );
      }
    }

    return {
      buildId: manifest.buildId,
      fileCount: completedFiles,
      receivedBytes,
    };
  } catch (err) {
    await cleanupStagedCache();
    if (isAbortError(err)) {
      throw err;
    }
    throw err instanceof Error
      ? err
      : new Error('Download failed. Your current installed version was kept.');
  }
}

/**
 * Verifies every required entry exists in pinned-app-cache-staging (including
 * index.html and app-assets.json), clears old entries from pinned-app-cache,
 * copies EVERY entry with canonical keys, verifies the committed snapshot, and
 * deletes pinned-app-cache-staging.
 */
export async function commitStagedUpdate(scopeUrl: string): Promise<void> {
  if (typeof caches === 'undefined') {
    throw new Error('Cache Storage is unavailable in this browser.');
  }

  const normalizedScope = scopeUrl.endsWith('/') ? scopeUrl : `${scopeUrl}/`;
  const indexUrl = getCanonicalIndexUrl(normalizedScope);
  const manifestUrl = getCanonicalAppAssetsUrl(normalizedScope);

  const hasStaging = await caches.has(PINNED_STAGING_CACHE_NAME);
  if (!hasStaging) {
    throw new Error('Staged update cache is missing. Please retry the update.');
  }

  const stagingCache = await caches.open(PINNED_STAGING_CACHE_NAME);
  const stagedRequests = await stagingCache.keys();
  if (stagedRequests.length === 0) {
    await cleanupStagedCache();
    throw new Error('Staged update cache is empty. Please retry the update.');
  }

  // Strictly verify index.html and app-assets.json before mutating pinned-app-cache
  const stagedIndexRes = await stagingCache.match(indexUrl, {
    ignoreSearch: true,
  });
  const stagedManifestRes = await stagingCache.match(manifestUrl, {
    ignoreSearch: true,
  });
  if (!stagedIndexRes || !stagedManifestRes) {
    throw new Error(
      'Staged update is incomplete (missing index.html or app-assets.json). Current version kept.',
    );
  }

  let stagedManifest: AppAssetsManifest | null = null;
  try {
    stagedManifest = parseAppAssetsManifest(
      await stagedManifestRes.clone().json(),
    );
  } catch {
    stagedManifest = null;
  }
  if (!stagedManifest) {
    throw new Error(
      'Staged app-assets.json could not be verified. Current version kept.',
    );
  }

  // Verify every URL listed in staged app-assets.json exists in staging
  const requiredUrls = resolveManifestAssetUrls(
    stagedManifest,
    normalizedScope,
  );
  for (const requiredUrl of requiredUrls) {
    const ok = await stagingCache.match(requiredUrl, {ignoreSearch: true});
    if (!ok) {
      throw new Error(
        `Staged update is missing ${getAssetDisplayName(requiredUrl, normalizedScope)}. Current version kept.`,
      );
    }
  }

  // Read every staged entry into memory before clearing pinned-app-cache
  const entries: Array<{url: string; response: Response}> = [];
  for (const req of stagedRequests) {
    const res = await stagingCache.match(req);
    if (!res) {
      throw new Error('A staged update file could not be read. Please retry.');
    }
    const parsedUrl = new URL(req.url, normalizedScope);
    parsedUrl.search = '';
    parsedUrl.hash = '';
    entries.push({url: parsedUrl.href, response: res});
  }

  const pinnedCache = await caches.open(PINNED_CACHE_NAME);
  const oldKeys = await pinnedCache.keys();

  // Clear ALL old entries from pinned-app-cache first so no stale keys survive
  for (const oldReq of oldKeys) {
    await pinnedCache.delete(oldReq);
  }

  // Copy every verified entry using canonical search-free URLs
  for (const entry of entries) {
    await pinnedCache.put(entry.url, entry.response.clone());
  }

  // Guarantee canonical index.html, scope root, and app-assets.json keys exist
  await pinnedCache.put(indexUrl, stagedIndexRes.clone());
  await pinnedCache.put(normalizedScope, stagedIndexRes.clone());
  await pinnedCache.put(manifestUrl, stagedManifestRes.clone());

  // Final verification on pinned-app-cache before deleting staging
  const committedIndex = await pinnedCache.match(indexUrl, {ignoreSearch: true});
  const committedManifest = await pinnedCache.match(manifestUrl, {
    ignoreSearch: true,
  });
  if (!committedIndex || !committedManifest) {
    throw new Error(
      'Could not verify updated files in local app cache. Please retry.',
    );
  }

  await caches.delete(PINNED_STAGING_CACHE_NAME);
}
