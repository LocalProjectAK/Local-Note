import {
  decodeHtmlEntities,
  listItems,
  parseHtml,
  serializeHtml,
  tableRows,
  textOf,
  toBlocks,
  type HtmlElement,
  type HtmlNode,
} from './htmlTree';

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function htmlToPlainText(html: string): string {
  if (!html) return '';
  let text = html
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|h1|h2|h3|h4|h5|h6|li|tr|blockquote|pre|summary)\s*>/gi, '\n')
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

/** Spaces stay outside the markers: "** bold**" is not bold in Markdown. */
function wrapMarkdown(marker: string, inner: string): string {
  const [, before, core, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner) ?? [];
  return core ? `${before}${marker}${core}${marker}${after}` : inner;
}

export function imageLabel(image: HtmlElement): string {
  const alt = decodeHtmlEntities(image.attrs.alt ?? '').trim();
  return alt ? `[Image: ${alt}]` : '[Image]';
}

/** Line breaks in the HTML source are just spaces; the real ones are <br>. */
export function inlineText(raw: string): string {
  return decodeHtmlEntities(raw).replace(/[ \t]*[\r\n]+[ \t]*/g, ' ');
}

function inlineToMarkdown(nodes: HtmlNode[]): string {
  return nodes
    .map((node) => {
      if (typeof node === 'string') return inlineText(node);
      const inner = () => inlineToMarkdown(node.children);
      switch (node.tag) {
        case 'br':
          return '  \n';
        case 'img':
          return imageLabel(node);
        // Markdown has no syntax for these, so they keep the HTML tags
        case 'sub':
        case 'sup':
        case 'u':
          return `<${node.tag}>${inner()}</${node.tag}>`;
        case 'strong':
        case 'b':
          return wrapMarkdown('**', inner());
        case 'em':
        case 'i':
          return wrapMarkdown('*', inner());
        case 's':
        case 'del':
        case 'strike':
          return wrapMarkdown('~~', inner());
        case 'code': {
          const code = textOf(node.children);
          return code.includes('`') ? `\`\` ${code} \`\`` : `\`${code}\``;
        }
        case 'a': {
          const href = decodeHtmlEntities(node.attrs.href ?? '');
          if (!href) return inner();
          return `[${inner()}](${/[\s()]/.test(href) ? `<${href}>` : href})`;
        }
        default:
          return inner();
      }
    })
    .join('');
}

/** First line behind the marker, the others lined up below it. */
function hangIndent(marker: string, width: number, text: string): string {
  const pad = ' '.repeat(width);
  return `${marker}${text.replace(/\n(?!\n|$)/g, `\n${pad}`)}`;
}

function quoteLines(text: string): string {
  return text.replace(/^/gm, '> ').replace(/^> $/gm, '>');
}

function tableToMarkdown(table: HtmlElement): string {
  const rows = tableRows(table).map(
    (row) =>
      `| ${row
        .map((cell) =>
          cell.blocks
            .map(blockToMarkdown)
            .join('\n')
            .trim()
            .replace(/\|/g, '\\|')
            .replace(/\s*\n\s*/g, '<br>'),
        )
        .join(' | ')} |`,
  );
  if (rows.length === 0) return '';
  const columns = tableRows(table)[0].length;
  rows.splice(1, 0, `| ${Array(columns).fill('---').join(' | ')} |`);
  return rows.join('\n');
}

function blockToMarkdown(block: HtmlElement): string {
  switch (block.tag) {
    case 'hr':
      return '---';
    case 'img':
      return imageLabel(block);
    case 'pre': {
      const code = textOf(block.children).replace(/\n$/, '');
      const fence = code.includes('```') ? '````' : '```';
      return `${fence}\n${code}\n${fence}`;
    }
    case 'blockquote':
      return quoteLines(toBlocks(block.children).map(blockToMarkdown).filter(Boolean).join('\n\n'));
    case 'table':
      return tableToMarkdown(block);
    case 'ul':
    case 'ol':
      return listItems(block)
        .map(({checked, number, blocks}) => {
          const marker =
            checked !== null
              ? `- [${checked ? 'x' : ' '}] `
              : block.tag === 'ol'
                ? `${number}. `
                : '- ';
          const text = blocks
            .map((child, i) => {
              const gap = i === 0 ? '' : /^[uo]l$/.test(child.tag) ? '\n' : '\n\n';
              return `${gap}${blockToMarkdown(child)}`;
            })
            .join('');
          return hangIndent(marker, checked !== null ? 2 : marker.length, text);
        })
        .join('\n');
    default: {
      const text = inlineToMarkdown(block.children).trim();
      const level = Number(/^h([1-6])$/.exec(block.tag)?.[1] ?? 0);
      if (!text || !level) return text;
      return `${'#'.repeat(level)} ${text.replace(/\s*\n\s*/g, ' ')}`;
    }
  }
}

