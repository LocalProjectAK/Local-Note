import type {CellObject} from 'xlsx';
import type {StoredImage} from '../types/notebook';
import {htmlToPlainText} from './exportUtils';
import {
  buildLocalImageSrc,
  compressImageFile,
  isSupportedImageType,
} from './imageUtils';
import {
  decodeTextBytes,
  detectImportFormat,
  groupPdfTextItemsToHtml,
  markdownToHtmlRaw,
  MAX_IMPORT_TABLE_ROWS,
  parseCsvRows,
  plainTextToHtml,
  rowsToEditableTableHtml,
  sanitizeImportedHtml,
  shouldSkipZipEntry,
  stripFileExtension,
  type ImportSingleFormat,
  type PdfTextItem,
} from './importUtils';

export interface ImportedNoteDraft {
  title: string;
  contentHtml: string;
  plainText: string;
  warnings: string[];
}

export interface ImportContext {
  saveImage: (payload: {
    mimeType: string;
    dataBase64: string;
    width: number;
    height: number;
  }) => Promise<StoredImage>;
}

export interface ImportProgress {
  current: number;
  total: number;
  currentName: string;
}

export interface ZipImportSummary {
  drafts: ImportedNoteDraft[];
  warnings: string[];
  skippedCount: number;
}

async function persistInlineDataImages(
  html: string,
  saveImage: ImportContext['saveImage'],
): Promise<string> {
  if (!html || !html.includes('data:image/')) return html;
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const imgs = Array.from(doc.querySelectorAll('img'));
  if (imgs.length === 0) return html;

  for (const imgEl of imgs) {
    const src = (imgEl.getAttribute('src') ?? '').trim();
    const match = src.match(
      /^data:(image\/(?:png|jpeg|jpg|gif|webp));base64,([\s\S]+)$/i,
    );
    if (!match) continue;

    const rawMime = match[1].toLowerCase();
    const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    if (!isSupportedImageType(mime)) continue;

    try {
      const cleanB64 = match[2].replace(/\s+/g, '');
      const binary = atob(cleanB64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], {type: mime});
      const compressed = await compressImageFile(blob);
      const stored = await saveImage(compressed);
      imgEl.setAttribute('src', buildLocalImageSrc(stored.id));
      imgEl.setAttribute('data-image-id', stored.id);
    } catch {
      // Drop unreadable images instead of keeping raw base64 in the note
      imgEl.remove();
    }
  }

  return doc.body.innerHTML;
}

async function importWordBuffer(
  filename: string,
  arrayBuffer: ArrayBuffer,
  ctx: ImportContext,
): Promise<ImportedNoteDraft> {
  const mammothMod = await import('mammoth');
  const mammoth =
    (mammothMod as unknown as {default?: typeof mammothMod}).default ??
    mammothMod;

  const warnings: string[] = [];
  const result = await mammoth.convertToHtml(
    {arrayBuffer},
    {
      styleMap: ['u => u', 'strike => s'],
      convertImage: mammoth.images.imgElement(async (image) => {
        const mime = (image.contentType || 'image/png').toLowerCase();
        const normalizedMime = mime === 'image/jpg' ? 'image/jpeg' : mime;
        if (!isSupportedImageType(normalizedMime)) {
          return {src: ''};
        }
        try {
          const imgBuf = await image.readAsArrayBuffer();
          const blob = new Blob([imgBuf], {type: normalizedMime});
          const compressed = await compressImageFile(blob);
          const stored = await ctx.saveImage(compressed);
          return {
            src: buildLocalImageSrc(stored.id),
            'data-image-id': stored.id,
          } as {src: string};
        } catch {
          return {src: ''};
        }
      }),
    },
  );

  const sanitized = sanitizeImportedHtml(result.value);
  return {
    title: stripFileExtension(filename),
    contentHtml: sanitized.html,
    plainText: htmlToPlainText(sanitized.html),
    warnings,
  };
}

