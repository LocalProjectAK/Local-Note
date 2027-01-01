/** A small HTML reader for the text exports, which also run without a browser. */

export interface HtmlElement {
  tag: string;
  /** Raw values, entities not decoded. */
  attrs: Record<string, string>;
  children: HtmlNode[];
}

/** Strings are raw text, entities not decoded. */
export type HtmlNode = string | HtmlElement;

const TOKEN =
  /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|[^<]+|</g;
const ATTRIBUTE =
  /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g;
const VOID_TAGS = new Set(['br', 'col', 'hr', 'img', 'input', 'link', 'meta', 'wbr']);
const CONTAINER_TAGS = new Set([
  'article',
  'div',
  'footer',
  'header',
  'li',
  'main',
  'section',
]);
const BLOCK_TAGS = new Set([
  'blockquote',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'img',
  'ol',
  'p',
  'pre',
  'table',
  'ul',
]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  nbsp: ' ',
  quot: '"',
};

export function decodeHtmlEntities(input: string): string {
  // One pass, so that the typed text "&amp;lt;" becomes "&lt;" and not "<"
  return input.replace(
    /&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi,
    (match, decimal, hex, name) => {
      if (name) return NAMED_ENTITIES[name.toLowerCase()] ?? match;
      const code = decimal ? Number(decimal) : parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    },
  );
}

export function parseHtml(html: string): HtmlNode[] {
  const root: HtmlElement = {tag: '', attrs: {}, children: []};
  const open = [root];
  for (const [token, slash, name, attrText] of html.matchAll(TOKEN)) {
    const parent = open[open.length - 1];
    if (!name) {
      if (!token.startsWith('<!--')) parent.children.push(token);
      continue;
    }
    const tag = name.toLowerCase();
    if (slash) {
      const start = open.findLastIndex((el) => el.tag === tag);
      if (start > 0) open.length = start;
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const [, key, double, single, bare] of attrText.matchAll(ATTRIBUTE)) {
      attrs[key.toLowerCase()] = double ?? single ?? bare ?? '';
    }
    const element: HtmlElement = {tag, attrs, children: []};
    parent.children.push(element);
    if (!VOID_TAGS.has(tag)) open.push(element);
  }
  return root.children;
}

export function serializeHtml(nodes: HtmlNode[]): string {
  return nodes
    .map((node) => {
      if (typeof node === 'string') return node.replace(/</g, '&lt;');
      const attrs = Object.entries(node.attrs)
        .map(([key, value]) => ` ${key}="${value.replace(/"/g, '&quot;')}"`)
        .join('');
      if (VOID_TAGS.has(node.tag)) return `<${node.tag}${attrs}>`;
      return `<${node.tag}${attrs}>${serializeHtml(node.children)}</${node.tag}>`;
    })
    .join('');
}

export function textOf(nodes: HtmlNode[]): string {
  return nodes
    .map((node) => {
      if (typeof node === 'string') return decodeHtmlEntities(node);
      return node.tag === 'br' ? '\n' : textOf(node.children);
    })
    .join('');
}

/**
 * The paragraphs, headings, lists, tables and so on in `nodes`, in order.
 * Loose text becomes a paragraph, and a collapsible section becomes its bold
 * summary followed by its content.
 */
export function toBlocks(nodes: HtmlNode[]): HtmlElement[] {
  const blocks: HtmlElement[] = [];
  let loose: HtmlNode[] = [];
  const flush = () => {
    if (textOf(loose).trim()) blocks.push({tag: 'p', attrs: {}, children: loose});
    loose = [];
  };
  for (const node of nodes) {
    if (typeof node === 'string') {
      loose.push(node);
    } else if (BLOCK_TAGS.has(node.tag)) {
      flush();
      blocks.push(node);
    } else if (node.tag === 'summary') {
      flush();
      blocks.push({
        tag: 'p',
        attrs: {},
        children: [{tag: 'strong', attrs: {}, children: node.children}],
      });
    } else if (node.tag === 'details' || CONTAINER_TAGS.has(node.tag)) {
      flush();
      blocks.push(...toBlocks(node.children));
    } else {
      loose.push(node);
    }
  }
  flush();
  return blocks;
}

export interface ListItem {
  /** Null for an item without a checkbox. */
  checked: boolean | null;
  /** Position in the list, counting from its start number. */
  number: number;
  blocks: HtmlElement[];
}

export function listItems(list: HtmlElement): ListItem[] {
  const first = Number(list.attrs.start ?? 1) || 1;
  return list.children
    .filter((node) => typeof node !== 'string' && node.tag === 'li')
    .map((node, index) => {
      const item = node as HtmlElement;
      const isTask = item.attrs['data-type'] === 'taskItem';
      return {
        checked: isTask ? item.attrs['data-checked'] === 'true' : null,
        number: first + index,
        blocks: toBlocks(
          item.children.filter(
            (child) => typeof child === 'string' || child.tag !== 'label',
          ),
        ),
      };
    });
}

export interface TableCell {
  isHeader: boolean;
  blocks: HtmlElement[];
}

/** Rows with equal length. A cell that spans columns is followed by empty cells. */
export function tableRows(table: HtmlElement): TableCell[][] {
  const rows: TableCell[][] = [];
  const visit = (nodes: HtmlNode[]) => {
    for (const node of nodes) {
      if (typeof node === 'string') continue;
      if (node.tag !== 'tr') {
        visit(node.children);
        continue;
      }
      const row: TableCell[] = [];
      for (const cell of node.children) {
        if (typeof cell === 'string') continue;
        const isHeader = cell.tag === 'th';
        row.push({isHeader, blocks: toBlocks(cell.children)});
        const span = Math.min(Number(cell.attrs.colspan) || 1, 100);
        for (let i = 1; i < span; i++) row.push({isHeader, blocks: []});
      }
      if (row.length > 0) rows.push(row);
    }
  };
  visit(table.children);
  const width = Math.max(0, ...rows.map((row) => row.length));
  for (const row of rows) {
    while (row.length < width) {
      row.push({isHeader: row[0].isHeader, blocks: []});
    }
  }
  return rows;
}
