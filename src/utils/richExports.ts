import type * as DocxModule from 'docx';
import type {
  ImageRun,
  Paragraph,
  ParagraphChild,
  Table,
  TextRun,
} from 'docx';
import type {StoredImage} from '../types/notebook';
import {
  buildMarkdownExport,
  buildPlainTextExport,
  buildStandaloneHtml,
  downloadBlobFile,
  escapeHtml,
  htmlToRtf,
  imageLabel,
  inlineText,
  resolveExportOptions,
  sanitizeHtmlForPreview,
  type ExportOptions,
  type HtmlExportSection,
} from './exportUtils';
import {
  decodeHtmlEntities,
  listItems,
  parseHtml,
  tableRows,
  textOf,
  toBlocks,
  type HtmlElement,
  type HtmlNode,
} from './htmlTree';
import {
  parseLocalImageId,
  resolveNoteImages,
  storedImageToBytes,
  storedImageToDataUrl,
} from './imageUtils';
import {
  collectKatexCssFromDocument,
  renderMathEquationsInContainer,
  renderMathForHtmlFile,
} from './mathEquationUtils';
import {
  buildArchiveNoteFilenames,
  type ZipInnerFormat,
} from './zipExportUtils';

interface InlineStyle {
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  strike?: boolean;
  subScript?: boolean;
  superScript?: boolean;
  code?: boolean;
  color?: string;
  /** Background colour as six hex digits. */
  highlight?: string;
}

export interface DocxImageAsset {
  type: 'png' | 'jpg' | 'gif';
  bytes: Uint8Array;
  width: number;
  height: number;
}

const UNICODE_FONT = 'Segoe UI';
const MONO_FONT = 'Consolas';
const MAX_DOCX_IMAGE_WIDTH = 540;
const MAX_DOCX_IMAGE_HEIGHT = 680;

function scaleForDocx(width: number, height: number): {width: number; height: number} {
  if (width <= 0 || height <= 0) return {width: 320, height: 240};
  const scale = Math.min(
    1,
    MAX_DOCX_IMAGE_WIDTH / width,
    MAX_DOCX_IMAGE_HEIGHT / height,
  );
  return {
    width: Math.max(24, Math.round(width * scale)),
    height: Math.max(24, Math.round(height * scale)),
  };
}

function buildDocxImageRun(
  docx: typeof DocxModule,
  image: HtmlElement,
  images?: Map<string, DocxImageAsset>,
): ImageRun | TextRun {
  const imageId =
    image.attrs['data-image-id']?.trim() ||
    parseLocalImageId(image.attrs.src ?? null) ||
    '';
  const asset = imageId ? images?.get(imageId) : undefined;
  if (asset) {
    return new docx.ImageRun({
      type: asset.type,
      data: asset.bytes,
      transformation: scaleForDocx(asset.width, asset.height),
    });
  }
  return new docx.TextRun({
    text: imageLabel(image),
    italics: true,
    color: '64748B',
    font: UNICODE_FONT,
  });
}

const DOCX_INLINE_STYLES: Record<string, InlineStyle> = {
  strong: {bold: true},
  b: {bold: true},
  em: {italics: true},
  i: {italics: true},
  u: {underline: true},
  s: {strike: true},
  del: {strike: true},
  strike: {strike: true},
  sub: {subScript: true, superScript: false},
  sup: {superScript: true, subScript: false},
  code: {code: true},
};

function buildDocxRuns(
  docx: typeof DocxModule,
  nodes: HtmlNode[],
  style: InlineStyle,
  images?: Map<string, DocxImageAsset>,
): ParagraphChild[] {
  return nodes.flatMap((node): ParagraphChild[] => {
    if (typeof node === 'string') {
      const text = inlineText(node);
      if (!text) return [];
      return [
        new docx.TextRun({
          text,
          bold: style.bold,
          italics: style.italics,
          underline: style.underline ? {} : undefined,
          strike: style.strike,
          subScript: style.subScript,
          superScript: style.superScript,
          font: style.code ? MONO_FONT : UNICODE_FONT,
          size: style.code ? 20 : undefined,
          color: style.color,
          shading: style.highlight
            ? {type: docx.ShadingType.CLEAR, fill: style.highlight, color: 'auto'}
            : undefined,
        }),
      ];
    }
    if (node.tag === 'br') return [new docx.TextRun({break: 1})];
    if (node.tag === 'img') return [buildDocxImageRun(docx, node, images)];

    const nextStyle: InlineStyle = {...style, ...DOCX_INLINE_STYLES[node.tag]};
    if (node.tag === 'mark') {
      const color = /^#([0-9a-f]{6})$/i.exec(node.attrs['data-color'] ?? '')?.[1];
      nextStyle.highlight = color ?? 'FEF08A';
    }
    const link = decodeHtmlEntities(node.attrs.href ?? '');
    if (node.tag === 'a' && /^(https?|mailto):/i.test(link)) {
      return [
        new docx.ExternalHyperlink({
          link,
          children: buildDocxRuns(
            docx,
            node.children,
            {...nextStyle, underline: true, color: '0563C1'},
            images,
          ),
        }),
      ];
    }
    return buildDocxRuns(docx, node.children, nextStyle, images);
  });
}

