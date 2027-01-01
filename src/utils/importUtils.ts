import {Marked, type Token} from 'marked';
import {escapeHtml} from './exportUtils';

export type ImportSingleFormat =
  | 'docx'
  | 'xlsx'
  | 'xls'
  | 'csv'
  | 'pdf'
  | 'md'
  | 'txt'
  | 'html';

export const MAX_IMPORT_TABLE_ROWS = 2000;

export function detectImportFormat(filename: string): ImportSingleFormat | null {
  const base = filename.split('/').pop() ?? filename;
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const ext = base.slice(dotIdx + 1).toLowerCase();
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

export function stripFileExtension(filename: string): string {
  const base = (filename.split('/').pop() ?? filename).trim();
  const dotIdx = base.lastIndexOf('.');
  const stripped = (dotIdx > 0 ? base.slice(0, dotIdx) : base).trim();
  return stripped || 'Imported Note';
}

export function shouldSkipZipEntry(entryPath: string, isDir: boolean): boolean {
  if (isDir) return true;
  const normalized = entryPath.replace(/\\/g, '/');
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) return true;
  if (segments.some((seg) => seg === '__MACOSX')) return true;

  const base = segments[segments.length - 1];
  if (base.startsWith('.')) return true;
  const lower = base.toLowerCase();
  if (lower === 'thumbs.db' || lower === 'desktop.ini') return true;

  return detectImportFormat(base) === null;
}