async function importSpreadsheetBuffer(
  filename: string,
  format: 'xlsx' | 'xls' | 'csv',
  data: ArrayBuffer,
): Promise<ImportedNoteDraft> {
  const warnings: string[] = [];
  const baseTitle = stripFileExtension(filename);

  if (format === 'csv') {
    const rows = parseCsvRows(decodeTextBytes(new Uint8Array(data)));
    const tableRes = rowsToEditableTableHtml(rows, {
      maxRows: MAX_IMPORT_TABLE_ROWS,
    });
    if (tableRes.truncated) {
      warnings.push(
        `"${filename}" exceeded ${MAX_IMPORT_TABLE_ROWS.toLocaleString()} rows; imported the first ${tableRes.keptRows.toLocaleString()} of ${tableRes.totalRows.toLocaleString()} rows.`,
      );
    }
    const sanitized = sanitizeImportedHtml(tableRes.html);
    return {
      title: baseTitle,
      contentHtml: sanitized.html,
      plainText: htmlToPlainText(sanitized.html),
      warnings,
    };
  }

  const XLSX = await import('xlsx');
  const workbook = XLSX.read(data, {
    type: 'array',
    cellNF: true,
    dateNF: 'yyyy-mm-dd',
  });
  const htmlBlocks: string[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    // Excel stores dates and percentages as bare numbers: 2026-03-15 is 46096
    for (const cell of Object.values(sheet) as CellObject[]) {
      const format = String(cell?.z ?? '');
      if (
        cell?.t === 'n' &&
        cell.w &&
        (format.includes('%') || XLSX.SSF.is_date(format))
      ) {
        cell.t = 's';
        cell.v = cell.w.trim();
      }
    }
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
    });
    const tableRes = rowsToEditableTableHtml(rows, {
      maxRows: MAX_IMPORT_TABLE_ROWS,
    });
    if (workbook.SheetNames.length > 1) {
      htmlBlocks.push(`<h2>${escapeHtmlInline(sheetName)}</h2>`);
    }
    htmlBlocks.push(tableRes.html);
    if (tableRes.truncated) {
      warnings.push(
        `Sheet "${sheetName}" in "${filename}" exceeded ${MAX_IMPORT_TABLE_ROWS.toLocaleString()} rows; imported the first ${tableRes.keptRows.toLocaleString()} of ${tableRes.totalRows.toLocaleString()} rows.`,
      );
    }
  }

  const rawHtml =
    htmlBlocks.length > 0 ? htmlBlocks.join('') : '<p><em>Empty workbook</em></p>';
  const sanitized = sanitizeImportedHtml(rawHtml);
  return {
    title: baseTitle,
    contentHtml: sanitized.html,
    plainText: htmlToPlainText(sanitized.html),
    warnings,
  };
}

