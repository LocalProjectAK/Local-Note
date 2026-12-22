import type * as DocxModule from 'docx';
import type {ImageRun, Paragraph, Table, TextRun} from 'docx';
import type {StoredImage} from '../types/notebook';
import {
  buildMarkdownExport,
  buildPlainTextExport,
  buildStandaloneHtml,
  downloadBlobFile,
  escapeHtml,
  htmlToRtf,
  resolveExportOptions,
  type ExportOptions,
  type HtmlExportSection,
} from './exportUtils';
import {
  parseLocalImageId,
  resolveNoteImages,
  storedImageToBytes,
  storedImageToDataUrl,
} from './imageUtils';
import {
  collectKatexCssFromDocument,
  renderMathEquationsInContainer,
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
  el: Element,
  docxImagesById?: Map<string, DocxImageAsset>,
): ImageRun | TextRun {
  const imageId =
    el.getAttribute('data-image-id')?.trim() ||
    parseLocalImageId(el.getAttribute('src')) ||
    '';
  const asset = imageId ? docxImagesById?.get(imageId) : undefined;
  if (asset) {
    const dims = scaleForDocx(asset.width, asset.height);
    return new docx.ImageRun({
      type: asset.type,
      data: asset.bytes,
      transformation: {
        width: dims.width,
        height: dims.height,
      },
    });
  }
  const alt = el.getAttribute('alt')?.trim();
  return new docx.TextRun({
    text: alt ? `[Image: ${alt}]` : '[Image]',
    italics: true,
    color: '64748B',
    font: UNICODE_FONT,
  });
}

function collectInlineRuns(
  docx: typeof DocxModule,
  node: Node,
  style: InlineStyle = {},
  docxImagesById?: Map<string, DocxImageAsset>,
): Array<TextRun | ImageRun> {
  if (node.nodeType === 3) {
    const raw = node.textContent ?? '';
    if (!raw) return [];
    const text = raw.replace(/\r?\n/g, ' ');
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
      }),
    ];
  }

  if (node.nodeType !== 1) return [];
  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') {
    return [new docx.TextRun({break: 1})];
  }
  if (tag === 'img') {
    return [buildDocxImageRun(docx, el, docxImagesById)];
  }
  if (tag === 'label' || tag === 'input') {
    return [];
  }

  const nextStyle: InlineStyle = {...style};
  if (tag === 'strong' || tag === 'b') nextStyle.bold = true;
  else if (tag === 'em' || tag === 'i') nextStyle.italics = true;
  else if (tag === 'u') nextStyle.underline = true;
  else if (tag === 's' || tag === 'del' || tag === 'strike') nextStyle.strike = true;
  else if (tag === 'sub') {
    nextStyle.subScript = true;
    nextStyle.superScript = false;
  } else if (tag === 'sup') {
    nextStyle.superScript = true;
    nextStyle.subScript = false;
  } else if (tag === 'code') {
    nextStyle.code = true;
  }

  const runs: Array<TextRun | ImageRun> = [];
  for (const child of Array.from(el.childNodes)) {
    runs.push(...collectInlineRuns(docx, child, nextStyle, docxImagesById));
  }
  return runs;
}

