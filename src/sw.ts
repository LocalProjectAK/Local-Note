import {
  PINNED_CACHE_NAME,
  PINNED_STAGING_CACHE_NAME,
  UPDATE_FETCH_HEADER,
  WEBSITE_CACHE_NAME,
  areSnapshotsIdentical,
  compareAppAssetsManifests,
  extractAppShellAssetUrls,
  getCanonicalAppAssetsUrl,
  getCanonicalIndexUrl,
  isAppUrl,
  normalizeSameOriginUrls,
  parseAppAssetsManifest,
  resolveManifestAssetUrls,
  type AppAssetsManifest,
} from './utils/pwaUpdateUtils';

type PrecacheEntry = string | {url: string; revision?: string | null};

interface SWExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SWFetchEvent extends SWExtendableEvent {
  request: Request;
  clientId: string;
  respondWith(response: Promise<Response> | Response): void;
}

interface SWClient {
  url: string;
}

interface SWMessageEvent extends SWExtendableEvent {
  data: {
    type?: string;
    urls?: string[];
  } | null;
  ports: ReadonlyArray<MessagePort>;
}

interface SWGlobalScope {
  __WB_MANIFEST?: PrecacheEntry[];
  location: Location;
  registration: ServiceWorkerRegistration;
  clients: {
    get(id: string): Promise<SWClient | undefined>;
    claim(): Promise<void>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(
    type: 'install' | 'activate',
    listener: (event: SWExtendableEvent) => void,
  ): void;
  addEventListener(
    type: 'fetch',
    listener: (event: SWFetchEvent) => void,
  ): void;
  addEventListener(
    type: 'message',
    listener: (event: SWMessageEvent) => void,
  ): void;
}

// Workbox injectManifest searches the bundled output literally for `self.__WB_MANIFEST`
declare global {
  interface Window {
    __WB_MANIFEST?: PrecacheEntry[];
  }
}

const sw = self as unknown as SWGlobalScope;
const RAW_PRECACHE_MANIFEST: PrecacheEntry[] = (self as unknown as SWGlobalScope)
  .__WB_MANIFEST as PrecacheEntry[];

function getScopeUrl(): string {
  const scope = sw.registration?.scope || sw.location.href;
  return scope.endsWith('/') ? scope : `${scope}/`;
}

function getPrecacheUrls(): string[] {
  const scope = getScopeUrl();
  const manifest = Array.isArray(RAW_PRECACHE_MANIFEST)
    ? RAW_PRECACHE_MANIFEST
    : [];
  const raw = manifest
    .map((entry) => (typeof entry === 'string' ? entry : entry?.url))
    .filter((u): u is string => Boolean(u));
  return normalizeSameOriginUrls(raw, scope);
}

async function fetchFresh(url: string): Promise<Response> {
  return fetch(url, {cache: 'no-store', credentials: 'same-origin'});
}

async function getPinnedIndexResponse(cache: Cache): Promise<Response | undefined> {
  const scope = getScopeUrl();
  const indexUrl = getCanonicalIndexUrl(scope);
  return (
    (await cache.match(indexUrl, {ignoreSearch: true})) ??
    (await cache.match(scope, {ignoreSearch: true}))
  );
}

/**
 * Snapshots all current app shell assets into pinned-app-cache ONLY when it
 * does not exist or is empty. Never overwrites an existing frozen snapshot.
 */
async function snapshotPinnedCacheIfMissing(): Promise<boolean> {
  const hasPinned = await caches.has(PINNED_CACHE_NAME);
  if (hasPinned) {
    const existingCache = await caches.open(PINNED_CACHE_NAME);
    const existingKeys = await existingCache.keys();
    if (existingKeys.length > 0) {
      return false;
    }
  }

  const scope = getScopeUrl();
  const indexUrl = getCanonicalIndexUrl(scope);
  const manifestUrl = getCanonicalAppAssetsUrl(scope);
  const cache = await caches.open(PINNED_CACHE_NAME);

  const indexRes = await fetchFresh(indexUrl).catch(() => fetchFresh(scope));
  if (!indexRes.ok) {
    throw new Error('Could not snapshot index.html into pinned-app-cache');
  }

  let manifestUrls: string[] = [];
  try {
    const manifestRes = await fetchFresh(manifestUrl);
    if (manifestRes.ok) {
      const rawText = await manifestRes.text();
      const parsed = parseAppAssetsManifest(JSON.parse(rawText));
      if (parsed) {
        manifestUrls = resolveManifestAssetUrls(parsed, scope);
        await cache.put(
          manifestUrl,
          new Response(rawText, {
            status: manifestRes.status,
            statusText: manifestRes.statusText,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
            },
          }),
        );
      }
    }
  } catch {
    // Older/dev builds may not have app-assets.json
  }

