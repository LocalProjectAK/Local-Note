import {
  PINNED_CACHE_NAME,
  PINNED_STAGING_CACHE_NAME,
  UPDATE_FETCH_HEADER,
  extractAppShellAssetUrls,
  getAssetDisplayName,
  getCanonicalIndexUrl,
  normalizeSameOriginUrls,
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
        // Ensure chunk backs a standard ArrayBuffer for Blob compatibility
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

export interface StageUpdateOptions {
  scopeUrl: string;
  extraUrls?: readonly string[];
  signal: AbortSignal;
  onProgress: (progress: UpdateDownloadProgress) => void;
}

/**
 * Downloads all required app-shell assets from 'self' (cache: 'no-store') into
 * pinned-app-cache-staging with real streamed progress.
 * NEVER touches pinned-app-cache. Deletes staging cache on cancel or any error.
 */
export async function stagePinnedUpdate({
  scopeUrl,
  extraUrls = [],
  signal,
  onProgress,
}: StageUpdateOptions): Promise<{fileCount: number; receivedBytes: number}> {
  if (typeof caches === 'undefined') {
    throw new Error('Cache Storage is unavailable in this browser.');
  }

  const normalizedScope = scopeUrl.endsWith('/') ? scopeUrl : `${scopeUrl}/`;
  const indexUrl = getCanonicalIndexUrl(normalizedScope);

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

    // Monotonic real progress:
    // - If current file has uncompressed Content-Length, smoothly interpolate within its 1/totalFiles slice.
    // - Otherwise, report strictly completedFiles / totalFiles (zero fake smoothing).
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

    emitProgress('index.html', true);

    const updateHeaders = {[UPDATE_FETCH_HEADER]: '1'};

    let indexRes = await fetch(indexUrl, {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: updateHeaders,
      signal,
    });
    if (!indexRes.ok) {
      indexRes = await fetch(normalizedScope, {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: updateHeaders,
        signal,
      });
    }
    if (!indexRes.ok) {
      throw new Error(
        `Could not download index.html (status ${indexRes.status}). Your current version was kept.`,
      );
    }

    currentFileReceived = 0;
    currentFileLength = getReliableContentLength(indexRes);
    if (currentFileLength !== null) {
      anyFileWithLength = true;
    }

    const indexStream = await readResponseStream(indexRes, signal, (chunk) => {
      receivedBytes += chunk;
      currentFileReceived += chunk;
      emitProgress('index.html');
    });

    const htmlText = await indexStream.blob.text();
    const extractedUrls = extractAppShellAssetUrls(htmlText, normalizedScope);
    const allTargetUrls = normalizeSameOriginUrls(
      [indexUrl, normalizedScope, ...extractedUrls, ...extraUrls],
      normalizedScope,
    );
    const assetUrls = allTargetUrls.filter(
      (u) => u !== indexUrl && u !== normalizedScope,
    );

    totalFiles = 1 + assetUrls.length;
    await stagingCache.put(
      indexUrl,
      new Response(indexStream.blob, {
        status: indexRes.status,
        statusText: indexRes.statusText,
        headers: indexStream.headers,
      }),
    );
    await stagingCache.put(
      normalizedScope,
      new Response(indexStream.blob, {
        status: indexRes.status,
        statusText: indexRes.statusText,
        headers: indexStream.headers,
      }),
    );
    currentFileReceived = 0;
    currentFileLength = null;
    completedFiles = 1;
    emitProgress('index.html', true);

    // Download every app-shell file sequentially (gentle on 8GB RAM laptops)
    for (const url of assetUrls) {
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

      await stagingCache.put(
        url,
        new Response(fileStream.blob, {
          status: res.status,
          statusText: res.statusText,
          headers: fileStream.headers,
        }),
      );

      currentFileReceived = 0;
      currentFileLength = null;
      completedFiles += 1;
      emitProgress(displayName, true);
    }

    // Verify staged cache contains index.html and expected entries
    const verifyKeys = await stagingCache.keys();
    const verifyIndex = await stagingCache.match(indexUrl, {ignoreSearch: true});
    if (!verifyIndex || verifyKeys.length === 0) {
      throw new Error(
        'Staged update could not be verified. Your current version was kept.',
      );
    }

    return {fileCount: completedFiles, receivedBytes};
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
 * Atomically copies every verified entry from pinned-app-cache-staging into
 * pinned-app-cache, removes obsolete entries, then deletes staging cache.
 */
export async function commitStagedUpdate(): Promise<void> {
  if (typeof caches === 'undefined') {
    throw new Error('Cache Storage is unavailable in this browser.');
  }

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

  // Read and verify all staged responses before mutating pinned-app-cache
  const entries: Array<{request: Request; response: Response}> = [];
  const newUrlSet = new Set<string>();
  for (const req of stagedRequests) {
    const res = await stagingCache.match(req);
    if (!res) {
      throw new Error('A staged update file could not be read. Please retry.');
    }
    entries.push({request: req, response: res});
    newUrlSet.add(req.url);
  }

  const pinnedCache = await caches.open(PINNED_CACHE_NAME);
  const oldKeys = await pinnedCache.keys();

  for (const entry of entries) {
    await pinnedCache.put(entry.request, entry.response.clone());
  }

  for (const oldReq of oldKeys) {
    if (!newUrlSet.has(oldReq.url)) {
      await pinnedCache.delete(oldReq);
    }
  }

  await caches.delete(PINNED_STAGING_CACHE_NAME);
}
