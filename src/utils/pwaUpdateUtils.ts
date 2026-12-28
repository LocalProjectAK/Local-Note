export const PINNED_CACHE_NAME = 'pinned-app-cache';
export const PINNED_STAGING_CACHE_NAME = 'pinned-app-cache-staging';
export const WEBSITE_CACHE_NAME = 'website-live-cache';
export const APP_ASSETS_MANIFEST_FILE = 'app-assets.json';
export const UPDATE_FETCH_HEADER = 'X-LocalNote-Update-Fetch';
export const APP_QUERY_PARAM = 'app';
export const APP_QUERY_VALUE = '1';

export interface AppAssetsManifest {
  buildId: string;
  assets: string[];
}

export type UpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'offline'
  | 'up-to-date'
  | 'update-available'
  | 'downloading'
  | 'download-error'
  | 'ready-to-reload'
  | 'applying'
  | 'error';

export interface UpdateDownloadProgress {
  completedFiles: number;
  totalFiles: number;
  currentFile: string;
  receivedBytes: number;
  totalBytes: number | null;
  percent: number;
  mode: 'bytes' | 'files';
}

export function formatTransferBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb < 100 ? mb.toFixed(1) : Math.round(mb)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function getAssetDisplayName(url: string, scopeUrl?: string): string {
  try {
    const parsed = new URL(url, scopeUrl || 'https://local.invalid');
    if (parsed.pathname.endsWith('/')) return 'index.html';
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1];
    if (!last) return 'index.html';
    return decodeURIComponent(last);
  } catch {
    return 'app file';
  }
}

export function computeDownloadPercent(params: {
  completedFiles: number;
  totalFiles: number;
  receivedBytes: number;
  totalBytes: number | null;
}): {percent: number; mode: 'bytes' | 'files'} {
  const {completedFiles, totalFiles, receivedBytes, totalBytes} = params;
  if (totalBytes !== null && Number.isFinite(totalBytes) && totalBytes > 0) {
    const pct = Math.round((Math.max(0, receivedBytes) / totalBytes) * 100);
    return {
      percent: Math.max(0, Math.min(100, pct)),
      mode: 'bytes',
    };
  }
  if (totalFiles > 0) {
    const pct = Math.round((Math.max(0, completedFiles) / totalFiles) * 100);
    return {
      percent: Math.max(0, Math.min(100, pct)),
      mode: 'files',
    };
  }
  return {percent: 0, mode: 'files'};
}

export function buildAppReloadUrl(
  currentHref: string,
  ensureAppParam: boolean,
): string {
  try {
    const parsed = new URL(currentHref);
    if (ensureAppParam && parsed.searchParams.get(APP_QUERY_PARAM) !== APP_QUERY_VALUE) {
      parsed.searchParams.set(APP_QUERY_PARAM, APP_QUERY_VALUE);
    }
    return parsed.href;
  } catch {
    return currentHref;
  }
}

export function isAppUrl(urlLike: string): boolean {
  try {
    const parsed = new URL(urlLike, 'https://local.invalid');
    return parsed.searchParams.get(APP_QUERY_PARAM) === APP_QUERY_VALUE;
  } catch {
    return false;
  }
}

export function isInstalledAppWindow(loc?: Pick<Location, 'href' | 'search'>): boolean {
  if (typeof window === 'undefined' && !loc) return false;
  const target = loc ?? window.location;
  if (isAppUrl(target.href)) return true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as {standalone?: boolean}).standalone === true;
    if (standalone) return true;
  }
  return false;
}

/**
 * Normalizes HTML text for deterministic comparison across line endings and
 * trailing whitespace without ignoring asset hash or markup changes.
 */
export function normalizeHtmlForCompare(html: string): string {
  return html.replace(/\r\n/g, '\n').replace(/\s+/g, ' ').trim();
}

/**
 * Extracts strictly same-origin asset URLs referenced in an HTML document
 * (scripts, stylesheets, modulepreload links, icons, and web manifest).
 */
export function extractAppShellAssetUrls(html: string, baseUrl: string): string[] {
  let origin: string;
  try {
    origin = new URL(baseUrl).origin;
  } catch {
    return [];
  }

  const found = new Set<string>();
  const attrRegex =
    /<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))/gi;

  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(html)) !== null) {
    const raw = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (!raw) continue;
    const lower = raw.toLowerCase();
    if (
      lower.startsWith('data:') ||
      lower.startsWith('blob:') ||
      lower.startsWith('javascript:') ||
      lower.startsWith('mailto:') ||
      lower.startsWith('#')
    ) {
      continue;
    }

    try {
      const resolved = new URL(raw, baseUrl);
      if (resolved.origin !== origin) continue;
      resolved.hash = '';
      found.add(resolved.href);
    } catch {
      // Ignore malformed attribute URLs
    }
  }

  return Array.from(found).sort();
}

