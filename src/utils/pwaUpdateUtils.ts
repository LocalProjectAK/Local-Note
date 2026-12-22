export const PINNED_CACHE_NAME = 'pinned-app-cache';
export const WEBSITE_CACHE_NAME = 'website-live-cache';
export const APP_QUERY_PARAM = 'app';
export const APP_QUERY_VALUE = '1';

export type UpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'offline'
  | 'up-to-date'
  | 'update-available'
  | 'updating'
  | 'error';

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