function buildListParagraphs(
  docx: typeof DocxModule,
  listEl: Element,
  ordered: boolean,
  level = 0,
  docxImagesById?: Map<string, DocxImageAsset>,
): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  let index = 0;

  for (const child of Array.from(listEl.children)) {
    if (child.tagName.toLowerCase() !== 'li') continue;
    index++;

    const isTask =
      child.getAttribute('data-type') === 'taskItem' ||
      Boolean(
        child.querySelector(
          ':scope > label input[type="checkbox"], :scope > input[type="checkbox"]',
        ),
      );
    const checkboxEl = child.querySelector('input[type="checkbox"]');
    const isChecked =
      child.getAttribute('data-checked') === 'true' ||
      Boolean(
        checkboxEl &&
          (checkboxEl.hasAttribute('checked') ||
            (checkboxEl as HTMLInputElement).checked),
      );

    const ownRuns: Array<TextRun | ImageRun> = [];
    const nestedLists: Element[] = [];

    for (const liChild of Array.from(child.childNodes)) {
      if (liChild.nodeType === 1) {
        const childTag = (liChild as Element).tagName.toLowerCase();
        if (childTag === 'ul' || childTag === 'ol') {
          nestedLists.push(liChild as Element);
          continue;
        }
        if (childTag === 'label') {
          continue;
        }
        if (childTag === 'div' || childTag === 'p') {
          for (const innerNode of Array.from(liChild.childNodes)) {
            if (
              innerNode.nodeType === 1 &&
              ['ul', 'ol'].includes((innerNode as Element).tagName.toLowerCase())
            ) {
              nestedLists.push(innerNode as Element);
            } else {
              ownRuns.push(
                ...collectInlineRuns(docx, innerNode, {}, docxImagesById),
              );
            }
          }
          continue;
        }
      }
      ownRuns.push(...collectInlineRuns(docx, liChild, {}, docxImagesById));
    }

    if (isTask) {
      paragraphs.push(
        new docx.Paragraph({
          indent: {left: 360 * (level + 1), hanging: 240},
          spacing: {after: 80},
          children: [
            new docx.TextRun({
              text: isChecked ? '☑ ' : '☐ ',
              font: UNICODE_FONT,
            }),
            ...ownRuns,
          ],
        }),
      );
    } else if (ordered) {
      paragraphs.push(
        new docx.Paragraph({
          indent: {left: 360 * (level + 1), hanging: 240},
          spacing: {after: 80},
          children: [
            new docx.TextRun({
              text: `${index}. `,
              font: UNICODE_FONT,
            }),
            ...ownRuns,
          ],
        }),
      );
    } else {
      paragraphs.push(
        new docx.Paragraph({
          bullet: {level},
          spacing: {after: 80},
          children: ownRuns.length > 0 ? ownRuns : [new docx.TextRun('')],
        }),
      );
    }

    for (const nested of nestedLists) {
      paragraphs.push(
        ...buildListParagraphs(
          docx,
          nested,
          nested.tagName.toLowerCase() === 'ol',
          level + 1,
          docxImagesById,
        ),
      );
    }
  }

  return paragraphs;
}