export function htmlToMarkdown(html: string, title?: string): string {
  const blocks = toBlocks(parseHtml(html || '')).map(blockToMarkdown);
  if (title?.trim()) blocks.unshift(`# ${title.trim()}`);
  return `${blocks.filter(Boolean).join('\n\n').trim()}\n`;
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

const UNSAFE_PREVIEW_TAGS = new Set([
  'base',
  'embed',
  'iframe',
  'link',
  'meta',
  'object',
  'script',
  'style',
]);

export function sanitizeHtmlForPreview(html: string): string {
  const clean = (nodes: HtmlNode[]): HtmlNode[] =>
    nodes.flatMap((node): HtmlNode[] => {
      if (typeof node === 'string') return [node];
      if (UNSAFE_PREVIEW_TAGS.has(node.tag)) return [];
      const attrs = Object.entries(node.attrs).filter(
        ([name, value]) =>
          !name.startsWith('on') &&
          !/^[\s\x00-\x1f]*(java|vb)\s*script\s*:/i.test(
            decodeHtmlEntities(value).replace(/[\t\r\n]/g, ''),
          ),
      );
      return [
        {...node, attrs: Object.fromEntries(attrs), children: clean(node.children)},
      ];
    });
  // Rebuilt from parsed parts, so text like "onset = 120" is never mistaken for an attribute
  return serializeHtml(clean(parseHtml(html || '')));
}

/** On paper nobody can click to unfold a collapsible section. */
export function unfoldDetails(html: string): string {
  return html.replace(/<details\b/gi, '<details open');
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
      // Without the blank line, Markdown turns the line above into a heading
      lines.push('', '---');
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

function inlineToPlainText(nodes: HtmlNode[]): string {
  return nodes
    .map((node) => {
      if (typeof node === 'string') return inlineText(node);
      const inner = inlineToPlainText(node.children);
      switch (node.tag) {
        case 'br':
          return '\n';
        case 'img':
          return imageLabel(node);
        case 'sub':
          return mapChars(inner, SUBSCRIPT_MAP);
        case 'sup':
          return mapChars(inner, SUPERSCRIPT_MAP);
        case 'a': {
          const href = decodeHtmlEntities(node.attrs.href ?? '');
          return !href || href === inner.trim() ? inner : `${inner} (${href})`;
        }
        default:
          return inner;
      }
    })
    .join('');
}

function tableToPlainText(table: HtmlElement): string {
  const rows = tableRows(table).map((row) =>
    row.map((cell) =>
      cell.blocks.map(blockToPlainText).join(' ').replace(/\s*\n\s*/g, ' ').trim(),
    ),
  );
  if (rows.length === 0) return '';
  const widths = rows[0].map((_, column) =>
    Math.max(3, ...rows.map((row) => row[column].length)),
  );
  const lines = rows.map(
    (row) => `| ${row.map((cell, i) => cell.padEnd(widths[i])).join(' | ')} |`,
  );
  if (lines.length > 1) {
    lines.splice(1, 0, `|-${widths.map((w) => '-'.repeat(w)).join('-|-')}-|`);
  }
  return lines.join('\n');
}

function blockToPlainText(block: HtmlElement): string {
  switch (block.tag) {
    case 'hr':
      return '---';
    case 'img':
      return imageLabel(block);
    case 'pre':
      return textOf(block.children).replace(/\n$/, '');
    case 'blockquote':
      return quoteLines(toBlocks(block.children).map(blockToPlainText).filter(Boolean).join('\n\n'));
    case 'table':
      return tableToPlainText(block);
    case 'ul':
    case 'ol':
      return listItems(block)
        .map(({checked, number, blocks}) => {
          const marker =
            checked !== null
              ? `[${checked ? 'x' : ' '}] `
              : block.tag === 'ol'
                ? `${number}. `
                : '• ';
          const text = blocks.map(blockToPlainText).filter(Boolean).join('\n');
          return hangIndent(marker, marker.length, text);
        })
        .join('\n');
    case 'h1': {
      const text = inlineToPlainText(block.children).trim();
      return text && `${text}\n${'-'.repeat(Math.min(Math.max(text.length, 3), 50))}`;
    }
    default:
      return inlineToPlainText(block.children).trim();
  }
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

  blocks.push(
    ...toBlocks(parseHtml(html || '')).map(blockToPlainText).filter(Boolean),
  );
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

function inlineToRtf(nodes: HtmlNode[]): string {
  return nodes
    .map((node) => {
      if (typeof node === 'string') return escapeRtfText(inlineText(node));
      const inner = inlineToRtf(node.children);
      switch (node.tag) {
        case 'br':
          return '\\line ';
        case 'img':
          return `{\\i ${escapeRtfText(imageLabel(node))}}`;
        case 'strong':
        case 'b':
          return `{\\b ${inner}}`;
        case 'em':
        case 'i':
          return `{\\i ${inner}}`;
        case 'u':
          return `{\\ul ${inner}}`;
        case 's':
        case 'del':
        case 'strike':
          return `{\\strike ${inner}}`;
        case 'sub':
          return `{\\sub ${inner}}`;
        case 'sup':
          return `{\\super ${inner}}`;
        case 'mark':
          return `{\\highlight5 ${inner}}`;
        case 'code':
          return `{\\f1\\fs20 ${inner}}`;
        case 'a': {
          const href = decodeHtmlEntities(node.attrs.href ?? '').replace(/"/g, '%22');
          if (!href) return inner;
          return `{\\field{\\*\\fldinst{HYPERLINK "${escapeRtfText(href)}"}}{\\fldrslt{\\ul ${inner}}}}`;
        }
        default:
          return inner;
      }
    })
    .join('');
}

function tableToRtf(table: HtmlElement): string {
  const rows = tableRows(table);
  if (rows.length === 0) return '';
  const totalWidth = 9360; // 6.5 inches in twips
  const colWidth = Math.floor(totalWidth / rows[0].length);
  const border = ['t', 'l', 'b', 'r']
    .map((side) => `\\clbrdr${side}\\brdrs\\brdrw10\\brdrcf4`)
    .join('');

  const parts = rows.map((row) => {
    const definition = row
      .map(
        ({isHeader}, i) =>
          `${border}${isHeader ? '\\clcbpat3' : ''}\\cellx${(i + 1) * colWidth}`,
      )
      .join('');
    const cells = row
      .map(({isHeader, blocks}) => {
        // Word allows no real lists or tables in this simple cell, so each block is a line
        const content = blocks
          .map((block) =>
            /^(ul|ol|table|blockquote|pre|hr)$/.test(block.tag)
              ? escapeRtfText(blockToPlainText(block))
              : inlineToRtf(block.tag === 'img' ? [block] : block.children).trim(),
          )
          .filter(Boolean)
          .join('\\line ');
        return isHeader
          ? `\\pard\\intbl\\cf1\\f0\\fs21{\\b ${content}}\\cell`
          : `\\pard\\intbl\\cf1\\f0\\fs21 ${content}\\cell`;
      })
      .join('');
    return `\\trowd\\trgaph108\\trleft0${definition}${cells}\\row`;
  });

  return `${parts.join('\n')}\n\\pard\\cf1\\f0\\fs22\\sa80\\par`;
}

/** `left` is the indent in twips, which grows inside lists and quotes. */
function blocksToRtf(blocks: HtmlElement[], left = 0, inQuote = false): string[] {
  const indent = left ? `\\li${left}` : '';
  return blocks.flatMap((block): string[] => {
    switch (block.tag) {
      case 'hr':
        return ['\\pard\\brdrb\\brdrs\\brdrw10\\brdrcf4\\sb80\\sa120\\par'];
      case 'img':
        return [
          `\\pard${indent}\\sb40\\sa100\\cf2\\f0\\fs20{\\i ${escapeRtfText(imageLabel(block))}}\\cf1\\fs22\\par`,
        ];
      case 'pre': {
        const code = textOf(block.children).replace(/\n$/, '');
        if (!code) return [];
        return [
          `\\pard\\li${left + 240}\\sb80\\sa100\\cf1\\f1\\fs20 ${escapeRtfText(code)}\\f0\\fs22\\par`,
        ];
      }
      case 'blockquote':
        return blocksToRtf(toBlocks(block.children), left + 420, true);
      case 'table':
        return [tableToRtf(block)].filter(Boolean);
      case 'ul':
      case 'ol':
        return listItems(block).flatMap(({checked, number, blocks: children}) => {
          const bullet =
            checked !== null
              ? checked
                ? '\\u9745? '
                : '\\u9744? '
              : block.tag === 'ol'
                ? `${number}. `
                : '\\u8226? ';
          const hasOwnText =
            children.length > 0 && /^(p|h[1-6])$/.test(children[0].tag);
          const text = hasOwnText ? inlineToRtf(children[0].children).trim() : '';
          return [
            `\\pard\\li${left + 360}\\fi-220\\sb20\\sa60\\cf1\\f0\\fs22 ${bullet}${text}\\par`,
            ...blocksToRtf(hasOwnText ? children.slice(1) : children, left + 360, inQuote),
          ];
        });
      default: {
        const text = inlineToRtf(block.children).trim();
        if (!text) return [];
        const level = Number(/^h([1-6])$/.exec(block.tag)?.[1] ?? 0);
        if (level) {
          const size = level === 1 ? 30 : level === 2 ? 26 : 23;
          return [
            `\\pard${indent}\\sb200\\sa80\\cf1\\f0\\fs${size}{\\b ${text}}\\fs22\\par`,
          ];
        }
        if (inQuote) {
          return [
            `\\pard${indent}\\ri240\\sb80\\sa100\\cf2\\f0\\fs22{\\i ${text}}\\cf1\\par`,
          ];
        }
        return [`\\pard${indent}\\sb40\\sa100\\cf1\\f0\\fs22 ${text}\\par`];
      }
    }
  });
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
    '{\\colortbl ;\\red15\\green23\\blue42;\\red100\\green116\\blue139;\\red241\\green245\\blue249;\\red203\\green213\\blue225;\\red255\\green255\\blue0;}\n' +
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

      const contentBlocks = blocksToRtf(
        toBlocks(parseHtml(sec.contentHtml || '')),
      ).join('\n');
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