function buildDocxTable(
  docx: typeof DocxModule,
  table: HtmlElement,
  images?: Map<string, DocxImageAsset>,
): Table | null {
  const rows = tableRows(table);
  if (rows.length === 0) return null;
  const border = {style: docx.BorderStyle.SINGLE, size: 4, color: 'CBD5E1'};

  return new docx.Table({
    width: {size: 100, type: docx.WidthType.PERCENTAGE},
    rows: rows.map(
      (row) =>
        new docx.TableRow({
          tableHeader: row.every((cell) => cell.isHeader),
          children: row.map(({isHeader, blocks}) => {
            const children = buildDocxBlocks(docx, blocks, images, {
              style: isHeader ? {bold: true} : {},
              spacing: {before: 20, after: 20},
            });
            return new docx.TableCell({
              margins: {top: 90, bottom: 90, left: 120, right: 120},
              borders: {top: border, bottom: border, left: border, right: border},
              shading: isHeader
                ? {type: docx.ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto'}
                : undefined,
              children:
                children.length > 0 ? children : [new docx.Paragraph({})],
            });
          }),
        }),
    ),
  });
}

interface DocxContext {
  style?: InlineStyle;
  spacing?: {before?: number; after: number};
  /** Indent in twips, which grows inside lists and quotes. */
  left?: number;
  inQuote?: boolean;
  listLevel?: number;
}

function buildDocxBlocks(
  docx: typeof DocxModule,
  blocks: HtmlElement[],
  images?: Map<string, DocxImageAsset>,
  context: DocxContext = {},
): Array<Paragraph | Table> {
  const {style = {}, left = 0, inQuote = false, listLevel = 0} = context;
  const spacing = context.spacing ?? {after: 120};
  const indent = left ? {left} : undefined;
  const runs = (nodes: HtmlNode[], extra?: InlineStyle) =>
    buildDocxRuns(docx, nodes, {...style, ...extra}, images);
  const line = (size: number, color: string) => ({
    style: docx.BorderStyle.SINGLE,
    size,
    color,
  });
  const quoteLook = inQuote
    ? {
        shading: {type: docx.ShadingType.CLEAR, fill: 'F8FAFC', color: 'auto'},
        border: {left: line(12, '94A3B8')},
      }
    : {};

  return blocks.flatMap((block): Array<Paragraph | Table> => {
    switch (block.tag) {
      case 'hr':
        return [
          new docx.Paragraph({
            spacing: {before: 120, after: 120},
            border: {bottom: line(6, 'CBD5E1')},
          }),
        ];
      case 'img':
        return [
          new docx.Paragraph({
            indent,
            spacing: {before: 100, after: 140},
            children: [buildDocxImageRun(docx, block, images)],
          }),
        ];
      case 'pre':
        return [
          new docx.Paragraph({
            spacing: {before: 100, after: 140},
            indent: {left: left + 180, right: 180},
            shading: {type: docx.ShadingType.CLEAR, fill: 'F8FAFC', color: 'auto'},
            border: {
              top: line(4, 'E2E8F0'),
              bottom: line(4, 'E2E8F0'),
              left: line(4, 'E2E8F0'),
              right: line(4, 'E2E8F0'),
            },
            children: textOf(block.children)
              .replace(/\n$/, '')
              .split('\n')
              .map(
                (text, i) =>
                  new docx.TextRun({
                    text,
                    break: i > 0 ? 1 : undefined,
                    font: MONO_FONT,
                    size: 19,
                    color: '0F172A',
                  }),
              ),
          }),
        ];
      case 'blockquote':
        return buildDocxBlocks(docx, toBlocks(block.children), images, {
          ...context,
          style: {...style, italics: true, color: '334155'},
          left: left + 360,
          inQuote: true,
        });
      case 'table': {
        const table = buildDocxTable(docx, block, images);
        if (!table) return [];
        return [table, new docx.Paragraph({spacing: {after: 100}})];
      }
      case 'ul':
      case 'ol':
        return listItems(block).flatMap(({checked, number, blocks: children}) => {
          const marker =
            checked !== null
              ? checked
                ? '☑ '
                : '☐ '
              : block.tag === 'ol'
                ? `${number}. `
                : '';
          const hasOwnText =
            children.length > 0 && /^(p|h[1-6])$/.test(children[0].tag);
          const own = hasOwnText ? runs(children[0].children) : [];
          const inner = {
            ...context,
            left: left + 360,
            listLevel: listLevel + 1,
            spacing: {after: 80},
          };
          return [
            new docx.Paragraph({
              ...quoteLook,
              // Word's built-in bullets have nine levels
              bullet: marker ? undefined : {level: Math.min(listLevel, 8)},
              indent: {left: left + 360, hanging: 240},
              spacing: {after: 80},
              children: marker
                ? [new docx.TextRun({text: marker, font: UNICODE_FONT}), ...own]
                : own,
            }),
            ...buildDocxBlocks(
              docx,
              hasOwnText ? children.slice(1) : children,
              images,
              inner,
            ),
          ];
        });
      default: {
        const level = Number(/^h([1-6])$/.exec(block.tag)?.[1] ?? 0);
        if (level) {
          const {HEADING_1, HEADING_2, HEADING_3, HEADING_4} = docx.HeadingLevel;
          return [
            new docx.Paragraph({
              ...quoteLook,
              heading:
                [HEADING_1, HEADING_2, HEADING_3][level - 1] ?? HEADING_4,
              indent,
              spacing: {
                before: [220, 180, 140][level - 1] ?? 120,
                after: [100, 80][level - 1] ?? 60,
              },
              children: runs(block.children, {bold: true}),
            }),
          ];
        }
        return [
          new docx.Paragraph({
            ...quoteLook,
            indent,
            spacing,
            children: runs(block.children),
          }),
        ];
      }
    }
  });
}

export function buildDocxDocument(
  docx: typeof DocxModule,
  sections: HtmlExportSection[],
  options?: Partial<ExportOptions>,
  docxImagesById?: Map<string, DocxImageAsset>,
): InstanceType<typeof docx.Document> {
  const opts = resolveExportOptions(options);
  const children: Array<Paragraph | Table> = [];

  sections.forEach((sec, idx) => {
    if (idx > 0) {
      if (opts.pageBreakBetweenNotes) {
        children.push(new docx.Paragraph({children: [new docx.PageBreak()]}));
      } else {
        children.push(
          new docx.Paragraph({spacing: {before: 240, after: 120}, children: []}),
        );
      }
    }

    const title = sec.title || 'Untitled Note';
    const dateStr = new Date(sec.updatedAt).toLocaleString();
    const meta = sec.notebookName
      ? `${sec.notebookName} · Updated ${dateStr}`
      : `Updated ${dateStr}`;

    const dividerBorder = opts.includeDivider
      ? {
          bottom: {style: docx.BorderStyle.SINGLE, size: 6, color: 'E2E8F0'},
        }
      : undefined;

    if (opts.includeMeta) {
      children.push(
        new docx.Paragraph({
          heading: docx.HeadingLevel.TITLE,
          spacing: {after: 60},
          children: [
            new docx.TextRun({
              text: title,
              bold: true,
              font: UNICODE_FONT,
              color: '0F172A',
            }),
          ],
        }),
      );

      children.push(
        new docx.Paragraph({
          spacing: {after: 200},
          ...(dividerBorder ? {border: dividerBorder} : {}),
          children: [
            new docx.TextRun({
              text: meta,
              size: 19,
              font: UNICODE_FONT,
              color: '64748B',
            }),
          ],
        }),
      );
    } else {
      children.push(
        new docx.Paragraph({
          heading: docx.HeadingLevel.TITLE,
          spacing: {after: 180},
          ...(dividerBorder ? {border: dividerBorder} : {}),
          children: [
            new docx.TextRun({
              text: title,
              bold: true,
              font: UNICODE_FONT,
              color: '0F172A',
            }),
          ],
        }),
      );
    }

    children.push(
      ...buildDocxBlocks(
        docx,
        toBlocks(parseHtml(sec.contentHtml || '')),
        docxImagesById,
      ),
    );
  });

  return new docx.Document({
    styles: {
      default: {
        document: {
          run: {
            font: UNICODE_FONT,
            size: 22,
            color: '111827',
          },
          paragraph: {
            spacing: {line: 276},
          },
        },
      },
    },
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });
}

async function convertStoredImageForDocx(
  img: StoredImage,
): Promise<DocxImageAsset | null> {
  const mime = img.mimeType.toLowerCase();
  if (mime === 'image/png') {
    return {
      type: 'png',
      bytes: storedImageToBytes(img),
      width: img.width,
      height: img.height,
    };
  }
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return {
      type: 'jpg',
      bytes: storedImageToBytes(img),
      width: img.width,
      height: img.height,
    };
  }
  if (mime === 'image/gif') {
    return {
      type: 'gif',
      bytes: storedImageToBytes(img),
      width: img.width,
      height: img.height,
    };
  }

  // Convert WebP or other browser-supported raster image to PNG for Word docx compatibility
  const dataUrl = storedImageToDataUrl(img);
  const el = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to decode image for DOCX.'));
    image.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.width || el.naturalWidth || 1;
  canvas.height = img.height || el.naturalHeight || 1;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png'),
    );
    if (!pngBlob) return null;
    return {
      type: 'png',
      bytes: new Uint8Array(await pngBlob.arrayBuffer()),
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function generateDocxBlob(
  sections: HtmlExportSection[],
  options?: Partial<ExportOptions>,
  getImage?: (imageId: string) => Promise<StoredImage | null>,
): Promise<Blob> {
  const docxImagesById = new Map<string, DocxImageAsset>();
  if (getImage) {
    const collected = new Map<string, StoredImage>();
    for (const sec of sections) {
      const res = await resolveNoteImages(sec.contentHtml, getImage, 'dataUrl');
      for (const [id, img] of res.imagesById.entries()) {
        collected.set(id, img);
      }
    }
    for (const [id, img] of collected.entries()) {
      const converted = await convertStoredImageForDocx(img);
      if (converted) {
        docxImagesById.set(id, converted);
      }
    }
  }

  const docx = await import('docx');
  const doc = buildDocxDocument(docx, sections, options, docxImagesById);
  return docx.Packer.toBlob(doc);
}

export async function exportToDocx(
  filename: string,
  sections: HtmlExportSection[],
  options?: Partial<ExportOptions>,
  getImage?: (imageId: string) => Promise<StoredImage | null>,
): Promise<void> {
  const blob = await generateDocxBlob(sections, options, getImage);
  downloadBlobFile(filename, blob);
}

export interface ZipExportProgress {
  current: number;
  total: number;
  currentTitle: string;
}

export async function exportNotebookToZip({
  filename,
  sections,
  innerFormat,
  options,
  getImage,
  onProgress,
}: {
  filename: string;
  sections: HtmlExportSection[];
  innerFormat: ZipInnerFormat;
  options?: Partial<ExportOptions>;
  getImage?: (imageId: string) => Promise<StoredImage | null>;
  onProgress?: (progress: ZipExportProgress) => void;
}): Promise<void> {
  const {default: JSZip} = await import('jszip');
  const zip = new JSZip();
  const entryNames = buildArchiveNoteFilenames(sections, innerFormat);
  const singleOpts: ExportOptions = {
    ...resolveExportOptions(options),
    pageBreakBetweenNotes: false,
  };

  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    const entryName = entryNames[i];
    const noteTitle = sec.title || 'Untitled Note';
    onProgress?.({
      current: i + 1,
      total: sections.length,
      currentTitle: noteTitle,
    });

    if (innerFormat === 'md') {
      zip.file(entryName, buildMarkdownExport([sec], singleOpts));
    } else if (innerFormat === 'txt') {
      zip.file(entryName, buildPlainTextExport([sec], singleOpts));
    } else if (innerFormat === 'rtf') {
      zip.file(entryName, htmlToRtf([sec], noteTitle, singleOpts));
    } else if (innerFormat === 'html') {
      let resolvedHtml = sec.contentHtml;
      if (getImage) {
        const res = await resolveNoteImages(
          sec.contentHtml,
          getImage,
          'dataUrl',
        );
        resolvedHtml = res.html;
      }
      zip.file(
        entryName,
        buildStandaloneHtml(
          noteTitle,
          [{...sec, contentHtml: renderMathForHtmlFile(resolvedHtml)}],
          singleOpts,
        ),
      );
    } else if (innerFormat === 'docx') {
      const docxBlob = await generateDocxBlob([sec], singleOpts, getImage);
      const buffer = await docxBlob.arrayBuffer();
      zip.file(entryName, buffer);
    }

    // Yield so the progress bar can paint
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: {level: 6},
  });
  downloadBlobFile(filename, zipBlob);
}