export function normalizeSameOriginUrls(
  rawUrls: readonly string[],
  baseUrl: string,
): string[] {
  let origin: string;
  try {
    origin = new URL(baseUrl).origin;
  } catch {
    return [];
  }

  const unique = new Set<string>();
  for (const raw of rawUrls) {
    if (!raw) continue;
    try {
      const resolved = new URL(raw, baseUrl);
      if (resolved.origin !== origin) continue;
      resolved.hash = '';
      unique.add(resolved.href);
    } catch {
      // Skip invalid URLs
    }
  }
  return Array.from(unique).sort();
}

export function areSnapshotsIdentical(
  pinnedHtml: string,
  serverHtml: string,
  pinnedAssets: readonly string[],
  serverAssets: readonly string[],
): boolean {
  if (normalizeHtmlForCompare(pinnedHtml) !== normalizeHtmlForCompare(serverHtml)) {
    return false;
  }
  const a = Array.from(new Set(pinnedAssets)).sort();
  const b = Array.from(new Set(serverAssets)).sort();
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function getCanonicalIndexUrl(scopeUrl: string): string {
  const normalizedScope = scopeUrl.endsWith('/') ? scopeUrl : `${scopeUrl}/`;
  return new URL('index.html', normalizedScope).href;
}

export function getCanonicalAppAssetsUrl(scopeUrl: string): string {
  const normalizedScope = scopeUrl.endsWith('/') ? scopeUrl : `${scopeUrl}/`;
  return new URL(APP_ASSETS_MANIFEST_FILE, normalizedScope).href;
}

/**
 * Validates and normalizes an app-assets.json payload.
 * Returns null if the JSON is malformed or missing a deterministic buildId.
 */
export function parseAppAssetsManifest(raw: unknown): AppAssetsManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as {buildId?: unknown; assets?: unknown};
  if (typeof candidate.buildId !== 'string' || !candidate.buildId.trim()) {
    return null;
  }
  if (!Array.isArray(candidate.assets)) {
    return null;
  }
  const seen = new Set<string>();
  const assets: string[] = [];
  for (const item of candidate.assets) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (
      lower.startsWith('http://') ||
      lower.startsWith('https://') ||
      lower.startsWith('data:') ||
      lower.startsWith('blob:') ||
      lower.startsWith('javascript:') ||
      lower.endsWith(`/${APP_ASSETS_MANIFEST_FILE}`) ||
      lower === APP_ASSETS_MANIFEST_FILE ||
      lower.endsWith('/sw.js') ||
      lower === 'sw.js'
    ) {
      continue;
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      assets.push(trimmed);
    }
  }
  assets.sort();
  return {
    buildId: candidate.buildId.trim(),
    assets,
  };
}

/**
 * Compares the cached app-assets.json buildId against the server manifest.
 * If the pinned build predates app-assets.json (null), treat the server build
 * as newer so upgrading works seamlessly on the first pass.
 */
export function compareAppAssetsManifests(
  pinned: AppAssetsManifest | null,
  server: AppAssetsManifest,
): 'up-to-date' | 'update-available' {
  if (!pinned || !pinned.buildId) return 'update-available';
  return pinned.buildId === server.buildId ? 'up-to-date' : 'update-available';
}

/**
 * Resolves all manifest asset paths (plus index.html and app-assets.json)
 * to deduplicated, canonical same-origin URLs relative to the app scope.
 */
export function resolveManifestAssetUrls(
  manifest: AppAssetsManifest,
  scopeUrl: string,
): string[] {
  const normalizedScope = scopeUrl.endsWith('/') ? scopeUrl : `${scopeUrl}/`;
  const indexUrl = getCanonicalIndexUrl(normalizedScope);
  const manifestUrl = getCanonicalAppAssetsUrl(normalizedScope);
  const all = normalizeSameOriginUrls(
    [indexUrl, manifestUrl, ...manifest.assets],
    normalizedScope,
  );
  return all.filter((url) => {
    try {
      return !new URL(url).pathname.endsWith('/sw.js');
    } catch {
      return false;
    }
  });
}