  const htmlText = await indexRes.clone().text();
  const extractedUrls = extractAppShellAssetUrls(htmlText, scope);
  const precacheUrls = getPrecacheUrls();
  const allUrls = normalizeSameOriginUrls(
    [indexUrl, scope, ...manifestUrls, ...precacheUrls, ...extractedUrls],
    scope,
  );

  // Store canonical index.html and scope entry
  await cache.put(indexUrl, indexRes.clone());
  await cache.put(scope, indexRes.clone());

  // Snapshot all app shell assets sequentially to be gentle on 8GB-RAM laptops
  for (const url of allUrls) {
    if (url === indexUrl || url === scope || url === manifestUrl) continue;
    try {
      const res = await fetch(url, {cache: 'default', credentials: 'same-origin'});
      if (res.ok) {
        await cache.put(url, res);
      }
    } catch {
      // Skip optional assets that fail during initial snapshot
    }
  }

  return true;
}

async function refreshWebsiteCache(): Promise<void> {
  const scope = getScopeUrl();
  const precacheUrls = getPrecacheUrls();
  if (precacheUrls.length === 0) return;

  const cache = await caches.open(WEBSITE_CACHE_NAME);
  for (const url of precacheUrls) {
    try {
      const res = await fetchFresh(url);
      if (res.ok) {
        await cache.put(url, res);
      }
    } catch {
      // Ignore individual asset failures during SW install
    }
  }
  // Ensure scope root maps cleanly to latest index.html for offline website fallback
  const indexUrl = getCanonicalIndexUrl(scope);
  const indexRes = await cache.match(indexUrl, {ignoreSearch: true});
  if (indexRes) {
    await cache.put(scope, indexRes.clone());
  }
}

async function checkForPinnedUpdate(): Promise<{
  status: 'offline' | 'up-to-date' | 'update-available';
  serverUrls?: string[];
}> {
  const scope = getScopeUrl();
  const indexUrl = getCanonicalIndexUrl(scope);
  const manifestUrl = getCanonicalAppAssetsUrl(scope);

  // Primary source of truth: ./app-assets.json
  try {
    const serverManifestRes = await fetchFresh(manifestUrl);
    if (serverManifestRes.ok) {
      const serverManifest = parseAppAssetsManifest(
        await serverManifestRes.json(),
      );
      if (serverManifest) {
        let pinnedManifest: AppAssetsManifest | null = null;
        if (await caches.has(PINNED_CACHE_NAME)) {
          const pinnedCache = await caches.open(PINNED_CACHE_NAME);
          const pinnedManifestRes = await pinnedCache.match(manifestUrl, {
            ignoreSearch: true,
          });
          if (pinnedManifestRes) {
            try {
              pinnedManifest = parseAppAssetsManifest(
                await pinnedManifestRes.json(),
              );
            } catch {
              pinnedManifest = null;
            }
          }
        }
        const comparison = compareAppAssetsManifests(
          pinnedManifest,
          serverManifest,
        );
        if (comparison === 'up-to-date') {
          return {status: 'up-to-date'};
        }
        return {
          status: 'update-available',
          serverUrls: resolveManifestAssetUrls(serverManifest, scope),
        };
      }
    }
  } catch {
    return {status: 'offline'};
  }

  // Fallback for older builds without app-assets.json
  let serverIndexRes: Response;
  try {
    serverIndexRes = await fetchFresh(indexUrl);
    if (!serverIndexRes.ok) {
      serverIndexRes = await fetchFresh(scope);
    }
    if (!serverIndexRes.ok) {
      return {status: 'offline'};
    }
  } catch {
    return {status: 'offline'};
  }

  const serverHtml = await serverIndexRes.text();
  const serverAssets = extractAppShellAssetUrls(serverHtml, scope);

  const pinnedExists = await caches.has(PINNED_CACHE_NAME);
  if (!pinnedExists) {
    return {
      status: 'update-available',
      serverUrls: normalizeSameOriginUrls(
        [indexUrl, scope, ...serverAssets],
        scope,
      ),
    };
  }

  const pinnedCache = await caches.open(PINNED_CACHE_NAME);
  const pinnedIndexRes = await getPinnedIndexResponse(pinnedCache);
  if (!pinnedIndexRes) {
    return {
      status: 'update-available',
      serverUrls: normalizeSameOriginUrls(
        [indexUrl, scope, ...serverAssets],
        scope,
      ),
    };
  }

  const pinnedHtml = await pinnedIndexRes.text();
  const pinnedAssets = extractAppShellAssetUrls(pinnedHtml, scope);

  if (areSnapshotsIdentical(pinnedHtml, serverHtml, pinnedAssets, serverAssets)) {
    return {status: 'up-to-date'};
  }

  return {
    status: 'update-available',
    serverUrls: normalizeSameOriginUrls(
      [indexUrl, scope, ...serverAssets],
      scope,
    ),
  };
}

