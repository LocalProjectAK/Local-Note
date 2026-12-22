import {
  buildMarkdownExport,
  buildPlainTextExport,
  buildStandaloneHtml,
  htmlToPlainText,
  htmlToRtf,
  resolveExportOptions,
  type ExportOptions,
  type HtmlExportSection,
} from './exportUtils';

export type ZipInnerFormat = 'md' | 'html' | 'docx' | 'txt' | 'rtf';

export interface ZipInnerFormatOption {
  value: ZipInnerFormat;
  label: string;
  shortLabel: string;
}

export const ZIP_INNER_FORMATS: ZipInnerFormatOption[] = [
  {value: 'md', label: 'Markdown (.md)', shortLabel: '.md'},
  {value: 'html', label: 'UTF-8 HTML (.html)', shortLabel: '.html'},
  {value: 'docx', label: 'Microsoft Word (.docx)', shortLabel: '.docx'},
  {value: 'txt', label: 'Plain Text (.txt)', shortLabel: '.txt'},
  {value: 'rtf', label: 'Rich Text (.rtf)', shortLabel: '.rtf'},
];

export function sanitizeArchiveTitle(title: string): string {
  const cleaned = (title || '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.-]+|[\s.-]+$/g, '')
    .slice(0, 64)
    .trim();
  return cleaned || 'Untitled Note';
}

export function buildArchiveNoteFilenames(
  sections: Pick<HtmlExportSection, 'title'>[],
  innerFormat: ZipInnerFormat,
): string[] {
  const padWidth = Math.max(2, String(Math.max(1, sections.length)).length);
  const usedNames = new Set<string>();

  return sections.map((sec, index) => {
    const prefix = String(index + 1).padStart(padWidth, '0');
    const cleanTitle = sanitizeArchiveTitle(sec.title);
    const baseName = `${prefix} - ${cleanTitle}`;

    let candidate = `${baseName}.${innerFormat}`;
    let suffix = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      candidate = `${baseName} (${suffix}).${innerFormat}`;
      suffix++;
    }
    usedNames.add(candidate.toLowerCase());
    return candidate;
  });
}

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function estimateZipExportBytes(
  sections: HtmlExportSection[],
  innerFormat: ZipInnerFormat,
  options?: Partial<ExportOptions>,
  imageBytesEstimate = 0,
): number {
  const singleOpts: ExportOptions = {
    ...resolveExportOptions(options),
    pageBreakBetweenNotes: false,
  };

  let rawTotal = 0;
  for (const sec of sections) {
    if (innerFormat === 'md') {
      rawTotal += utf8Bytes(buildMarkdownExport([sec], singleOpts));
    } else if (innerFormat === 'txt') {
      rawTotal += utf8Bytes(buildPlainTextExport([sec], singleOpts));
    } else if (innerFormat === 'html') {
      rawTotal += utf8Bytes(
        buildStandaloneHtml(sec.title || 'Untitled Note', [sec], singleOpts),
      );
    } else if (innerFormat === 'rtf') {
      rawTotal += utf8Bytes(
        htmlToRtf([sec], sec.title || 'Untitled Note', singleOpts),
      );
    } else {
      const plainBytes = utf8Bytes(htmlToPlainText(sec.contentHtml || ''));
      rawTotal += 9500 + Math.round(plainBytes * 1.1);
    }
  }

  // Only HTML and DOCX embed stored images; DEFLATE shrinks text/XML slightly
  const embeddedImageBytes =
    innerFormat === 'html' || innerFormat === 'docx' ? imageBytesEstimate : 0;
  return Math.max(256, Math.round(rawTotal * 0.72) + embeddedImageBytes);
}
