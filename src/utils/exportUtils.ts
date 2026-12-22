export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCodePoint(n) : _;
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : _;
    });
}

export function htmlToPlainText(html: string): string {
  if (!html) return '';
  let text = html
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|h1|h2|h3|h4|h5|h6|li|tr|blockquote|pre)\s*>/gi, '\n')
    .replace(/<\/\s*(td|th)\s*>/gi, ' \t ')
    .replace(/<[^>]+>/g, '');
  text = decodeHtmlEntities(text);
  return text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function countWordsAndChars(plainText: string): {
  words: number;
  chars: number;
} {
  const trimmed = plainText.trim();
  if (!trimmed) return {words: 0, chars: 0};
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  return {
    words,
    chars: plainText.length,
  };
}

function convertInlineTags(html: string): string {
  let out = html;
  // Normalize TipTap <p> wrappers inside cells or list items
  out = out.replace(/<\/?p[^>]*>/gi, '');
  out = out.replace(/<br\s*\/?>/gi, '  \n');
  out = out.replace(/<img\b[^>]*>/gi, (tag) => {
    const altMatch = tag.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const alt = decodeHtmlEntities((altMatch?.[1] ?? altMatch?.[2] ?? '').trim());
    return alt ? `[Image: ${alt}]` : '[Image]';
  });
  // Preserve sub and sup explicitly so chemical formulas like H<sub>2</sub>O and SO<sub>4</sub><sup>2-</sup> survive Markdown export
  out = out.replace(/<sub[^>]*>([\s\S]*?)<\/sub>/gi, (_, inner) => `<sub>${convertInlineTags(inner)}</sub>`);
  out = out.replace(/<sup[^>]*>([\s\S]*?)<\/sup>/gi, (_, inner) => `<sup>${convertInlineTags(inner)}</sup>`);
  out = out.replace(/<u[^>]*>([\s\S]*?)<\/u>/gi, (_, inner) => `<u>${convertInlineTags(inner)}</u>`);
  out = out.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner) => `**${convertInlineTags(inner)}**`);
  out = out.replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner) => `*${convertInlineTags(inner)}*`);
  out = out.replace(/<(s|del|strike)[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner) => `~~${convertInlineTags(inner)}~~`);
  out = out.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) => `\`${decodeHtmlEntities(inner.replace(/<[^>]+>/g, ''))}\``);
  out = out.replace(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => `[${convertInlineTags(label)}](${href})`);
  // Strip any remaining unknown tags except <sub>, <sup>, <u>
  out = out.replace(/<(?!\/?(?:sub|sup|u)\b)[^>]+>/gi, '');
  return decodeHtmlEntities(out).trim();
}

function convertTableToMarkdown(tableHtml: string): string {
  const rows: string[][] = [];
  const rowMatches = tableHtml.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
  for (const rowHtml of rowMatches) {
    const cells: string[] = [];
    const cellMatches = rowHtml.match(/<(th|td)[^>]*>[\s\S]*?<\/\1>/gi) || [];
    for (const cellHtml of cellMatches) {
      const inner = cellHtml.replace(/^<(th|td)[^>]*>/i, '').replace(/<\/(th|td)>$/i, '');
      const mdCell = convertInlineTags(inner).replace(/\|/g, '\\|').replace(/\n+/g, ' ').trim();
      cells.push(mdCell);
    }
    if (cells.length > 0) rows.push(cells);
  }
  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  const normalizeRow = (r: string[]) =>
    `| ${Array.from({length: colCount}, (_, i) => r[i] ?? '').join(' | ')} |`;
  const header = normalizeRow(rows[0]);
  const sep = `| ${Array.from({length: colCount}, () => '---').join(' | ')} |`;
  const body = rows.slice(1).map(normalizeRow);
  return [header, sep, ...body].join('\n');
}

function convertListToMarkdown(listHtml: string, ordered: boolean, indent = 0): string {
  const lines: string[] = [];
  const pad = '  '.repeat(indent);
  // Match top-level <li> elements in this list
  let idx = 0;
  let pos = 0;
  while (pos < listHtml.length) {
    const start = listHtml.indexOf('<li', pos);
    if (start === -1) break;
    const tagEnd = listHtml.indexOf('>', start);
    if (tagEnd === -1) break;
    const liOpenTag = listHtml.slice(start, tagEnd + 1);

    // Find matching </li> accounting for nested lists
    let depth = 1;
    let scan = tagEnd + 1;
    let closeStart = -1;
    while (scan < listHtml.length && depth > 0) {
      const nextOpen = listHtml.indexOf('<li', scan);
      const nextClose = listHtml.indexOf('</li>', scan);
      if (nextClose === -1) break;
      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth++;
        scan = nextOpen + 3;
      } else {
        depth--;
        if (depth === 0) {
          closeStart = nextClose;
          break;
        }
        scan = nextClose + 5;
      }
    }
    if (closeStart === -1) break;

    const liInner = listHtml.slice(tagEnd + 1, closeStart);
    idx++;

    const isTask = /data-type="taskItem"/i.test(liOpenTag) || /type="checkbox"/i.test(liInner);
    const isChecked =
      /data-checked="true"/i.test(liOpenTag) || /<input[^>]*checked/i.test(liInner);

    // Extract nested ul/ol if present
    const nestedMatch = liInner.match(/<(ul|ol)[^>]*>[\s\S]*<\/\1>/i);
    let ownContent = liInner;
    let nestedMd = '';
    if (nestedMatch && nestedMatch.index !== undefined) {
      ownContent = liInner.slice(0, nestedMatch.index);
      const nestedHtml = nestedMatch[0];
      const isNestedOrdered = /^<ol/i.test(nestedHtml);
      nestedMd = convertListToMarkdown(nestedHtml, isNestedOrdered, indent + 1);
    }

    // Remove checkbox label/input wrapper from taskItem ownContent
    ownContent = ownContent.replace(/<label[^>]*>[\s\S]*?<\/label>/gi, '');
    const text = convertInlineTags(ownContent).replace(/\n+/g, ' ').trim();
    const prefix = isTask
      ? `${pad}- [${isChecked ? 'x' : ' '}] `
      : ordered
        ? `${pad}${idx}. `
        : `${pad}- `;

    lines.push(`${prefix}${text}`);
    if (nestedMd) lines.push(nestedMd);
    pos = closeStart + 5;
  }
  return lines.join('\n');
}

