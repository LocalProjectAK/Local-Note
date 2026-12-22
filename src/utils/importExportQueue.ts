import type {ImportSingleFormat} from './importUtils';

export type ImportQueueFormat = ImportSingleFormat | 'zip';

export const SUPPORTED_IMPORT_CHIPS = [
  '.docx',
  '.xlsx',
  '.xls',
  '.csv',
  '.pdf',
  '.md',
  '.html',
  '.txt',
  '.zip',
] as const;

export const SUPPORTED_IMPORT_ACCEPT =
  '.docx,.xlsx,.xls,.csv,.pdf,.md,.markdown,.txt,.html,.htm,.zip';

function escapeHeadingText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function detectQueueFormat(filename: string): ImportQueueFormat | null {
  const base = (filename.split('/').pop() ?? filename).trim();
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const ext = base.slice(dotIdx + 1).toLowerCase();
  if (ext === 'zip') return 'zip';
  if (ext === 'docx') return 'docx';
  if (ext === 'xlsx') return 'xlsx';
  if (ext === 'xls') return 'xls';
  if (ext === 'csv') return 'csv';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'md' || ext === 'markdown') return 'md';
  if (ext === 'txt') return 'txt';
  if (ext === 'html' || ext === 'htm') return 'html';
  return null;
}

export function formatQueueBadge(format: ImportQueueFormat): string {
  return format.toUpperCase();
}

export function getImportButtonLabel(count: number): string {
  if (count <= 0) return 'Import Files';
  return `Import ${count} ${count === 1 ? 'File' : 'Files'}`;
}

export function getZipNotebookName(filename: string): string {
  const base = (filename.split('/').pop() ?? filename).trim();
  const dotIdx = base.lastIndexOf('.');
  const stripped = (dotIdx > 0 ? base.slice(0, dotIdx) : base).trim();
  return stripped || 'Imported Archive';
}

export function buildInsertFragmentHtml(
  drafts: Array<{title: string; contentHtml: string}>,
): string {
  if (drafts.length === 0) return '';
  if (drafts.length === 1) {
    return drafts[0].contentHtml || '<p></p>';
  }
  return drafts
    .map((draft, idx) => {
      const prefix = idx > 0 ? '<hr />' : '';
      const heading = draft.title.trim()
        ? `<h2>${escapeHeadingText(draft.title.trim())}</h2>`
        : '';
      return `${prefix}${heading}${draft.contentHtml || '<p></p>'}`;
    })
    .join('');
}

export function mergeQueuedFiles<
  T extends {name: string; size: number; lastModified: number},
>(
  existing: T[],
  incoming: T[],
): {accepted: T[]; rejectedNames: string[]} {
  const seen = new Set(
    existing.map((f) => `${f.name}|${f.size}|${f.lastModified}`),
  );
  const accepted: T[] = [];
  const rejectedNames: string[] = [];

  for (const file of incoming) {
    if (!detectQueueFormat(file.name)) {
      rejectedNames.push(file.name);
      continue;
    }
    const key = `${file.name}|${file.size}|${file.lastModified}`;
    if (seen.has(key)) continue;
    seen.add(key);
    accepted.push(file);
  }

  return {accepted, rejectedNames};
}