/** Old Windows programs and Excel do not always save text as UTF-8. */
export function decodeTextBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes);
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes);
  }
  try {
    return new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Excel writes semicolons where the comma is the decimal sign. */
function detectCsvDelimiter(csvText: string): string {
  const firstLine = csvText.replace(/"[^"]*"/g, '').trimStart().split(/[\r\n]/, 1)[0];
  const commas = firstLine.match(/,(?!\d)|(?<!\d),/g)?.length ?? 0;
  const semicolons = firstLine.split(';').length - 1;
  const tabs = firstLine.split('\t').length - 1;
  if (semicolons > commas && semicolons >= tabs) return ';';
  return tabs > 0 && tabs >= commas ? '\t' : ',';
}

export function parseCsvRows(csvText: string): string[][] {
  const clean = (csvText || '').replace(/^\uFEFF/, '');
  if (!clean.trim()) return [];

  const delimiter = detectCsvDelimiter(clean);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  while (
    rows.length > 0 &&
    rows[rows.length - 1].every((cell) => cell === '')
  ) {
    rows.pop();
  }

  return rows;
}

export function rowsToEditableTableHtml(
  rawRows: unknown[][],
  options?: {maxRows?: number},
): {
  html: string;
  truncated: boolean;
  totalRows: number;
  keptRows: number;
} {
  const maxRows = options?.maxRows ?? MAX_IMPORT_TABLE_ROWS;

  // Trim completely empty trailing rows
  const trimmedRows = [...rawRows];
  while (
    trimmedRows.length > 0 &&
    trimmedRows[trimmedRows.length - 1].every(
      (cell) => String(cell ?? '').trim() === '',
    )
  ) {
    trimmedRows.pop();
  }

  const totalRows = trimmedRows.length;
  if (totalRows === 0) {
    return {
      html: '<p><em>Empty sheet</em></p>',
      truncated: false,
      totalRows: 0,
      keptRows: 0,
    };
  }

  const truncated = totalRows > maxRows;
  const kept = truncated ? trimmedRows.slice(0, maxRows) : trimmedRows;
  const colCount = Math.max(1, ...kept.map((r) => r.length));

  const renderedRows = kept.map((r, rowIdx) => {
    const tag = rowIdx === 0 ? 'th' : 'td';
    const cells = Array.from({length: colCount}, (_, colIdx) => {
      const val = String(r[colIdx] ?? '');
      const escaped = escapeHtml(val).replace(/\r?\n/g, '<br />');
      return `<${tag}><p>${escaped}</p></${tag}>`;
    }).join('');
    return `<tr>${cells}</tr>`;
  });

  let html = `<table><tbody>${renderedRows.join('')}</tbody></table>`;
  if (truncated) {
    html += `<p><em>Showing first ${maxRows.toLocaleString()} of ${totalRows.toLocaleString()} rows to keep local performance fast.</em></p>`;
  }

  return {
    html,
    truncated,
    totalRows,
    keptRows: kept.length,
  };
}

export function plainTextToHtml(text: string): string {
  const clean = (text || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (!clean.trim()) return '<p></p>';

  const paragraphs = clean
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br />')}</p>`);

  return paragraphs.length > 0 ? paragraphs.join('') : '<p></p>';
}

export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  hasEOL?: boolean;
}

export function groupPdfTextItemsToHtml(pages: PdfTextItem[][]): {
  html: string;
  hasText: boolean;
} {
  const allParagraphs: string[] = [];

  for (const rawItems of pages) {
    const items = rawItems.filter((item) => item.str.length > 0);
    if (items.length === 0) continue;

    // Sort top-to-bottom (PDF Y grows upwards), then left-to-right
    const sorted = [...items].sort((a, b) => {
      const yDiff = b.y - a.y;
      if (Math.abs(yDiff) > 2) return yDiff;
      return a.x - b.x;
    });

    interface LineBucket {
      y: number;
      height: number;
      items: PdfTextItem[];
    }

    const lines: LineBucket[] = [];
    for (const item of sorted) {
      const itemH = item.height && item.height > 0 ? item.height : 10;
      const yTolerance = Math.max(3, itemH * 0.45);
      const lastLine = lines[lines.length - 1];
      if (lastLine && Math.abs(lastLine.y - item.y) <= yTolerance) {
        lastLine.items.push(item);
        lastLine.height = Math.max(lastLine.height, itemH);
      } else {
        lines.push({y: item.y, height: itemH, items: [item]});
      }
    }

    // Reconstruct each line's text sorted by X
    const lineRecords: Array<{y: number; height: number; text: string}> = [];
    for (const line of lines) {
      line.items.sort((a, b) => a.x - b.x);
      let lineText = '';
      let prevEndX: number | null = null;

      for (const item of line.items) {
        const piece = item.str;
        if (!piece) continue;
        if (
          prevEndX !== null &&
          !lineText.endsWith(' ') &&
          !piece.startsWith(' ')
        ) {
          const gap = item.x - prevEndX;
          const spaceThreshold = Math.max(1.2, line.height * 0.14);
          if (item.width !== undefined ? gap > spaceThreshold : gap > 1.2) {
            lineText += ' ';
          }
        }
        lineText += piece;
        if (item.width !== undefined && item.width >= 0) {
          prevEndX = item.x + item.width;
        } else {
          prevEndX = item.x + piece.length * (line.height * 0.45);
        }
      }

      const trimmed = lineText.replace(/\s+/g, ' ').trim();
      if (trimmed) {
        lineRecords.push({y: line.y, height: line.height, text: trimmed});
      }
    }

    if (lineRecords.length === 0) continue;

    let currentLines: string[] = [lineRecords[0].text];
    for (let i = 1; i < lineRecords.length; i++) {
      const prev = lineRecords[i - 1];
      const cur = lineRecords[i];
      const verticalGap = prev.y - cur.y;
      const baseHeight = Math.max(prev.height, cur.height, 10);
      const paragraphBreakThreshold = baseHeight * 1.55;

      if (verticalGap > paragraphBreakThreshold) {
        allParagraphs.push(currentLines.join(' '));
        currentLines = [cur.text];
      } else {
        currentLines.push(cur.text);
      }
    }
    if (currentLines.length > 0) {
      allParagraphs.push(currentLines.join(' '));
    }
  }

  const nonEmpty = allParagraphs.map((p) => p.trim()).filter(Boolean);
  if (nonEmpty.length === 0) {
    return {html: '<p></p>', hasText: false};
  }

  const html = nonEmpty.map((p) => `<p>${escapeHtml(p)}</p>`).join('');
  return {html, hasText: true};
}

const markdownParser = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    // The list renderer below writes TipTap's own checkbox markup
    checkbox: () => '',
    list({ordered, start, items}) {
      let html = '';
      for (let i = 0; i < items.length; ) {
        // TipTap cannot mix checkboxes and bullets in one list, so each run is its own list
        const {task} = items[i];
        const firstIndex = i;
        let body = '';
        for (; i < items.length && items[i].task === task; i++) {
          const blocks = items[i].tokens.map((token) =>
            token.type === 'text' ? {...token, type: 'paragraph'} : token,
          );
          const content = this.parser.parse(blocks as Token[]).trim();
          const checked = Boolean(items[i].checked);
          body += task
            ? `<li data-type="taskItem" data-checked="${checked}"><label><input type="checkbox"${checked ? ' checked="checked"' : ''}><span></span></label><div>${content}</div></li>`
            : `<li>${content}</li>`;
        }
        if (task) {
          html += `<ul data-type="taskList">${body}</ul>`;
        } else if (ordered) {
          const first = Number(start || 1) + firstIndex;
          html += `<ol${first === 1 ? '' : ` start="${first}"`}>${body}</ol>`;
        } else {
          html += `<ul>${body}</ul>`;
        }
      }
      return html;
    },
  },
});