const PDF_SCALE = 2;
const PDF_PAGES_PER_CANVAS = 4;

const PDF_SCOPED_CSS = `
#localnote-pdf-render-root,
#localnote-pdf-render-root * {
  box-sizing: border-box;
  border-color: #cbd5e1;
  outline-color: #111827;
  text-decoration-color: #111827;
  box-shadow: none;
  text-shadow: none;
}
#localnote-pdf-render-root {
  width: 794px;
  padding: 44px 52px;
  background-color: #ffffff;
  color: #111827;
  font-family: system-ui, -apple-system, "Segoe UI", "Cambria Math", "Noto Sans", sans-serif;
  font-size: 14px;
  line-height: 1.65;
}
#localnote-pdf-render-root .pdf-header {
  margin-bottom: 14px;
}
#localnote-pdf-render-root .pdf-header.with-divider {
  margin-bottom: 18px;
  padding-bottom: 10px;
  border-bottom: 1px solid #e5e7eb;
}
#localnote-pdf-render-root .pdf-section-gap {
  height: 28px;
}
#localnote-pdf-render-root .pdf-title {
  margin: 0 0 4px 0;
  font-size: 24px;
  line-height: 1.25;
  font-weight: 700;
  color: #111827;
}
#localnote-pdf-render-root .pdf-meta {
  margin: 0;
  font-size: 12px;
  color: #4b5563;
}
#localnote-pdf-render-root .pdf-body h1 {
  margin: 18px 0 8px 0;
  font-size: 20px;
  font-weight: 700;
  line-height: 1.3;
  color: #111827;
}
#localnote-pdf-render-root .pdf-body h2 {
  margin: 16px 0 6px 0;
  font-size: 17px;
  font-weight: 600;
  line-height: 1.35;
  color: #111827;
}
#localnote-pdf-render-root .pdf-body h3 {
  margin: 14px 0 4px 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
  color: #111827;
}
#localnote-pdf-render-root .pdf-body p {
  margin: 7px 0;
  color: #111827;
}
#localnote-pdf-render-root .pdf-body img {
  max-width: 100%;
  /* A phone screenshot has to fit on one page */
  max-height: 1000px;
  width: auto;
  height: auto;
  border-radius: 6px;
  margin: 8px 0;
  display: block;
}
#localnote-pdf-render-root .pdf-body strong,
#localnote-pdf-render-root .pdf-body b {
  font-weight: 700;
}
#localnote-pdf-render-root .pdf-body em,
#localnote-pdf-render-root .pdf-body i {
  font-style: italic;
}
#localnote-pdf-render-root .pdf-body u {
  text-decoration: underline;
}
#localnote-pdf-render-root .pdf-body sub,
#localnote-pdf-render-root .pdf-body sup {
  font-size: 0.75em;
  line-height: 0;
  position: relative;
  vertical-align: baseline;
}
#localnote-pdf-render-root .pdf-body sup { top: -0.45em; }
#localnote-pdf-render-root .pdf-body sub { bottom: -0.25em; }
#localnote-pdf-render-root .pdf-body code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  background-color: #f3f4f6;
  color: #111827;
  padding: 1px 5px;
  border-radius: 3px;
  font-size: 12.5px;
}
#localnote-pdf-render-root .pdf-body pre {
  background-color: #f9fafb;
  color: #111827;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  padding: 10px 12px;
  margin: 10px 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12.5px;
  white-space: pre-wrap;
  word-break: break-word;
}
#localnote-pdf-render-root .pdf-body pre code {
  background-color: transparent;
  padding: 0;
}
#localnote-pdf-render-root .pdf-body blockquote {
  margin: 12px 0;
  padding: 8px 14px;
  border-left: 3px solid #9ca3af;
  background-color: #f9fafb;
  color: #374151;
}
#localnote-pdf-render-root .pdf-body ul {
  margin: 6px 0;
  padding-left: 22px;
  list-style-type: disc;
}
#localnote-pdf-render-root .pdf-body ol {
  margin: 6px 0;
  padding-left: 22px;
  list-style-type: decimal;
}
#localnote-pdf-render-root .pdf-body ul[data-type="taskList"] {
  list-style: none;
  padding-left: 4px;
}
#localnote-pdf-render-root .pdf-body ul[data-type="taskList"] li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 4px 0;
}
#localnote-pdf-render-root .pdf-body ul[data-type="taskList"] li > div > p {
  margin: 0;
}
#localnote-pdf-render-root .pdf-body .pdf-task-box {
  display: inline-block;
  width: 16px;
  flex-shrink: 0;
  font-size: 14px;
  line-height: 1.5;
  color: #111827;
}
#localnote-pdf-render-root .pdf-body table {
  border-collapse: collapse;
  width: 100%;
  margin: 12px 0;
}
#localnote-pdf-render-root .pdf-body th,
#localnote-pdf-render-root .pdf-body td {
  border: 1px solid #e5e7eb;
  padding: 7px 10px;
  text-align: left;
  vertical-align: top;
  color: #111827;
  background-color: #ffffff;
}
#localnote-pdf-render-root .pdf-body th {
  background-color: #f3f4f6;
  font-weight: 600;
}
#localnote-pdf-render-root .pdf-body summary {
  display: block;
  margin: 7px 0;
  font-weight: 600;
}
/* html2canvas measures fonts with this image; as a block it puts underlines in the wrong place */
body > div > img[width="1"][height="1"] {
  display: inline !important;
}
#localnote-pdf-render-root .pdf-body hr {
  border: 0;
  border-top: 1px solid #e5e7eb;
  margin: 16px 0;
}
`;