/**
 * Downloads the new version atomically into a staging map, and ONLY replaces
 * pinned-app-cache once every required core asset downloads cleanly.
 */
async function applyPinnedUpdate(extraUrls: readonly string[] = []): Promise<{
  status: 'updated' | 'error';
  message?: string;
}> {
  const scope = getScopeUrl();
  const indexUrl = getCanonicalIndexUrl(scope);

  let serverIndexRes: Response;
  try {
    serverIndexRes = await fetchFresh(indexUrl);
    if (!serverIndexRes.ok) {
      serverIndexRes = await fetchFresh(scope);
    }
    if (!serverIndexRes.ok) {
      return {status: 'error', message: 'Failed to download the latest version.'};
    }
  } catch {
    return {
      status: 'error',
      message: 'You appear to be offline. Your current version was kept safely.',
    };
  }

  const htmlText = await serverIndexRes.clone().text();
  const extractedUrls = extractAppShellAssetUrls(htmlText, scope);
  const targetUrls = normalizeSameOriginUrls(
    [indexUrl, scope, ...extractedUrls, ...extraUrls],
    scope,
  );

  const staged = new Map<string, Response>();
  staged.set(indexUrl, serverIndexRes.clone());
  staged.set(scope, serverIndexRes.clone());

  // Download all new assets BEFORE touching pinned-app-cache
  for (const url of targetUrls) {
    if (url === indexUrl || url === scope) continue;
    try {
      const res = await fetchFresh(url);
      if (!res.ok) {
        if (extractedUrls.includes(url)) {
          return {
            status: 'error',
            message: 'Could not download all required app files. Update cancelled.',
          };
        }
        continue;
      }
      staged.set(url, res);
    } catch {
      if (extractedUrls.includes(url)) {
        return {
          status: 'error',
          message: 'Network interrupted while downloading update. Current version kept.',
        };
      }
    }
  }

  // Commit staged snapshot atomically into pinned-app-cache
  const pinnedCache = await caches.open(PINNED_CACHE_NAME);
  const oldKeys = await pinnedCache.keys();
  const newUrlSet = new Set(staged.keys());

  for (const [url, response] of staged.entries()) {
    await pinnedCache.put(url, response);
  }
  for (const oldReq of oldKeys) {
    if (!newUrlSet.has(oldReq.url)) {
      await pinnedCache.delete(oldReq);
    }
  }

  return {status: 'updated'};
}

// ---------------------------------------------------------------------------
// Lifecycle Events
// ---------------------------------------------------------------------------

sw.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // Always keep website-live-cache warm with the newest build
      await refreshWebsiteCache();
      // Only create pinned-app-cache on first install / if missing
      try {
        await snapshotPinnedCacheIfMissing();
      } catch {
        // Retry lazily when Installed App opens or calls SNAPSHOT_PINNED_IF_MISSING
      }
      // Do NOT call skipWaiting() here so Installed App never silently updates
    })(),
  );
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Remove unknown legacy caches while strictly preserving pinned, staging, and website caches
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (name) =>
              name !== PINNED_CACHE_NAME &&
              name !== PINNED_STAGING_CACHE_NAME &&
              name !== WEBSITE_CACHE_NAME,
          )
          .map((name) => caches.delete(name)),
      );
      await sw.clients.claim();
    })(),
  );
});

// ---------------------------------------------------------------------------
// Fetch Routing: Installed App (CacheOnly/CacheFirst) vs Website (NetworkFirst)
// ---------------------------------------------------------------------------

async function isInstalledAppRequest(event: SWFetchEvent): Promise<boolean> {
  const req = event.request;
  if (req.mode === 'navigate') {
    return isAppUrl(req.url);
  }

  if (event.clientId) {
    try {
      const client = await sw.clients.get(event.clientId);
      if (client?.url && isAppUrl(client.url)) {
        return true;
      }
      if (client?.url && !isAppUrl(client.url)) {
        return false;
      }
    } catch {
      // Fall through to referrer check
    }
  }

  if (req.referrer && isAppUrl(req.referrer)) {
    return true;
  }

  return false;
}