export function htmlToMarkdown(html: string, title?: string): string {
  const blocks: string[] = [];
  if (title && title.trim()) {
    blocks.push(`# ${title.trim()}`);
  }

  let remaining = (html || '').trim();
  // Tokenize top-level blocks cleanly
  const blockPattern =
    /<(h[1-6]|pre|blockquote|table|ul|ol|hr|p|div)(?:\s[^>]*)?>[\s\S]*?<\/\1>|<hr\s*\/?>/gi;

  // Fallback-safe sequential scanner for nested ul/ol/table/blockquote
  let pos = 0;
  while (pos < remaining.length) {
    // Skip whitespace
    while (pos < remaining.length && /\s/.test(remaining[pos])) pos++;
    if (pos >= remaining.length) break;

    if (remaining[pos] !== '<') {
      const nextTag = remaining.indexOf('<', pos);
      const chunk = nextTag === -1 ? remaining.slice(pos) : remaining.slice(pos, nextTag);
      const cleaned = convertInlineTags(chunk);
      if (cleaned) blocks.push(cleaned);
      pos = nextTag === -1 ? remaining.length : nextTag;
      continue;
    }

    const tagMatch = remaining.slice(pos).match(/^<([a-zA-Z0-9]+)(?:\s[^>]*)?\/?>/);
    if (!tagMatch) {
      pos++;
      continue;
    }
    const tag = tagMatch[1].toLowerCase();
    if (tag === 'hr' || tag === 'img' || tagMatch[0].endsWith('/>')) {
      if (tag === 'hr') blocks.push('---');
      else if (tag === 'img') {
        const altMatch = tagMatch[0].match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        const alt = decodeHtmlEntities((altMatch?.[1] ?? altMatch?.[2] ?? '').trim());
        blocks.push(alt ? `[Image: ${alt}]` : '[Image]');
      }
      pos += tagMatch[0].length;
      continue;
    }

    // Find matching closing tag for `tag`
    let depth = 1;
    let scan = pos + tagMatch[0].length;
    let closePos = -1;
    const openRe = new RegExp(`<${tag}(?:\\s|>)`, 'gi');
    const closeRe = new RegExp(`</${tag}>`, 'gi');
    while (scan < remaining.length && depth > 0) {
      openRe.lastIndex = scan;
      closeRe.lastIndex = scan;
      const nextOpen = openRe.exec(remaining);
      const nextClose = closeRe.exec(remaining);
      if (!nextClose) break;
      if (nextOpen && nextOpen.index < nextClose.index) {
        depth++;
        scan = nextOpen.index + nextOpen[0].length;
      } else {
        depth--;
        if (depth === 0) {
          closePos = nextClose.index;
          scan = nextClose.index + nextClose[0].length;
          break;
        }
        scan = nextClose.index + nextClose[0].length;
      }
    }

    const fullBlock =
      closePos === -1 ? remaining.slice(pos) : remaining.slice(pos, scan);
    const innerHtml =
      closePos === -1
        ? remaining.slice(pos + tagMatch[0].length)
        : remaining.slice(pos + tagMatch[0].length, closePos);

    if (/^h([1-6])$/.test(tag)) {
      const level = Number(tag[1]);
      const text = convertInlineTags(innerHtml);
      if (text) blocks.push(`${'#'.repeat(level)} ${text}`);
    } else if (tag === 'pre') {
      const code = decodeHtmlEntities(innerHtml.replace(/<[^>]+>/g, ''));
      blocks.push(`\`\`\`\n${code.replace(/\n$/, '')}\n\`\`\``);
    } else if (tag === 'blockquote') {
      const innerMd = htmlToMarkdown(innerHtml);
      if (innerMd) {
        blocks.push(
          innerMd
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n'),
        );
      }
    } else if (tag === 'table') {
      const mdTable = convertTableToMarkdown(fullBlock);
      if (mdTable) blocks.push(mdTable);
    } else if (tag === 'ul' || tag === 'ol') {
      const mdList = convertListToMarkdown(fullBlock, tag === 'ol');
      if (mdList) blocks.push(mdList);
    } else {
      const inline = convertInlineTags(innerHtml);
      if (inline) blocks.push(inline);
    }

    pos = closePos === -1 ? remaining.length : scan;
  }

  void blockPattern;
  return blocks.join('\n\n').trim() + '\n';
}

export type ExportFormat =
  | 'docx'
  | 'pdf'
  | 'md'
  | 'html'
  | 'txt'
  | 'rtf'
  | 'zip';

export interface ExportOptions {
  includeDivider: boolean;
  includeMeta: boolean;
  pageBreakBetweenNotes: boolean;
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  includeDivider: true,
  includeMeta: true,
  pageBreakBetweenNotes: true,
};

export const PREVIEW_MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export function resolveExportOptions(
  options?: Partial<ExportOptions>,
): ExportOptions {
  return {
    includeDivider:
      options?.includeDivider ?? DEFAULT_EXPORT_OPTIONS.includeDivider,
    includeMeta: options?.includeMeta ?? DEFAULT_EXPORT_OPTIONS.includeMeta,
    pageBreakBetweenNotes:
      options?.pageBreakBetweenNotes ??
      DEFAULT_EXPORT_OPTIONS.pageBreakBetweenNotes,
  };
}