function normalizeTaskCheckboxesForPdf(container: HTMLElement): void {
  const taskItems = container.querySelectorAll('li[data-type="taskItem"]');
  for (const li of Array.from(taskItems)) {
    const label = li.querySelector(':scope > label');
    const checkbox = li.querySelector('input[type="checkbox"]');
    const isChecked =
      li.getAttribute('data-checked') === 'true' ||
      Boolean(
        checkbox &&
          (checkbox.hasAttribute('checked') ||
            (checkbox as HTMLInputElement).checked),
      );

    const glyphSpan = document.createElement('span');
    glyphSpan.className = 'pdf-task-box';
    glyphSpan.textContent = isChecked ? '☑' : '☐';

    if (label) {
      label.replaceWith(glyphSpan);
    } else if (checkbox) {
      checkbox.replaceWith(glyphSpan);
    }
  }
}

async function waitForImagesInContainer(container: HTMLElement): Promise<void> {
  const imgs = Array.from(container.querySelectorAll('img'));
  await Promise.all(
    imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        img.addEventListener('load', () => resolve(), {once: true});
        img.addEventListener('error', () => resolve(), {once: true});
      });
    }),
  );
}

function renderPdfSectionHtml(
  sec: HtmlExportSection,
  opts: ExportOptions,
): string {
  const safeTitle = escapeHtml(sec.title || 'Untitled Note');
  const dateStr = escapeHtml(new Date(sec.updatedAt).toLocaleString());
  const meta = sec.notebookName
    ? `${escapeHtml(sec.notebookName)} &middot; Updated ${dateStr}`
    : `Updated ${dateStr}`;
  const headerClass = opts.includeDivider ? 'pdf-header with-divider' : 'pdf-header';
  const metaHtml = opts.includeMeta ? `<p class="pdf-meta">${meta}</p>` : '';
  return `
    <article class="pdf-section">
      <header class="${headerClass}">
        <h1 class="pdf-title">${safeTitle}</h1>
        ${metaHtml}
      </header>
      <div class="pdf-body">${sanitizeHtmlForPreview(sec.contentHtml) || '<p></p>'}</div>
    </article>
  `;
}

