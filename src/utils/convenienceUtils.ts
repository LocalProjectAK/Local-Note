export type EditorFontSize = 14 | 16 | 18;

export const EDITOR_FONT_SIZE_KEY = 'localnote.editorFontSize';

export const EDITOR_FONT_SIZE_PRESETS: ReadonlyArray<{
  value: EditorFontSize;
  label: string;
  title: string;
}> = [
  { value: 14, label: 'A−', title: 'Small reading size (14px)' },
  { value: 16, label: 'A', title: 'Default reading size (16px)' },
  { value: 18, label: 'A+', title: 'Large reading size (18px)' },
];

export interface OutlineHeading {
  id: string;
  pos: number;
  level: 1 | 2 | 3;
  text: string;
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb < 100 ? mb.toFixed(1) : Math.round(mb)} MB`;
  const gb = mb / 1024;
  return `${gb < 10 ? gb.toFixed(2) : gb.toFixed(1)} GB`;
}

export function computeStorageUsagePercent(usage: number, quota?: number): number {
  if (!Number.isFinite(usage) || usage <= 0) return 0;
  if (!quota || !Number.isFinite(quota) || quota <= 0) return 0;
  const pct = (usage / quota) * 100;
  if (pct > 0 && pct < 1) return 1;
  return Math.min(100, Math.round(pct * 10) / 10);
}

export function formatSavedAgo(savedAt: number | null, now: number = Date.now()): string {
  if (!savedAt || !Number.isFinite(savedAt)) return 'just now';
  const diffSec = Math.max(0, Math.floor((now - savedAt) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function normalizeEditorFontSize(value: unknown): EditorFontSize {
  const num = Number(value);
  if (num === 14 || num === 16 || num === 18) return num;
  return 16;
}

export function loadEditorFontSize(): EditorFontSize {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 16;
    return normalizeEditorFontSize(window.localStorage.getItem(EDITOR_FONT_SIZE_KEY));
  } catch {
    return 16;
  }
}

export function saveEditorFontSize(size: EditorFontSize): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(EDITOR_FONT_SIZE_KEY, String(size));
  } catch {
    // Ignore storage quota/privacy mode failures for UI preference.
  }
}

export function countPlainTextStats(text: string): { words: number; chars: number } {
  const normalized = text.replace(/\r\n/g, '\n');
  const trimmed = normalized.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const chars = normalized.replace(/\n+/g, ' ').trim().length;
  return { words, chars };
}

export function buildDuplicateTitle(originalTitle: string): string {
  const trimmed = originalTitle.trim();
  if (!trimmed) return 'Untitled Note (Copy)';
  return `${trimmed} (Copy)`;
}

/**
 * Rewrites embedded image IDs inside note HTML when duplicating a note so each
 * copy owns independent IndexedDB image records.
 * Only touches `data-image-id="..."` and `local-img://<id>` references,
 * leaving chart specs and all other attributes intact.
 */
export function rewriteImageIdsInHtml(
  html: string,
  idMap: ReadonlyMap<string, string>,
): string {
  if (!html || idMap.size === 0) return html;
  let updated = html;
  for (const [oldId, newId] of idMap.entries()) {
    if (!oldId || oldId === newId) continue;
    const escaped = oldId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const dataAttrRegex = new RegExp(`(data-image-id=["'])${escaped}(["'])`, 'g');
    const schemeRegex = new RegExp(`(local-img://)${escaped}(?=["'\\s>/?#]|$)`, 'g');
    updated = updated.replace(dataAttrRegex, `$1${newId}$2`);
    updated = updated.replace(schemeRegex, `$1${newId}`);
  }
  return updated;
}