export function markdownToHtmlRaw(mdText: string): string {
  const clean = (mdText || '').replace(/^\uFEFF/, '');
  if (!clean.trim()) return '<p></p>';
  return markdownParser.parse(clean, {async: false});
}

const FORBIDDEN_ELEMENTS = new Set([
  'script',
  'style',
  'noscript',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'link',
  'meta',
  'base',
  'form',
  'textarea',
  'select',
  'button',
  'title',
  'head',
  'svg',
  'canvas',
  'video',
  'audio',
]);

const SAFE_MATH_ATTRIBUTES = new Set([
  'data-math-equation',
  'data-latex',
  'data-display',
  'data-fallback',
]);

const ALLOWED_SAFE_IMAGE_DATA_URI =
  /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=\s]+$/i;

export function isSafeHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#')) return true;
  const lower = trimmed.toLowerCase();
  return (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('mailto:')
  );
}

export function isSafeImgSrc(src: string): boolean {
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('local-img://')) return true;
  return ALLOWED_SAFE_IMAGE_DATA_URI.test(trimmed);
}

export function sanitizeHtmlDocument(
  doc: Document,
  options?: {extractTitle?: boolean},
): {html: string; extractedTitle?: string} {
  let extractedTitle: string | undefined;
  if (options?.extractTitle) {
    const rawTitle = doc.querySelector('title')?.textContent?.trim();
    if (
      rawTitle &&
      rawTitle.toLowerCase() !== 'local note export' &&
      rawTitle.toLowerCase() !== 'document'
    ) {
      extractedTitle = rawTitle;
    } else {
      const h1Text = doc.body?.querySelector('h1')?.textContent?.trim();
      if (h1Text) extractedTitle = h1Text;
    }
  }

  const body = doc.body;
  if (!body) return {html: '<p></p>', extractedTitle};

  const cleanSubtree = (root: Element) => {
    const children = Array.from(root.childNodes);
    for (const node of children) {
      if (node.nodeType === 8) {
        // Remove HTML comments
        node.remove();
        continue;
      }
      if (node.nodeType !== 1) continue;

      const el = node as Element;
      const tag = el.tagName.toLowerCase();

      if (FORBIDDEN_ELEMENTS.has(tag)) {
        el.remove();
        continue;
      }

      if (tag === 'input') {
        const typeAttr = (el.getAttribute('type') ?? '').toLowerCase();
        const insideTask = Boolean(el.closest('li[data-type="taskItem"]'));
        if (typeAttr !== 'checkbox' || !insideTask) {
          el.remove();
          continue;
        }
      }

      if (tag === 'img') {
        const src = el.getAttribute('src') ?? '';
        if (!isSafeImgSrc(src)) {
          const alt = el.getAttribute('alt')?.trim();
          if (alt) {
            const replacement = doc.createTextNode(`[Image: ${alt}]`);
            el.replaceWith(replacement);
          } else {
            el.remove();
          }
          continue;
        }
      }

      // Clean attributes strictly
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on')) {
          el.removeAttribute(attr.name);
          continue;
        }
        if (tag === 'a' && name === 'href') {
          if (!isSafeHref(attr.value)) {
            el.removeAttribute(attr.name);
          }
          continue;
        }
        if (tag === 'img' && (name === 'src' || name === 'alt' || name === 'title' || name === 'data-image-id')) {
          continue;
        }
        if (tag === 'ul' && name === 'data-type' && attr.value === 'taskList') {
          continue;
        }
        if (tag === 'ol' && name === 'start') {
          continue;
        }
        // The app's own blocks, so that an exported note imports unchanged
        if (
          (tag === 'span' && SAFE_MATH_ATTRIBUTES.has(name)) ||
          (tag === 'details' && name === 'open') ||
          (tag === 'div' && name === 'data-details-content') ||
          (tag === 'mark' && name === 'data-color')
        ) {
          continue;
        }
        if (
          tag === 'li' &&
          ((name === 'data-type' && attr.value === 'taskItem') ||
            (name === 'data-checked' &&
              (attr.value === 'true' || attr.value === 'false')))
        ) {
          continue;
        }
        if (tag === 'input' && (name === 'type' || name === 'checked')) {
          continue;
        }
        if ((tag === 'td' || tag === 'th') && (name === 'colspan' || name === 'rowspan')) {
          continue;
        }
        el.removeAttribute(attr.name);
      }

      cleanSubtree(el);
    }
  };

  cleanSubtree(body);
  const sanitized = body.innerHTML.trim();
  return {
    html: sanitized || '<p></p>',
    extractedTitle,
  };
}

export function sanitizeImportedHtml(
  rawHtml: string,
  options?: {extractTitle?: boolean},
): {html: string; extractedTitle?: string} {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml || '', 'text/html');
  return sanitizeHtmlDocument(doc, options);
}