async function handleInstalledAppFetch(request: Request): Promise<Response> {
  const scope = getScopeUrl();
  const cache = await caches.open(PINNED_CACHE_NAME);

  if (request.mode === 'navigate') {
    const cachedIndex = await getPinnedIndexResponse(cache);
    if (cachedIndex) {
      return cachedIndex;
    }
    // Only if pinned-app-cache is completely missing (e.g. cleared manually)
    const networkRes = await fetch(request, {credentials: 'same-origin'});
    if (networkRes.ok) {
      await cache.put(getCanonicalIndexUrl(scope), networkRes.clone());
      await cache.put(scope, networkRes.clone());
    }
    return networkRes;
  }

  // Strictly serve from pinned-app-cache first (never hit network for cached files)
  const cachedExact =
    (await cache.match(request)) ??
    (await cache.match(request, {ignoreSearch: true}));
  if (cachedExact) {
    return cachedExact;
  }

  // Missing sub-resource (e.g. first-time uncached file): fetch once and pin it
  const networkRes = await fetch(request, {credentials: 'same-origin'});
  if (networkRes.ok) {
    await cache.put(request, networkRes.clone());
  }
  return networkRes;
}

async function handleWebsiteFetch(request: Request): Promise<Response> {
  const scope = getScopeUrl();
  const cache = await caches.open(WEBSITE_CACHE_NAME);

  try {
    const networkRes = await fetch(request, {
      cache: request.mode === 'navigate' ? 'no-cache' : 'default',
      credentials: 'same-origin',
    });
    if (networkRes.ok) {
      await cache.put(request, networkRes.clone());
      if (request.mode === 'navigate') {
        await cache.put(getCanonicalIndexUrl(scope), networkRes.clone());
        await cache.put(scope, networkRes.clone());
      }
    }
    return networkRes;
  } catch {
    if (request.mode === 'navigate') {
      return (
        (await cache.match(request, {ignoreSearch: true})) ??
        (await cache.match(getCanonicalIndexUrl(scope), {ignoreSearch: true})) ??
        (await cache.match(scope, {ignoreSearch: true})) ??
        new Response('Offline — please reconnect to load the website.', {
          status: 503,
          headers: {'Content-Type': 'text/plain; charset=utf-8'},
        })
      );
    }

    const fallback =
      (await cache.match(request)) ??
      (await cache.match(request, {ignoreSearch: true}));
    if (fallback) return fallback;

    return new Response('Offline', {
      status: 503,
      headers: {'Content-Type': 'text/plain; charset=utf-8'},
    });
  }
}

sw.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let reqUrl: URL;
  try {
    reqUrl = new URL(req.url);
  } catch {
    return;
  }

  // Respect zero-network / strict 'self' CSP: ignore cross-origin, blob:, data:
  if (reqUrl.origin !== sw.location.origin) return;

  // Never intercept service worker script itself so manual update checks always see latest sw.js
  if (reqUrl.pathname.endsWith('/sw.js')) return;

  // Never intercept explicit user-initiated update downloads so staging fetches real fresh files from 'self'
  if (req.headers.get(UPDATE_FETCH_HEADER) === '1') return;

  event.respondWith(
    (async () => {
      const appMode = await isInstalledAppRequest(event);
      return appMode
        ? handleInstalledAppFetch(req)
        : handleWebsiteFetch(req);
    })(),
  );
});

// ---------------------------------------------------------------------------
// Manual Update Message Channel
// ---------------------------------------------------------------------------

sw.addEventListener('message', (event) => {
  const data = event.data;
  if (!data?.type) return;
  const reply = (payload: unknown) => {
    event.ports?.[0]?.postMessage(payload);
  };

  if (data.type === 'SKIP_WAITING' || data.type === 'ACTIVATE_WAITING_SW') {
    event.waitUntil(
      sw.skipWaiting().then(() => {
        reply({ok: true});
      }),
    );
    return;
  }

  if (data.type === 'GET_PRECACHE_URLS') {
    reply({urls: getPrecacheUrls()});
    return;
  }

  if (data.type === 'SNAPSHOT_PINNED_IF_MISSING') {
    event.waitUntil(
      snapshotPinnedCacheIfMissing()
        .then((created) => reply({ok: true, created}))
        .catch((err) =>
          reply({
            ok: false,
            message: err instanceof Error ? err.message : 'Snapshot failed',
          }),
        ),
    );
    return;
  }

  if (data.type === 'CHECK_PINNED_UPDATE') {
    event.waitUntil(
      checkForPinnedUpdate()
        .then((result) => reply(result))
        .catch(() => reply({status: 'offline'})),
    );
    return;
  }

  if (data.type === 'APPLY_PINNED_UPDATE') {
    const requestedUrls = Array.isArray(data.urls) ? data.urls : [];
    const combinedUrls = Array.from(
      new Set([...getPrecacheUrls(), ...requestedUrls]),
    );
    event.waitUntil(
      applyPinnedUpdate(combinedUrls)
        .then((result) => reply(result))
        .catch(() =>
          reply({
            status: 'error',
            message: 'Update failed. Your current installed version was kept.',
          }),
        ),
    );
  }
});