export interface VerticalBox {
  top: number;
  bottom: number;
}

/**
 * Where each page starts, so that no line of text or picture is cut in two.
 * Something taller than half a page may still be cut, or pages would stay empty.
 */
export function choosePageStarts(
  boxes: VerticalBox[],
  totalHeight: number,
  pageHeight: number,
): number[] {
  const starts = [0];
  for (;;) {
    const start = starts[starts.length - 1];
    const limit = start + pageHeight;
    if (limit >= totalHeight) return starts;
    let end = limit;
    for (let moved = true; moved; ) {
      moved = false;
      for (const {top, bottom} of boxes) {
        if (top < end && bottom > end && top > start + pageHeight / 2) {
          end = top;
          moved = true;
        }
      }
    }
    starts.push(end);
  }
}

function measureUnbreakableBoxes(container: HTMLElement): VerticalBox[] {
  const offset = container.getBoundingClientRect().top;
  const boxes: VerticalBox[] = [];
  const add = (rect: DOMRect, extraBelow = 0) =>
    boxes.push({
      // Rounded inwards, or table rows that touch would count as overlapping
      top: Math.ceil(rect.top - offset),
      bottom: Math.floor(rect.bottom - offset) + extraBelow,
    });

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    range.selectNodeContents(walker.currentNode);
    // One rectangle for each line of text
    for (const rect of Array.from(range.getClientRects())) add(rect);
  }
  for (const el of Array.from(
    container.querySelectorAll('img, tr, .ln-math-equation'),
  )) {
    add(el.getBoundingClientRect());
  }
  // A heading should not be the last thing on a page
  for (const el of Array.from(container.querySelectorAll('h1, h2, h3'))) {
    add(el.getBoundingClientRect(), 40);
  }
  return boxes;
}