function escapeHtmlInline(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function importPdfBuffer(
  filename: string,
  arrayBuffer: ArrayBuffer,
): Promise<ImportedNoteDraft> {
  const [{default: workerUrl}, pdfjs] = await Promise.all([
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    import('pdfjs-dist'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(arrayBuffer),
    useWorkerFetch: false,
  });

  const pdf = await loadingTask.promise;
  try {
    const pages: PdfTextItem[][] = [];
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      try {
        const textContent = await page.getTextContent();
        const items: PdfTextItem[] = [];
        for (const rawItem of textContent.items) {
          if (!('str' in rawItem) || typeof rawItem.str !== 'string') continue;
          const transform = Array.isArray(rawItem.transform)
            ? rawItem.transform
            : [1, 0, 0, 1, 0, 0];
          items.push({
            str: rawItem.str,
            x: Number(transform[4] ?? 0),
            y: Number(transform[5] ?? 0),
            width: typeof rawItem.width === 'number' ? rawItem.width : undefined,
            height:
              typeof rawItem.height === 'number' && rawItem.height > 0
                ? rawItem.height
                : Math.abs(Number(transform[3] ?? 10)),
            hasEOL: Boolean(rawItem.hasEOL),
          });
        }
        pages.push(items);
      } finally {
        page.cleanup();
      }
    }

    const grouped = groupPdfTextItemsToHtml(pages);
    if (!grouped.hasText) {
      throw new Error(
        `No selectable text found in "${filename}". Scanned image PDFs are not supported offline.`,
      );
    }

    const sanitized = sanitizeImportedHtml(grouped.html);
    return {
      title: stripFileExtension(filename),
      contentHtml: sanitized.html,
      plainText: htmlToPlainText(sanitized.html),
      warnings: [],
    };
  } finally {
    await (pdf as unknown as {destroy?: () => Promise<void>}).destroy?.();
    await loadingTask.destroy();
  }
}

function importMarkdownOrTextString(
  filename: string,
  format: 'md' | 'txt',
  text: string,
): ImportedNoteDraft {
  const rawHtml =
    format === 'md' ? markdownToHtmlRaw(text) : plainTextToHtml(text);
  const sanitized = sanitizeImportedHtml(rawHtml);
  return {
    title: stripFileExtension(filename),
    contentHtml: sanitized.html,
    plainText: htmlToPlainText(sanitized.html),
    warnings: [],
  };
}

async function importHtmlString(
  filename: string,
  rawHtml: string,
  ctx: ImportContext,
): Promise<ImportedNoteDraft> {
  const sanitized = sanitizeImportedHtml(rawHtml, {extractTitle: true});
  const withStoredImages = await persistInlineDataImages(
    sanitized.html,
    ctx.saveImage,
  );
  const title = sanitized.extractedTitle || stripFileExtension(filename);
  return {
    title,
    contentHtml: withStoredImages || '<p></p>',
    plainText: htmlToPlainText(withStoredImages),
    warnings: [],
  };
}

export async function importSingleFileByBuffer(
  filename: string,
  format: ImportSingleFormat,
  bytes: ArrayBuffer,
  ctx: ImportContext,
): Promise<ImportedNoteDraft> {
  if (format === 'docx') {
    return importWordBuffer(filename, bytes, ctx);
  }
  if (format === 'xlsx' || format === 'xls' || format === 'csv') {
    return importSpreadsheetBuffer(filename, format, bytes);
  }
  if (format === 'pdf') {
    return importPdfBuffer(filename, bytes);
  }
  const text = decodeTextBytes(new Uint8Array(bytes));
  if (format === 'md' || format === 'txt') {
    return importMarkdownOrTextString(filename, format, text);
  }
  return importHtmlString(filename, text, ctx);
}

export async function importSingleFile(
  file: File,
  ctx: ImportContext,
): Promise<ImportedNoteDraft> {
  const format = detectImportFormat(file.name);
  if (!format) {
    throw new Error(`Unsupported file type: "${file.name}".`);
  }
  const buffer = await file.arrayBuffer();
  return importSingleFileByBuffer(file.name, format, buffer, ctx);
}

export async function importZipArchiveFile(
  file: File,
  ctx: ImportContext,
  onProgress?: (progress: ImportProgress) => void,
): Promise<ZipImportSummary> {
  const {default: JSZip} = await import('jszip');
  const zipBuffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(zipBuffer);

  const allEntries = Object.values(zip.files);
  const supportedEntries = allEntries
    .filter((entry) => !shouldSkipZipEntry(entry.name, entry.dir))
    .sort((a, b) => a.name.localeCompare(b.name));

  const skippedCount = allEntries.filter(
    (entry) => !entry.dir && shouldSkipZipEntry(entry.name, false),
  ).length;

  const drafts: ImportedNoteDraft[] = [];
  const warnings: string[] = [];

  for (let i = 0; i < supportedEntries.length; i++) {
    const entry = supportedEntries[i];
    const baseName = entry.name.split('/').pop() ?? entry.name;
    const format = detectImportFormat(baseName);
    if (!format) continue;

    onProgress?.({
      current: i + 1,
      total: supportedEntries.length,
      currentName: baseName,
    });

    try {
      const entryBuffer = await entry.async('arraybuffer');
      const draft = await importSingleFileByBuffer(
        baseName,
        format,
        entryBuffer,
        ctx,
      );
      drafts.push(draft);
      warnings.push(...draft.warnings);
    } catch (err) {
      warnings.push(
        err instanceof Error
          ? err.message
          : `Skipped "${baseName}" due to a read error.`,
      );
    }

    // Yield between entries so the UI stays responsive
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  return {drafts, warnings, skippedCount};
}