export function formatExportMeta(section: HtmlExportSection): string {
  const dateStr = new Date(section.updatedAt).toLocaleString();
  return section.notebookName
    ? `${section.notebookName} · Updated ${dateStr}`
    : `Updated ${dateStr}`;
}

export function sanitizeHtmlForPreview(html: string): string {
  if (!html) return '';
  return html
    .replace(
      /<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      '',
    )
    .replace(/<\s*(script|iframe|object|embed|link|meta|base)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2');
}

export function buildMarkdownExport(
  sections: HtmlExportSection[],
  options?: Partial<ExportOptions>,
): string {
  const opts = resolveExportOptions(options);
  const rendered = sections.map((sec) => {
    const lines: string[] = [`# ${sec.title || 'Untitled Note'}`];
    if (opts.includeMeta) {
      lines.push(`*${formatExportMeta(sec)}*`);
    }
    if (opts.includeDivider) {
      lines.push('---');
    }
    const body = htmlToMarkdown(sec.contentHtml).trim();
    if (body) {
      lines.push('');
      lines.push(body);
    }
    return lines.join('\n');
  });

  const joiner = opts.pageBreakBetweenNotes ? '\n\n---\n\n' : '\n\n';
  return `${rendered.join(joiner).trim()}\n`;
}

export interface HtmlExportSection {
  title: string;
  notebookName?: string;
  updatedAt: number;
  contentHtml: string;
}

export function buildStandaloneHtml(
  documentTitle: string,
  sections: HtmlExportSection[],
  options?: Partial<ExportOptions>,
): string {
  const opts = resolveExportOptions(options);
  const safeDocTitle = escapeHtml(documentTitle || 'Local Note Export');
  const headerClass = opts.includeDivider
    ? 'note-header with-divider'
    : 'note-header';
  const sectionJoiner = opts.pageBreakBetweenNotes
    ? '\n<hr class="note-divider" />\n'
    : '\n<div class="note-gap"></div>\n';

  const renderedSections = sections
    .map((sec) => {
      const safeTitle = escapeHtml(sec.title || 'Untitled Note');
      const dateStr = escapeHtml(new Date(sec.updatedAt).toLocaleString());
      const meta = sec.notebookName
        ? `${escapeHtml(sec.notebookName)} &middot; Updated ${dateStr}`
        : `Updated ${dateStr}`;
      const metaLine = opts.includeMeta
        ? `\n        <p class="note-meta">${meta}</p>`
        : '';
      return `
    <article class="note-section">
      <header class="${headerClass}">
        <h1>${safeTitle}</h1>${metaLine}
      </header>
      <div class="note-body">
        ${sec.contentHtml || '<p></p>'}
      </div>
    </article>`;
    })
    .join(sectionJoiner);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeDocTitle}</title>
  <style>
    :root { color-scheme: light; }
    body {
      font-family: system-ui, -apple-system, "Segoe UI", "Cambria Math", "Noto Sans", sans-serif;
      line-height: 1.65;
      color: #0f172a;
      background: #ffffff;
      max-width: 820px;
      margin: 2.5rem auto;
      padding: 0 1.5rem;
    }
    .note-header { margin-bottom: 1.15rem; }
    .note-header.with-divider { margin-bottom: 1.5rem; border-bottom: 1px solid #e2e8f0; padding-bottom: 0.75rem; }
    .note-header h1 { margin: 0 0 0.25rem 0; font-size: 1.75rem; line-height: 1.25; }
    .note-meta { margin: 0; font-size: 0.85rem; color: #64748b; }
    .note-gap { height: 2rem; }
    .note-body h1 { font-size: 1.5rem; margin-top: 1.5rem; }
    .note-body h2 { font-size: 1.25rem; margin-top: 1.35rem; }
    .note-body h3 { font-size: 1.08rem; margin-top: 1.15rem; }
    .note-body p { margin: 0.65rem 0; }
    .note-body sub, .note-body sup { font-size: 0.75em; line-height: 0; position: relative; vertical-align: baseline; }
    .note-body sup { top: -0.45em; }
    .note-body sub { bottom: -0.25em; }
    .note-body code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      background: #f1f5f9;
      padding: 0.12rem 0.35rem;
      border-radius: 4px;
      font-size: 0.9em;
    }
    .note-body pre {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 0.85rem 1rem;
      overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.9em;
    }
    .note-body blockquote {
      margin: 1rem 0;
      padding: 0.5rem 1rem;
      border: 1px solid #e2e8f0;
      background: #f8fafc;
      border-radius: 6px;
      color: #334155;
    }
    .note-body table {
      border-collapse: collapse;
      width: 100%;
      margin: 1rem 0;
      font-variant-numeric: tabular-nums;
    }
    .note-body th, .note-body td {
      border: 1px solid #cbd5e1;
      padding: 0.5rem 0.75rem;
      text-align: left;
      vertical-align: top;
    }
    .note-body th { background: #f1f5f9; font-weight: 600; }
    .note-body ul[data-type="taskList"] { list-style: none; padding-left: 0.25rem; }
    .note-body ul[data-type="taskList"] li { display: flex; align-items: flex-start; gap: 0.5rem; margin: 0.3rem 0; }
    .note-body img { max-width: 100%; height: auto; border-radius: 6px; margin: 0.75rem 0; display: block; }
    .note-body span[data-math-equation] { display: inline-block; vertical-align: middle; }
    .note-body span[data-math-equation][data-display="block"] { display: block; width: 100%; text-align: center; margin: 0.85rem 0; }
    .note-divider { border: 0; border-top: 1px solid #cbd5e1; margin: 2.5rem 0; }
    @media print {
      body { margin: 0; max-width: none; }
      .note-divider { page-break-after: always; border: 0; }
    }
  </style>
</head>
<body>
${renderedSections}
</body>
</html>
`;
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 64);
  return cleaned || 'Local_Note_Export';
}

export function downloadBlobFile(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], {type: `${mimeType};charset=utf-8`});
  downloadBlobFile(filename, blob);
}

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '−': '₋',
};

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '−': '⁻',
};

function mapChars(text: string, table: Record<string, string>): string {
  return Array.from(text)
    .map((ch) => table[ch] ?? ch)
    .join('');
}

function convertInlineToPlainText(html: string): string {
  let out = html;
  out = out.replace(/<br\s*\/?>/gi, '\n');
  out = out.replace(/<img\b[^>]*>/gi, (tag) => {
    const altMatch = tag.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const alt = decodeHtmlEntities((altMatch?.[1] ?? altMatch?.[2] ?? '').trim());
    return alt ? `[Image: ${alt}]` : '[Image]';
  });
  out = out.replace(/<sub[^>]*>([\s\S]*?)<\/sub>/gi, (_, inner) =>
    mapChars(convertInlineToPlainText(inner), SUBSCRIPT_MAP),
  );
  out = out.replace(/<sup[^>]*>([\s\S]*?)<\/sup>/gi, (_, inner) =>
    mapChars(convertInlineToPlainText(inner), SUPERSCRIPT_MAP),
  );
  out = out.replace(/<\/?p[^>]*>/gi, '\n');
  out = out.replace(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
    const cleanLabel = convertInlineToPlainText(label).trim();
    if (!href || href === cleanLabel) return cleanLabel;
    return `${cleanLabel} (${href})`;
  });
  out = out.replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(out).replace(/\n{2,}/g, '\n').trim();
}

function convertTableToPlainText(tableHtml: string): string {
  const rows: string[][] = [];
  const rowMatches = tableHtml.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
  for (const rowHtml of rowMatches) {
    const cells: string[] = [];
    const cellMatches = rowHtml.match(/<(th|td)[^>]*>[\s\S]*?<\/\1>/gi) || [];
    for (const cellHtml of cellMatches) {
      const inner = cellHtml
        .replace(/^<(th|td)[^>]*>/i, '')
        .replace(/<\/(th|td)>$/i, '');
      cells.push(convertInlineToPlainText(inner).replace(/\s*\n+\s*/g, ' ').trim());
    }
    if (cells.length > 0) rows.push(cells);
  }
  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  const colWidths = Array.from({length: colCount}, (_, colIdx) =>
    Math.max(3, ...rows.map((r) => (r[colIdx] ?? '').length)),
  );
  const formatRow = (r: string[]) =>
    `| ${Array.from({length: colCount}, (_, i) => (r[i] ?? '').padEnd(colWidths[i], ' ')).join(' | ')} |`;
  const separator = `|-${colWidths.map((w) => '-'.repeat(w)).join('-|-')}-|`;
  if (rows.length === 1) return formatRow(rows[0]);
  return [formatRow(rows[0]), separator, ...rows.slice(1).map(formatRow)].join('\n');
}

function convertListToPlainText(listHtml: string, ordered: boolean, indent = 0): string {
  const lines: string[] = [];
  const pad = '  '.repeat(indent);
  let idx = 0;
  let pos = 0;
  while (pos < listHtml.length) {
    const start = listHtml.indexOf('<li', pos);
    if (start === -1) break;
    const tagEnd = listHtml.indexOf('>', start);
    if (tagEnd === -1) break;
    const liOpenTag = listHtml.slice(start, tagEnd + 1);

    let depth = 1;
    let scan = tagEnd + 1;
    let closeStart = -1;
    while (scan < listHtml.length && depth > 0) {
      const nextOpen = listHtml.indexOf('<li', scan);
      const nextClose = listHtml.indexOf('</li>', scan);
      if (nextClose === -1) break;
      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth++;
        scan = nextOpen + 3;
      } else {
        depth--;
        if (depth === 0) {
          closeStart = nextClose;
          break;
        }
        scan = nextClose + 5;
      }
    }
    if (closeStart === -1) break;

    const liInner = listHtml.slice(tagEnd + 1, closeStart);
    idx++;

    const isTask =
      /data-type="taskItem"/i.test(liOpenTag) || /type="checkbox"/i.test(liInner);
    const isChecked =
      /data-checked="true"/i.test(liOpenTag) || /<input[^>]*checked/i.test(liInner);

    const nestedMatch = liInner.match(/<(ul|ol)[^>]*>[\s\S]*<\/\1>/i);
    let ownContent = liInner;
    let nestedTxt = '';
    if (nestedMatch && nestedMatch.index !== undefined) {
      ownContent = liInner.slice(0, nestedMatch.index);
      const nestedHtml = nestedMatch[0];
      nestedTxt = convertListToPlainText(nestedHtml, /^<ol/i.test(nestedHtml), indent + 1);
    }

    ownContent = ownContent.replace(/<label[^>]*>[\s\S]*?<\/label>/gi, '');
    const text = convertInlineToPlainText(ownContent).replace(/\n+/g, ' ').trim();
    const prefix = isTask
      ? `${pad}[${isChecked ? 'x' : ' '}] `
      : ordered
        ? `${pad}${idx}. `
        : `${pad}• `;
    lines.push(`${prefix}${text}`);
    if (nestedTxt) lines.push(nestedTxt);
    pos = closeStart + 5;
  }
  return lines.join('\n');
}

export function htmlToFormattedPlainText(
  html: string,
  title?: string,
  meta?: string,
  options?: Partial<ExportOptions>,
): string {
  const opts = resolveExportOptions(options);
  const blocks: string[] = [];
  if (title && title.trim()) {
    const cleanTitle = title.trim();
    if (opts.includeDivider) {
      blocks.push(
        `${cleanTitle}\n${'='.repeat(Math.min(Math.max(cleanTitle.length, 3), 60))}`,
      );
    } else {
      blocks.push(cleanTitle);
    }
  }
  if (opts.includeMeta && meta && meta.trim()) {
    blocks.push(meta.trim());
  }

  const remaining = (html || '').trim();
  let pos = 0;
  while (pos < remaining.length) {
    while (pos < remaining.length && /\s/.test(remaining[pos])) pos++;
    if (pos >= remaining.length) break;

    if (remaining[pos] !== '<') {
      const nextTag = remaining.indexOf('<', pos);
      const chunk = nextTag === -1 ? remaining.slice(pos) : remaining.slice(pos, nextTag);
      const cleaned = convertInlineToPlainText(chunk);
      if (cleaned) blocks.push(cleaned);
      pos = nextTag === -1 ? remaining.length : nextTag;
      continue;
    }

    const tagMatch = remaining.slice(pos).match(/^<([a-zA-Z0-9]+)(?:\s[^>]*)?\/?>/);
    if (!tagMatch) {
      pos++;
      continue;
    }
    const tag = tagMatch[1].toLowerCase();
    if (tag === 'hr' || tag === 'img' || tagMatch[0].endsWith('/>')) {
      if (tag === 'hr') blocks.push('---');
      else if (tag === 'img') {
        const altMatch = tagMatch[0].match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        const alt = decodeHtmlEntities((altMatch?.[1] ?? altMatch?.[2] ?? '').trim());
        blocks.push(alt ? `[Image: ${alt}]` : '[Image]');
      }
      pos += tagMatch[0].length;
      continue;
    }

    let depth = 1;
    let scan = pos + tagMatch[0].length;
    let closePos = -1;
    const openRe = new RegExp(`<${tag}(?:\\s|>)`, 'gi');
    const closeRe = new RegExp(`</${tag}>`, 'gi');
    while (scan < remaining.length && depth > 0) {
      openRe.lastIndex = scan;
      closeRe.lastIndex = scan;
      const nextOpen = openRe.exec(remaining);
      const nextClose = closeRe.exec(remaining);
      if (!nextClose) break;
      if (nextOpen && nextOpen.index < nextClose.index) {
        depth++;
        scan = nextOpen.index + nextOpen[0].length;
      } else {
        depth--;
        if (depth === 0) {
          closePos = nextClose.index;
          scan = nextClose.index + nextClose[0].length;
          break;
        }
        scan = nextClose.index + nextClose[0].length;
      }
    }

    const fullBlock =
      closePos === -1 ? remaining.slice(pos) : remaining.slice(pos, scan);
    const innerHtml =
      closePos === -1
        ? remaining.slice(pos + tagMatch[0].length)
        : remaining.slice(pos + tagMatch[0].length, closePos);

    if (/^h([1-6])$/.test(tag)) {
      const level = Number(tag[1]);
      const text = convertInlineToPlainText(innerHtml);
      if (text) {
        if (level === 1) {
          blocks.push(`${text}\n${'-'.repeat(Math.min(Math.max(text.length, 3), 50))}`);
        } else {
          blocks.push(text);
        }
      }
    } else if (tag === 'pre') {
      const code = decodeHtmlEntities(innerHtml.replace(/<[^>]+>/g, '')).replace(/\n$/, '');
      if (code) blocks.push(code);
    } else if (tag === 'blockquote') {
      const innerTxt = htmlToFormattedPlainText(innerHtml).trim();
      if (innerTxt) {
        blocks.push(
          innerTxt
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n'),
        );
      }
    } else if (tag === 'table') {
      const txtTable = convertTableToPlainText(fullBlock);
      if (txtTable) blocks.push(txtTable);
    } else if (tag === 'ul' || tag === 'ol') {
      const txtList = convertListToPlainText(fullBlock, tag === 'ol');
      if (txtList) blocks.push(txtList);
    } else {
      const inline = convertInlineToPlainText(innerHtml);
      if (inline) blocks.push(inline);
    }

    pos = closePos === -1 ? remaining.length : scan;
  }

  return `${blocks.join('\n\n').trim()}\n`;
}

function escapeRtfText(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code === 92) {
      out += '\\\\';
    } else if (code === 123) {
      out += '\\{';
    } else if (code === 125) {
      out += '\\}';
    } else if (code === 10) {
      out += '\\line ';
    } else if (code === 13) {
      // skip CR
    } else if (code === 9) {
      out += '\\tab ';
    } else if (code >= 32 && code <= 126) {
      out += input[i];
    } else {
      const signed = code > 32767 ? code - 65536 : code;
      out += `\\u${signed}?`;
    }
  }
  return out;
}

function convertInlineToRtf(html: string): string {
  let out = '';
  let pos = 0;
  while (pos < html.length) {
    const lt = html.indexOf('<', pos);
    if (lt === -1) {
      out += escapeRtfText(decodeHtmlEntities(html.slice(pos)));
      break;
    }
    if (lt > pos) {
      out += escapeRtfText(decodeHtmlEntities(html.slice(pos, lt)));
    }
    const tagMatch = html.slice(lt).match(/^<(\/?)([a-zA-Z0-9]+)(?:\s[^>]*)?\/?>/);
    if (!tagMatch) {
      out += escapeRtfText('<');
      pos = lt + 1;
      continue;
    }
    const isClose = tagMatch[1] === '/';
    const tag = tagMatch[2].toLowerCase();
    const selfClosing = tagMatch[0].endsWith('/>');
    const tagEnd = lt + tagMatch[0].length;

    if (tag === 'br') {
      out += '\\line ';
      pos = tagEnd;
      continue;
    }
    if (tag === 'img') {
      const altMatch = tagMatch[0].match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const alt = decodeHtmlEntities((altMatch?.[1] ?? altMatch?.[2] ?? '').trim());
      out += `{\\i ${escapeRtfText(alt ? `[Image: ${alt}]` : '[Image]')}}`;
      pos = tagEnd;
      continue;
    }
    if (isClose || selfClosing) {
      if (isClose && tag === 'p' && tagEnd < html.length) {
        // Ignore trailing </p> inside inline container; join inner <p> breaks with space/line if another follows
      }
      pos = tagEnd;
      continue;
    }

    // Find matching close tag for inline container
    let depth = 1;
    let scan = tagEnd;
    let closePos = -1;
    const openRe = new RegExp(`<${tag}(?:\\s|>)`, 'gi');
    const closeRe = new RegExp(`</${tag}>`, 'gi');
    while (scan < html.length && depth > 0) {
      openRe.lastIndex = scan;
      closeRe.lastIndex = scan;
      const nextOpen = openRe.exec(html);
      const nextClose = closeRe.exec(html);
      if (!nextClose) break;
      if (nextOpen && nextOpen.index < nextClose.index) {
        depth++;
        scan = nextOpen.index + nextOpen[0].length;
      } else {
        depth--;
        if (depth === 0) {
          closePos = nextClose.index;
          scan = nextClose.index + nextClose[0].length;
          break;
        }
        scan = nextClose.index + nextClose[0].length;
      }
    }

    const inner = closePos === -1 ? html.slice(tagEnd) : html.slice(tagEnd, closePos);
    const nextPos = closePos === -1 ? html.length : scan;
    const innerRtf = convertInlineToRtf(inner);

    if (tag === 'strong' || tag === 'b') {
      out += `{\\b ${innerRtf}}`;
    } else if (tag === 'em' || tag === 'i') {
      out += `{\\i ${innerRtf}}`;
    } else if (tag === 'u') {
      out += `{\\ul ${innerRtf}}`;
    } else if (tag === 's' || tag === 'del' || tag === 'strike') {
      out += `{\\strike ${innerRtf}}`;
    } else if (tag === 'sub') {
      out += `{\\sub ${innerRtf}}`;
    } else if (tag === 'sup') {
      out += `{\\super ${innerRtf}}`;
    } else if (tag === 'code') {
      out += `{\\f1\\fs20 ${escapeRtfText(decodeHtmlEntities(inner.replace(/<[^>]+>/g, '')))}}`;
    } else if (tag === 'p' || tag === 'div') {
      const trimmed = innerRtf.trim();
      if (trimmed) {
        out += out && !out.endsWith('\\line ') ? `\\line ${trimmed}` : trimmed;
      }
    } else {
      out += innerRtf;
    }

    pos = nextPos;
  }
  return out;
}

function convertTableToRtf(tableHtml: string): string {
  const rows: Array<{isHeader: boolean; cells: string[]}> = [];
  const rowMatches = tableHtml.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
  for (const rowHtml of rowMatches) {
    const cells: string[] = [];
    let isHeader = false;
    const cellMatches = rowHtml.match(/<(th|td)[^>]*>[\s\S]*?<\/\1>/gi) || [];
    for (const cellHtml of cellMatches) {
      if (/^<th/i.test(cellHtml)) isHeader = true;
      const inner = cellHtml
        .replace(/^<(th|td)[^>]*>/i, '')
        .replace(/<\/(th|td)>$/i, '');
      cells.push(convertInlineToRtf(inner).trim());
    }
    if (cells.length > 0) rows.push({isHeader, cells});
  }
  if (rows.length === 0) return '';

  const colCount = Math.max(...rows.map((r) => r.cells.length));
  const totalWidth = 9360; // 6.5 inches in twips
  const colWidth = Math.floor(totalWidth / colCount);
  const parts: string[] = [];

  for (const row of rows) {
    let rowDef = '\\trowd\\trgaph108\\trleft0';
    for (let c = 0; c < colCount; c++) {
      const edge = (c + 1) * colWidth;
      rowDef +=
        '\\clbrdrt\\brdrs\\brdrw10\\brdrcf4' +
        '\\clbrdrl\\brdrs\\brdrw10\\brdrcf4' +
        '\\clbrdrb\\brdrs\\brdrw10\\brdrcf4' +
        '\\clbrdrr\\brdrs\\brdrw10\\brdrcf4';
      if (row.isHeader) {
        rowDef += '\\clcbpat3';
      }
      rowDef += `\\cellx${edge}`;
    }
    let rowCells = '';
    for (let c = 0; c < colCount; c++) {
      const content = row.cells[c] ?? '';
      rowCells += row.isHeader
        ? `\\pard\\intbl\\cf1\\f0\\fs21{\\b ${content}}\\cell`
        : `\\pard\\intbl\\cf1\\f0\\fs21 ${content}\\cell`;
    }
    parts.push(`${rowDef}${rowCells}\\row`);
  }

  return `${parts.join('\n')}\n\\pard\\cf1\\f0\\fs22\\sa80\\par`;
}

function convertListToRtf(listHtml: string, ordered: boolean, indent = 0): string {
  const lines: string[] = [];
  const leftIndent = 360 * (indent + 1);
  let idx = 0;
  let pos = 0;

  while (pos < listHtml.length) {
    const start = listHtml.indexOf('<li', pos);
    if (start === -1) break;
    const tagEnd = listHtml.indexOf('>', start);
    if (tagEnd === -1) break;
    const liOpenTag = listHtml.slice(start, tagEnd + 1);

    let depth = 1;
    let scan = tagEnd + 1;
    let closeStart = -1;
    while (scan < listHtml.length && depth > 0) {
      const nextOpen = listHtml.indexOf('<li', scan);
      const nextClose = listHtml.indexOf('</li>', scan);
      if (nextClose === -1) break;
      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth++;
        scan = nextOpen + 3;
      } else {
        depth--;
        if (depth === 0) {
          closeStart = nextClose;
          break;
        }
        scan = nextClose + 5;
      }
    }
    if (closeStart === -1) break;

    const liInner = listHtml.slice(tagEnd + 1, closeStart);
    idx++;

    const isTask =
      /data-type="taskItem"/i.test(liOpenTag) || /type="checkbox"/i.test(liInner);
    const isChecked =
      /data-checked="true"/i.test(liOpenTag) || /<input[^>]*checked/i.test(liInner);

    const nestedMatch = liInner.match(/<(ul|ol)[^>]*>[\s\S]*<\/\1>/i);
    let ownContent = liInner;
    let nestedRtf = '';
    if (nestedMatch && nestedMatch.index !== undefined) {
      ownContent = liInner.slice(0, nestedMatch.index);
      const nestedHtml = nestedMatch[0];
      nestedRtf = convertListToRtf(nestedHtml, /^<ol/i.test(nestedHtml), indent + 1);
    }

    ownContent = ownContent.replace(/<label[^>]*>[\s\S]*?<\/label>/gi, '');
    const contentRtf = convertInlineToRtf(ownContent).trim();
    const bulletPrefix = isTask
      ? isChecked
        ? '\\u9745? '
        : '\\u9744? '
      : ordered
        ? `${idx}. `
        : '\\u8226? ';

    lines.push(
      `\\pard\\li${leftIndent}\\fi-220\\sb20\\sa60\\cf1\\f0\\fs22 ${bulletPrefix}${contentRtf}\\par`,
    );
    if (nestedRtf) lines.push(nestedRtf);
    pos = closeStart + 5;
  }

  return `${lines.join('\n')}\n\\pard\\cf1\\f0\\fs22`;
}

function htmlBodyToRtfBlocks(html: string): string {
  const blocks: string[] = [];
  const remaining = (html || '').trim();
  let pos = 0;

  while (pos < remaining.length) {
    while (pos < remaining.length && /\s/.test(remaining[pos])) pos++;
    if (pos >= remaining.length) break;

    if (remaining[pos] !== '<') {
      const nextTag = remaining.indexOf('<', pos);
      const chunk = nextTag === -1 ? remaining.slice(pos) : remaining.slice(pos, nextTag);
      const rtf = convertInlineToRtf(chunk).trim();
      if (rtf) blocks.push(`\\pard\\sb40\\sa100\\cf1\\f0\\fs22 ${rtf}\\par`);
      pos = nextTag === -1 ? remaining.length : nextTag;
      continue;
    }

    const tagMatch = remaining.slice(pos).match(/^<([a-zA-Z0-9]+)(?:\s[^>]*)?\/?>/);
    if (!tagMatch) {
      pos++;
      continue;
    }
    const tag = tagMatch[1].toLowerCase();
    if (tag === 'hr' || tag === 'img' || tagMatch[0].endsWith('/>')) {
      if (tag === 'hr') {
        blocks.push('\\pard\\brdrb\\brdrs\\brdrw10\\brdrcf4\\sb80\\sa120\\par');
      } else if (tag === 'img') {
        const altMatch = tagMatch[0].match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        const alt = decodeHtmlEntities((altMatch?.[1] ?? altMatch?.[2] ?? '').trim());
        const label = alt ? `[Image: ${alt}]` : '[Image]';
        blocks.push(`\\pard\\sb40\\sa100\\cf2\\f0\\fs20{\\i ${escapeRtfText(label)}}\\cf1\\fs22\\par`);
      }
      pos += tagMatch[0].length;
      continue;
    }

    let depth = 1;
    let scan = pos + tagMatch[0].length;
    let closePos = -1;
    const openRe = new RegExp(`<${tag}(?:\\s|>)`, 'gi');
    const closeRe = new RegExp(`</${tag}>`, 'gi');
    while (scan < remaining.length && depth > 0) {
      openRe.lastIndex = scan;
      closeRe.lastIndex = scan;
      const nextOpen = openRe.exec(remaining);
      const nextClose = closeRe.exec(remaining);
      if (!nextClose) break;
      if (nextOpen && nextOpen.index < nextClose.index) {
        depth++;
        scan = nextOpen.index + nextOpen[0].length;
      } else {
        depth--;
        if (depth === 0) {
          closePos = nextClose.index;
          scan = nextClose.index + nextClose[0].length;
          break;
        }
        scan = nextClose.index + nextClose[0].length;
      }
    }

    const fullBlock =
      closePos === -1 ? remaining.slice(pos) : remaining.slice(pos, scan);
    const innerHtml =
      closePos === -1
        ? remaining.slice(pos + tagMatch[0].length)
        : remaining.slice(pos + tagMatch[0].length, closePos);

    if (/^h([1-6])$/.test(tag)) {
      const level = Number(tag[1]);
      const fs = level === 1 ? 30 : level === 2 ? 26 : 23;
      const textRtf = convertInlineToRtf(innerHtml).trim();
      if (textRtf) {
        blocks.push(`\\pard\\sb200\\sa80\\cf1\\f0\\fs${fs}{\\b ${textRtf}}\\fs22\\par`);
      }
    } else if (tag === 'pre') {
      const rawCode = decodeHtmlEntities(innerHtml.replace(/<[^>]+>/g, '')).replace(/\n$/, '');
      if (rawCode) {
        blocks.push(
          `\\pard\\li240\\sb80\\sa100\\cf1\\f1\\fs20 ${escapeRtfText(rawCode)}\\f0\\fs22\\par`,
        );
      }
    } else if (tag === 'blockquote') {
      const innerRtf = convertInlineToRtf(innerHtml).trim();
      if (innerRtf) {
        blocks.push(
          `\\pard\\li420\\ri240\\sb80\\sa100\\cf2\\f0\\fs22{\\i ${innerRtf}}\\cf1\\par`,
        );
      }
    } else if (tag === 'table') {
      const tableRtf = convertTableToRtf(fullBlock);
      if (tableRtf) blocks.push(tableRtf);
    } else if (tag === 'ul' || tag === 'ol') {
      const listRtf = convertListToRtf(fullBlock, tag === 'ol');
      if (listRtf) blocks.push(listRtf);
    } else {
      const inlineRtf = convertInlineToRtf(innerHtml).trim();
      if (inlineRtf) {
        blocks.push(`\\pard\\sb40\\sa100\\cf1\\f0\\fs22 ${inlineRtf}\\par`);
      }
    }

    pos = closePos === -1 ? remaining.length : scan;
  }

  return blocks.join('\n');
}

export function buildPlainTextExport(
  sections: HtmlExportSection[],
  options?: Partial<ExportOptions>,
): string {
  const opts = resolveExportOptions(options);
  const parts = sections.map((sec) =>
    htmlToFormattedPlainText(
      sec.contentHtml,
      sec.title || 'Untitled Note',
      formatExportMeta(sec),
      opts,
    ).trimEnd(),
  );
  const joiner = opts.pageBreakBetweenNotes
    ? `\n\n${'='.repeat(60)}\n\n`
    : '\n\n';
  return `${parts.join(joiner)}\n`;
}

export function htmlToRtf(
  sections: HtmlExportSection[],
  documentTitle?: string,
  options?: Partial<ExportOptions>,
): string {
  const opts = resolveExportOptions(options);
  const header =
    '{\\rtf1\\ansi\\ansicpg1252\\deff0\\nouicompat\n' +
    '{\\fonttbl{\\f0\\fswiss\\fcharset0 Segoe UI;}{\\f1\\fmodern\\fcharset0 Consolas;}}\n' +
    '{\\colortbl ;\\red15\\green23\\blue42;\\red100\\green116\\blue139;\\red241\\green245\\blue249;\\red203\\green213\\blue225;}\n' +
    (documentTitle ? `{\\info{\\title ${escapeRtfText(documentTitle)}}}\n` : '') +
    '\\uc1\\pard\\cf1\\f0\\fs22\n';

  const body = sections
    .map((sec, index) => {
      const title = escapeRtfText(sec.title || 'Untitled Note');
      const dateStr = escapeRtfText(new Date(sec.updatedAt).toLocaleString());
      const meta = sec.notebookName
        ? `${escapeRtfText(sec.notebookName)} \\u183? Updated ${dateStr}`
        : `Updated ${dateStr}`;
      const prefix =
        index > 0
          ? opts.pageBreakBetweenNotes
            ? '\\page\n'
            : '\\pard\\sb160\\sa80\\par\n'
          : '';

      let headerBlock = '';
      if (opts.includeMeta) {
        const metaBorder = opts.includeDivider
          ? '\\brdrb\\brdrs\\brdrw10\\brdrcf4'
          : '';
        headerBlock =
          `\\pard\\sb40\\sa60\\cf1\\f0\\fs34{\\b ${title}}\\fs22\\par\n` +
          `\\pard\\sa160${metaBorder}\\cf2\\f0\\fs18 ${meta}\\cf1\\fs22\\par`;
      } else {
        const titleBorder = opts.includeDivider
          ? '\\brdrb\\brdrs\\brdrw10\\brdrcf4'
          : '';
        headerBlock = `\\pard\\sb40\\sa160${titleBorder}\\cf1\\f0\\fs34{\\b ${title}}\\fs22\\par`;
      }

      const contentBlocks = htmlBodyToRtfBlocks(sec.contentHtml);
      return `${prefix}${headerBlock}\n${contentBlocks}`;
    })
    .join('\n');

  return `${header}${body}\n}`;
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function estimateExportBytes(
  format: ExportFormat,
  sections: HtmlExportSection[],
  documentTitle: string,
  options?: Partial<ExportOptions>,
): number {
  const opts = resolveExportOptions(options);
  const rawHtmlBytes = sections.reduce(
    (sum, s) => sum + utf8ByteLength(s.title || '') + utf8ByteLength(s.contentHtml || ''),
    0,
  );

  if (format === 'md') {
    return Math.max(rawHtmlBytes, utf8ByteLength(buildMarkdownExport(sections, opts)));
  }
  if (format === 'txt') {
    return Math.max(rawHtmlBytes, utf8ByteLength(buildPlainTextExport(sections, opts)));
  }
  if (format === 'html') {
    return utf8ByteLength(buildStandaloneHtml(documentTitle, sections, opts));
  }
  if (format === 'rtf') {
    return utf8ByteLength(htmlToRtf(sections, documentTitle, opts));
  }
  if (format === 'docx') {
    const plainBytes = sections.reduce(
      (sum, s) => sum + utf8ByteLength(htmlToPlainText(s.contentHtml || '')),
      0,
    );
    return Math.max(rawHtmlBytes, 9500 + Math.round(plainBytes * 1.1));
  }
  if (format === 'zip') {
    return Math.max(
      256,
      Math.round(
        Math.max(rawHtmlBytes, utf8ByteLength(buildMarkdownExport(sections, opts))) *
          0.72,
      ),
    );
  }
  const plainBytes = sections.reduce(
    (sum, s) => sum + utf8ByteLength(htmlToPlainText(s.contentHtml || '')),
    0,
  );
  return Math.max(rawHtmlBytes, sections.length * 85000 + Math.round(plainBytes * 1.2));
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}