/** Keeps column widths when rows are removed, so that long tables can be drawn in parts. */
function makeTablesSplittable(container: HTMLElement): void {
  const tables = container.querySelectorAll<HTMLTableElement>('.pdf-body > table');
  for (const table of Array.from(tables)) {
    if (table.querySelector('[colspan]:not([colspan="1"]), [rowspan]:not([rowspan="1"])')) {
      continue;
    }
    const widths = Array.from(table.rows[0]?.cells ?? [], (cell) => cell.offsetWidth);
    table.querySelector('colgroup')?.remove();
    const columns = document.createElement('colgroup');
    for (const width of widths) {
      const column = document.createElement('col');
      column.style.width = `${width}px`;
      columns.append(column);
    }
    table.prepend(columns);
    table.style.tableLayout = 'fixed';
    table.dataset.splittable = '';
  }
}

/**
 * Removes the blocks outside the pages being drawn, because html2canvas reads
 * every word of the note again for each canvas. What is left keeps its place.
 */
function keepOnlyVisibleBlocks(
  container: HTMLElement,
  clone: HTMLElement,
  from: number,
  to: number,
): void {
  const selector =
    '.pdf-header, .pdf-body > :not([data-splittable]), .pdf-body > [data-splittable] tr';
  const offset = container.getBoundingClientRect().top;
  const cloned = Array.from(clone.querySelectorAll(selector));
  let firstKept: {block: Element; top: number} | null = null;
  Array.from(container.querySelectorAll(selector)).forEach((block, i) => {
    const rect = block.getBoundingClientRect();
    if (rect.bottom - offset < from || rect.top - offset > to) {
      cloned[i].remove();
    } else {
      firstKept ??= {block: cloned[i], top: rect.top - offset};
    }
  });
  const kept = firstKept as {block: Element; top: number} | null;
  if (!kept) return;
  const spacer = clone.ownerDocument.createElement('div');
  kept.block.closest('.pdf-header, .pdf-body > *')?.before(spacer);
  const currentTop = () =>
    kept.block.getBoundingClientRect().top - clone.getBoundingClientRect().top;
  const height = kept.top - currentTop();
  spacer.style.height = `${height}px`;
  // Margins that no longer touch can move it a little
  spacer.style.height = `${height + kept.top - currentTop()}px`;
}