function buildDocxTable(
  docx: typeof DocxModule,
  tableEl: Element,
  docxImagesById?: Map<string, DocxImageAsset>,
): Table | null {
  const trList = Array.from(tableEl.querySelectorAll('tr'));
  if (trList.length === 0) return null;

  const borderDef = {
    style: docx.BorderStyle.SINGLE,
    size: 4,
    color: 'CBD5E1',
  };

  const rows: InstanceType<typeof docx.TableRow>[] = [];
  for (const tr of trList) {
    const cellEls = Array.from(tr.children).filter((el) => {
      const t = el.tagName.toLowerCase();
      return t === 'th' || t === 'td';
    });
    if (cellEls.length === 0) continue;

    const cells = cellEls.map((cellEl) => {
      const isHeader = cellEl.tagName.toLowerCase() === 'th';
      const cellParagraphs: Paragraph[] = [];
      const blockChildren = Array.from(cellEl.children).filter((c) =>
        ['p', 'div', 'ul', 'ol'].includes(c.tagName.toLowerCase()),
      );

      if (blockChildren.length > 0) {
        for (const block of blockChildren) {
          const bTag = block.tagName.toLowerCase();
          if (bTag === 'ul' || bTag === 'ol') {
            cellParagraphs.push(
              ...buildListParagraphs(docx, block, bTag === 'ol', 0, docxImagesById),
            );
          } else {
            const runs = collectInlineRuns(
              docx,
              block,
              isHeader ? {bold: true} : {},
              docxImagesById,
            );
            cellParagraphs.push(
              new docx.Paragraph({
                spacing: {before: 20, after: 20},
                children: runs.length > 0 ? runs : [new docx.TextRun('')],
              }),
            );
          }
        }
      } else {
        const runs = collectInlineRuns(
          docx,
          cellEl,
          isHeader ? {bold: true} : {},
          docxImagesById,
        );
        cellParagraphs.push(
          new docx.Paragraph({
            spacing: {before: 20, after: 20},
            children: runs.length > 0 ? runs : [new docx.TextRun('')],
          }),
        );
      }

      return new docx.TableCell({
        margins: {top: 90, bottom: 90, left: 120, right: 120},
        borders: {
          top: borderDef,
          bottom: borderDef,
          left: borderDef,
          right: borderDef,
        },
        shading: isHeader
          ? {type: docx.ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto'}
          : undefined,
        children:
          cellParagraphs.length > 0
            ? cellParagraphs
            : [new docx.Paragraph({children: [new docx.TextRun('')]})],
      });
    });

    rows.push(
      new docx.TableRow({
        children: cells,
        tableHeader: cellEls.every((c) => c.tagName.toLowerCase() === 'th'),
      }),
    );
  }

  if (rows.length === 0) return null;

  return new docx.Table({
    width: {size: 100, type: docx.WidthType.PERCENTAGE},
    rows,
  });
}

function buildBlocksFromElement(
  docx: typeof DocxModule,
  container: Element,
  docxImagesById?: Map<string, DocxImageAsset>,
): Array<Paragraph | Table> {
  const blocks: Array<Paragraph | Table> = [];

  for (const node of Array.from(container.childNodes)) {
    if (node.nodeType === 3) {
      const txt = (node.textContent ?? '').trim();
      if (txt) {
        blocks.push(
          new docx.Paragraph({
            spacing: {after: 120},
            children: [new docx.TextRun({text: txt, font: UNICODE_FONT})],
          }),
        );
      }
      continue;
    }

    if (node.nodeType !== 1) continue;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (tag === 'img') {
      blocks.push(
        new docx.Paragraph({
          spacing: {before: 100, after: 140},
          children: [buildDocxImageRun(docx, el, docxImagesById)],
        }),
      );
    } else if (tag === 'h1') {
      blocks.push(
        new docx.Paragraph({
          heading: docx.HeadingLevel.HEADING_1,
          spacing: {before: 220, after: 100},
          children: collectInlineRuns(docx, el, {bold: true}, docxImagesById),
        }),
      );
    } else if (tag === 'h2') {
      blocks.push(
        new docx.Paragraph({
          heading: docx.HeadingLevel.HEADING_2,
          spacing: {before: 180, after: 80},
          children: collectInlineRuns(docx, el, {bold: true}, docxImagesById),
        }),
      );
    } else if (tag === 'h3') {
      blocks.push(
        new docx.Paragraph({
          heading: docx.HeadingLevel.HEADING_3,
          spacing: {before: 140, after: 60},
          children: collectInlineRuns(docx, el, {bold: true}, docxImagesById),
        }),
      );
    } else if (/^h[4-6]$/.test(tag)) {
      blocks.push(
        new docx.Paragraph({
          heading: docx.HeadingLevel.HEADING_4,
          spacing: {before: 120, after: 60},
          children: collectInlineRuns(docx, el, {bold: true}, docxImagesById),
        }),
      );
    } else if (tag === 'hr') {
      blocks.push(
        new docx.Paragraph({
          spacing: {before: 120, after: 120},
          border: {
            bottom: {style: docx.BorderStyle.SINGLE, size: 6, color: 'CBD5E1'},
          },
          children: [],
        }),
      );
    } else if (tag === 'pre') {
      const codeLines = (el.textContent ?? '').replace(/\n$/, '').split('\n');
      const codeRuns: TextRun[] = [];
      codeLines.forEach((line, idx) => {
        if (idx > 0) codeRuns.push(new docx.TextRun({break: 1}));
        codeRuns.push(
          new docx.TextRun({
            text: line,
            font: MONO_FONT,
            size: 19,
            color: '0F172A',
          }),
        );
      });
      blocks.push(
        new docx.Paragraph({
          spacing: {before: 100, after: 140},
          indent: {left: 180, right: 180},
          shading: {type: docx.ShadingType.CLEAR, fill: 'F8FAFC', color: 'auto'},
          border: {
            top: {style: docx.BorderStyle.SINGLE, size: 4, color: 'E2E8F0'},
            bottom: {style: docx.BorderStyle.SINGLE, size: 4, color: 'E2E8F0'},
            left: {style: docx.BorderStyle.SINGLE, size: 4, color: 'E2E8F0'},
            right: {style: docx.BorderStyle.SINGLE, size: 4, color: 'E2E8F0'},
          },
          children:
            codeRuns.length > 0
              ? codeRuns
              : [new docx.TextRun({text: '', font: MONO_FONT})],
        }),
      );
    } else if (tag === 'blockquote') {
      const runs = collectInlineRuns(
        docx,
        el,
        {italics: true, color: '334155'},
        docxImagesById,
      );
      blocks.push(
        new docx.Paragraph({
          indent: {left: 360},
          spacing: {before: 100, after: 140},
          shading: {type: docx.ShadingType.CLEAR, fill: 'F8FAFC', color: 'auto'},
          border: {
            left: {style: docx.BorderStyle.SINGLE, size: 12, color: '94A3B8'},
          },
          children: runs.length > 0 ? runs : [new docx.TextRun('')],
        }),
      );
    } else if (tag === 'ul' || tag === 'ol') {
      blocks.push(
        ...buildListParagraphs(docx, el, tag === 'ol', 0, docxImagesById),
      );
    } else if (tag === 'table') {
      const table = buildDocxTable(docx, el, docxImagesById);
      if (table) {
        blocks.push(table);
        blocks.push(new docx.Paragraph({spacing: {after: 100}, children: []}));
      }
    } else if (tag === 'p') {
      const runs = collectInlineRuns(docx, el, {}, docxImagesById);
      blocks.push(
        new docx.Paragraph({
          spacing: {after: 120},
          children: runs.length > 0 ? runs : [new docx.TextRun('')],
        }),
      );
    } else {
      const hasBlockChild = Array.from(el.children).some((c) =>
        [
          'p',
          'h1',
          'h2',
          'h3',
          'h4',
          'h5',
          'h6',
          'ul',
          'ol',
          'table',
          'blockquote',
          'pre',
          'hr',
          'img',
        ].includes(c.tagName.toLowerCase()),
      );
      if (hasBlockChild) {
        blocks.push(...buildBlocksFromElement(docx, el, docxImagesById));
      } else {
        const runs = collectInlineRuns(docx, el, {}, docxImagesById);
        if (runs.length > 0) {
          blocks.push(new docx.Paragraph({spacing: {after: 120}, children: runs}));
        }
      }
    }
  }

  return blocks;
}

export function buildDocxDocument(
  docx: typeof DocxModule,
  sections: HtmlExportSection[],
  parseHtml: (html: string) => Document,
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

    const parsed = parseHtml(sec.contentHtml || '<p></p>');
    if (parsed?.body) {
      children.push(
        ...buildBlocksFromElement(docx, parsed.body, docxImagesById),
      );
    }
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
  const parser = new DOMParser();
  const doc = buildDocxDocument(
    docx,
    sections,
    (html) => parser.parseFromString(html, 'text/html'),
    options,
    docxImagesById,
  );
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
          [{...sec, contentHtml: resolvedHtml}],
          singleOpts,
        ),
      );
    } else if (innerFormat === 'docx') {
      const docxBlob = await generateDocxBlob([sec], singleOpts, getImage);
      const buffer = await docxBlob.arrayBuffer();
      zip.file(entryName, buffer);
    }

    // Yield to event loop so progress UI renders and intermediate buffers release on 8GB laptops
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: {level: 6},
  });
  downloadBlobFile(filename, zipBlob);
}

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
      <div class="pdf-body">${sec.contentHtml || '<p></p>'}</div>
    </article>
  `;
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
      normalizeTaskCheckboxesForPdf(container);
      await waitForImagesInContainer(container);

      const canvas = await html2canvas(container, {
        backgroundColor: '#ffffff',
        scale: 2,
        useCORS: false,
        logging: false,
        onclone: (clonedDoc) => {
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
        },
      });

      try {
        const pxPerMm = canvas.width / contentWidthMm;
        const pageSliceHeightPx = Math.max(
          1,
          Math.floor(contentHeightMm * pxPerMm),
        );

        let offsetPx = 0;
        while (
          offsetPx < canvas.height ||
          (offsetPx === 0 && canvas.height === 0)
        ) {
          if (!isFirstPdfPage) {
            pdf.addPage();
          }
          isFirstPdfPage = false;

          const sliceHeightPx = Math.min(
            pageSliceHeightPx,
            canvas.height - offsetPx,
          );
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = Math.max(1, sliceHeightPx);

          const ctx = sliceCanvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
            ctx.drawImage(
              canvas,
              0,
              offsetPx,
              canvas.width,
              sliceHeightPx,
              0,
              0,
              canvas.width,
              sliceHeightPx,
            );
          }

          const imgData = sliceCanvas.toDataURL('image/png');
          const sliceHeightMm = sliceHeightPx / pxPerMm;
          pdf.addImage(
            imgData,
            'PNG',
            marginMm,
            marginMm,
            contentWidthMm,
            sliceHeightMm,
            undefined,
            'FAST',
          );

          sliceCanvas.width = 0;
          sliceCanvas.height = 0;
          offsetPx += sliceHeightPx;
          if (sliceHeightPx === 0) break;
        }
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    }

    const pdfBlob = pdf.output('blob');
    downloadBlobFile(filename, pdfBlob);
  } finally {
    container.innerHTML = '';
    container.remove();
  }
}