export async function exportToPdf(
  filename: string,
  sections: HtmlExportSection[],
  options?: Partial<ExportOptions>,
  getImage?: (imageId: string) => Promise<StoredImage | null>,
): Promise<void> {
  const opts = resolveExportOptions(options);
  const resolvedSections = getImage
    ? await Promise.all(
        sections.map(async (sec) => {
          const res = await resolveNoteImages(
            sec.contentHtml,
            getImage,
            'dataUrl',
          );
          return {...sec, contentHtml: res.html};
        }),
      )
    : sections;

  const [{default: html2canvas}, {jsPDF}] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
  ]);

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidthMm = 210;
  const pageHeightMm = 297;
  const marginMm = 10;
  const contentWidthMm = pageWidthMm - marginMm * 2;
  const contentHeightMm = pageHeightMm - marginMm * 2;

  const container = document.createElement('div');
  container.id = 'localnote-pdf-render-root';
  container.style.position = 'fixed';
  container.style.left = '-100000px';
  container.style.top = '0';
  container.style.zIndex = '-9999';
  container.style.backgroundColor = '#ffffff';
  container.style.color = '#111827';
  container.style.width = '794px';
  container.style.pointerEvents = 'none';

  document.body.appendChild(container);

  let isFirstPdfPage = true;
  const renderGroups: HtmlExportSection[][] = opts.pageBreakBetweenNotes
    ? resolvedSections.map((s) => [s])
    : [resolvedSections];

  try {
    for (const group of renderGroups) {
      const groupHtml = group
        .map((sec) => renderPdfSectionHtml(sec, opts))
        .join('<div class="pdf-section-gap"></div>');

      const hasEquations = groupHtml.includes('data-math-equation');
      const katexCss = hasEquations ? collectKatexCssFromDocument() : '';
      container.innerHTML = `
        <style data-localnote-pdf-style="true">
          ${PDF_SCOPED_CSS}
          #localnote-pdf-render-root .ln-math-equation { display: inline-block; vertical-align: middle; }
          #localnote-pdf-render-root .ln-math-equation.ln-math-block { display: block; width: 100%; text-align: center; margin: 10px 0; }
          #localnote-pdf-render-root .ln-math-equation .katex { color: #111827; font-size: 1.05em; }
          #localnote-pdf-render-root .ln-math-equation .katex-display { margin: 0; }
          ${katexCss}
        </style>
        ${groupHtml}
      `;

      if (hasEquations) {
        renderMathEquationsInContainer(container, {output: 'html'});
      }
      for (const details of Array.from(container.querySelectorAll('details'))) {
        details.open = true;
      }
      normalizeTaskCheckboxesForPdf(container);
      await waitForImagesInContainer(container);
      makeTablesSplittable(container);

      const totalHeight = Math.ceil(container.getBoundingClientRect().height);
      const pxPerMm = container.offsetWidth / contentWidthMm;
      const pageHeight = Math.floor(contentHeightMm * pxPerMm);
      const pageStarts = choosePageStarts(
        measureUnbreakableBoxes(container),
        totalHeight,
        pageHeight,
      );

      // Browsers return a blank canvas above a maximum size, so draw a few pages at a time
      for (let first = 0; first < pageStarts.length; first += PDF_PAGES_PER_CANVAS) {
        const chunkStarts = pageStarts.slice(first, first + PDF_PAGES_PER_CANVAS);
        const chunkEnd = pageStarts[first + PDF_PAGES_PER_CANVAS] ?? totalHeight;
        const canvas = await html2canvas(container, {
          backgroundColor: '#ffffff',
          scale: PDF_SCALE,
          y: chunkStarts[0],
          height: chunkEnd - chunkStarts[0],
          useCORS: false,
          logging: false,
          onclone: (clonedDoc, clone) => {
            const styles = clonedDoc.querySelectorAll(
              'style:not([data-localnote-pdf-style="true"]), link[rel="stylesheet"]',
            );
            for (const node of Array.from(styles)) {
              node.remove();
            }
            clonedDoc.documentElement.classList.remove('dark');
            clonedDoc.body.style.backgroundColor = '#ffffff';
            clonedDoc.body.style.color = '#111827';
            clonedDoc.body.style.margin = '0';
            keepOnlyVisibleBlocks(container, clone, chunkStarts[0], chunkEnd);
          },
        });

        chunkStarts.forEach((start, i) => {
          const height = (chunkStarts[i + 1] ?? chunkEnd) - start;
          const pageCanvas = document.createElement('canvas');
          pageCanvas.width = canvas.width;
          pageCanvas.height = Math.max(1, height * PDF_SCALE);
          const ctx = pageCanvas.getContext('2d');
          if (!ctx) throw new Error('This browser could not draw the PDF.');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          ctx.drawImage(canvas, 0, -(start - chunkStarts[0]) * PDF_SCALE);

          if (!isFirstPdfPage) pdf.addPage();
          isFirstPdfPage = false;
          pdf.addImage(
            // jsPDF compresses a PNG again, which takes about a second a page
            pageCanvas.toDataURL('image/jpeg', 0.85),
            'JPEG',
            marginMm,
            marginMm,
            contentWidthMm,
            height / pxPerMm,
            undefined,
            'FAST',
          );
          pageCanvas.width = 0;
        });
        canvas.width = 0;
      }
    }

    const pdfBlob = pdf.output('blob');
    downloadBlobFile(filename, pdfBlob);
  } finally {
    container.innerHTML = '';
    container.remove();
  }
}
