import {useEffect, useMemo, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  Eye,
  FileArchive,
  FileCode,
  FileDown,
  FileText,
  FileType,
  Loader2,
  X,
} from 'lucide-react';
import {
  buildMarkdownExport,
  buildPlainTextExport,
  buildStandaloneHtml,
  DEFAULT_EXPORT_OPTIONS,
  downloadTextFile,
  estimateExportBytes,
  formatExportMeta,
  formatFileSize,
  htmlToRtf,
  PREVIEW_MAX_BYTES,
  sanitizeHtmlForPreview,
  type ExportFormat,
  type ExportOptions,
  type HtmlExportSection,
} from '../utils/exportUtils';
import {
  exportNotebookToZip,
  exportToDocx,
  exportToPdf,
  type ZipExportProgress,
} from '../utils/richExports';
import type {StoredImage} from '../types/notebook';
import {
  extractImageIdsFromHtml,
  ImageUrlRegistry,
  resolveNoteImages,
} from '../utils/imageUtils';
import {
  buildArchiveNoteFilenames,
  estimateZipExportBytes,
  ZIP_INNER_FORMATS,
  type ZipInnerFormat,
} from '../utils/zipExportUtils';

export interface ExportRequest {
  format: ExportFormat;
  filename: string;
  documentTitle: string;
  sections: HtmlExportSection[];
  isNotebook: boolean;
  notebookName?: string;
  scopeLabel?: string;
}

interface ExportModalProps {
  request: ExportRequest | null;
  getImage: (imageId: string) => Promise<StoredImage | null>;
  onBackToFormats?: () => void;
  onClose: () => void;
}

const PREFS_STORAGE_KEY = 'localnote-export-prefs';

function loadSavedExportOptions(): ExportOptions {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return {...DEFAULT_EXPORT_OPTIONS};
    const parsed = JSON.parse(raw) as Partial<ExportOptions>;
    return {
      includeDivider:
        typeof parsed.includeDivider === 'boolean'
          ? parsed.includeDivider
          : DEFAULT_EXPORT_OPTIONS.includeDivider,
      includeMeta:
        typeof parsed.includeMeta === 'boolean'
          ? parsed.includeMeta
          : DEFAULT_EXPORT_OPTIONS.includeMeta,
      pageBreakBetweenNotes:
        typeof parsed.pageBreakBetweenNotes === 'boolean'
          ? parsed.pageBreakBetweenNotes
          : DEFAULT_EXPORT_OPTIONS.pageBreakBetweenNotes,
    };
  } catch {
    return {...DEFAULT_EXPORT_OPTIONS};
  }
}

function saveExportOptions(opts: ExportOptions): void {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(opts));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

const FORMAT_META: Record<
  ExportFormat,
  {badge: string; label: string; icon: 'doc' | 'pdf' | 'code' | 'txt' | 'zip'}
> = {
  docx: {badge: 'DOCX', label: 'Microsoft Word (.docx)', icon: 'doc'},
  pdf: {badge: 'PDF', label: 'PDF Document (.pdf)', icon: 'pdf'},
  md: {badge: 'MD', label: 'Markdown (.md)', icon: 'doc'},
  html: {badge: 'HTML', label: 'UTF-8 HTML (.html)', icon: 'code'},
  txt: {badge: 'TXT', label: 'Plain Text (.txt)', icon: 'txt'},
  rtf: {badge: 'RTF', label: 'Rich Text (.rtf)', icon: 'doc'},
  zip: {badge: 'ZIP', label: 'Notebook Archive (.zip)', icon: 'zip'},
};

const PREVIEW_PAPER_CSS = `
.export-paper-body h1 { font-size: 1.35rem; font-weight: 700; margin: 1.15rem 0 0.5rem; line-height: 1.3; color: #0f172a; }
.export-paper-body h2 { font-size: 1.15rem; font-weight: 600; margin: 1rem 0 0.4rem; line-height: 1.35; color: #0f172a; }
.export-paper-body h3 { font-size: 1rem; font-weight: 600; margin: 0.9rem 0 0.3rem; line-height: 1.4; color: #0f172a; }
.export-paper-body p { margin: 0.5rem 0; color: #111827; line-height: 1.65; }
.export-paper-body img { max-width: 100%; height: auto; border-radius: 6px; margin: 0.75rem 0; display: block; }
.export-paper-body strong, .export-paper-body b { font-weight: 700; }
.export-paper-body em, .export-paper-body i { font-style: italic; }
.export-paper-body u { text-decoration: underline; }
.export-paper-body sub, .export-paper-body sup { font-size: 0.75em; line-height: 0; position: relative; vertical-align: baseline; }
.export-paper-body sup { top: -0.45em; }
.export-paper-body sub { bottom: -0.25em; }
.export-paper-body code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background: #f1f5f9; color: #0f172a; padding: 0.1rem 0.35rem; border-radius: 4px; font-size: 0.875em; }
.export-paper-body pre { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 0.75rem 0.9rem; overflow-x: auto; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.85em; margin: 0.75rem 0; color: #0f172a; white-space: pre-wrap; }
.export-paper-body pre code { background: transparent; padding: 0; }
.export-paper-body blockquote { margin: 0.75rem 0; padding: 0.45rem 0.9rem; border-left: 3px solid #94a3b8; background: #f8fafc; color: #334155; }
.export-paper-body ul { list-style: disc; padding-left: 1.4rem; margin: 0.5rem 0; }
.export-paper-body ol { list-style: decimal; padding-left: 1.4rem; margin: 0.5rem 0; }
.export-paper-body ul[data-type="taskList"] { list-style: none; padding-left: 0.15rem; }
.export-paper-body ul[data-type="taskList"] li { display: flex; align-items: flex-start; gap: 0.5rem; margin: 0.3rem 0; }
.export-paper-body ul[data-type="taskList"] li > label { display: inline-flex; align-items: center; margin-top: 0.2rem; pointer-events: none; }
.export-paper-body ul[data-type="taskList"] li > div { flex: 1; }
.export-paper-body ul[data-type="taskList"] li > div > p { margin: 0; }
.export-paper-body table { border-collapse: collapse; width: 100%; margin: 0.85rem 0; font-size: 0.92em; }
.export-paper-body th, .export-paper-body td { border: 1px solid #cbd5e1; padding: 0.45rem 0.65rem; text-align: left; vertical-align: top; color: #111827; }
.export-paper-body th { background: #f1f5f9; font-weight: 600; }
.export-paper-body hr { border: 0; border-top: 1px solid #cbd5e1; margin: 1rem 0; }
`;

export function ExportModal({
  request,
  getImage,
  onBackToFormats,
  onClose,
}: ExportModalProps) {
  const [options, setOptions] = useState<ExportOptions>(loadSavedExportOptions);
  const [previewMode, setPreviewMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageBytesEstimate, setImageBytesEstimate] = useState(0);
  const [previewSections, setPreviewSections] = useState<HtmlExportSection[]>(
    [],
  );
  const [previewResolving, setPreviewResolving] = useState(false);
  const [zipInnerFormat, setZipInnerFormat] = useState<ZipInnerFormat>('md');
  const [selectedZipIndex, setSelectedZipIndex] = useState(0);
  const [zipProgress, setZipProgress] = useState<ZipExportProgress | null>(null);

  useEffect(() => {
    if (!request) return;
    setPreviewMode(false);
    setBusy(false);
    setError(null);
    setPreviewSections([]);
    setPreviewResolving(false);
    setZipInnerFormat('md');
    setSelectedZipIndex(0);
    setZipProgress(null);
  }, [request]);

  useEffect(() => {
    if (!request) {
      setImageBytesEstimate(0);
      return;
    }
    let active = true;
    const ids = new Set<string>();
    for (const sec of request.sections) {
      for (const id of extractImageIdsFromHtml(sec.contentHtml)) {
        ids.add(id);
      }
    }
    if (ids.size === 0) {
      setImageBytesEstimate(0);
      return;
    }
    Promise.all(Array.from(ids).map((id) => getImage(id)))
      .then((imgs) => {
        if (!active) return;
        const total = imgs.reduce(
          (sum, img) => sum + (img ? Math.round((img.dataBase64.length * 3) / 4) : 0),
          0,
        );
        setImageBytesEstimate(total);
      })
      .catch(() => {
        if (active) setImageBytesEstimate(0);
      });
    return () => {
      active = false;
    };
  }, [request, getImage]);

  useEffect(() => {
    if (!request) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [request, busy, onClose]);

  const updateOption = (key: keyof ExportOptions, value: boolean) => {
    setOptions((prev) => {
      const next = {...prev, [key]: value};
      saveExportOptions(next);
      return next;
    });
  };

  const isZip = request?.format === 'zip';
  const effectivePreviewFormat = isZip ? zipInnerFormat : request?.format;

  const archiveFilenames = useMemo(() => {
    if (!request || request.format !== 'zip') return [];
    return buildArchiveNoteFilenames(request.sections, zipInnerFormat);
  }, [request, zipInnerFormat]);

  const safeZipIndex =
    request && request.sections.length > 0
      ? Math.min(selectedZipIndex, request.sections.length - 1)
      : 0;

  const estimatedBytes = useMemo(() => {
    if (!request) return 0;
    if (request.format === 'zip') {
      return estimateZipExportBytes(
        request.sections,
        zipInnerFormat,
        options,
        imageBytesEstimate,
      );
    }
    return (
      estimateExportBytes(
        request.format,
        request.sections,
        request.documentTitle,
        options,
      ) + imageBytesEstimate
    );
  }, [request, zipInnerFormat, options, imageBytesEstimate]);

  const exceedsPreviewLimit = estimatedBytes > PREVIEW_MAX_BYTES;

  useEffect(() => {
    if (!request || !previewMode || exceedsPreviewLimit) {
      setPreviewResolving(false);
      return;
    }
    const targetFormat = request.format === 'zip' ? zipInnerFormat : request.format;
    const sectionsToResolve =
      request.format === 'zip'
        ? request.sections[safeZipIndex]
          ? [request.sections[safeZipIndex]]
          : []
        : request.sections;

    if (targetFormat === 'md' || targetFormat === 'txt') {
      setPreviewSections(sectionsToResolve);
      setPreviewResolving(false);
      return;
    }
    let active = true;
    setPreviewResolving(true);
    setPreviewSections([]);
    const previewRegistry = new ImageUrlRegistry();
    Promise.all(
      sectionsToResolve.map(async (sec) => {
        const res = await resolveNoteImages(
          sec.contentHtml,
          getImage,
          'objectUrl',
          (img) => previewRegistry.acquire(img),
        );
        return {...sec, contentHtml: res.html};
      }),
    )
      .then((resolved) => {
        if (active) {
          setPreviewSections(resolved);
          setPreviewResolving(false);
        } else {
          previewRegistry.revokeAll();
        }
      })
      .catch(() => {
        if (active) {
          setPreviewResolving(false);
        }
      });

    return () => {
      active = false;
      previewRegistry.revokeAll();
    };
  }, [
    request,
    previewMode,
    exceedsPreviewLimit,
    zipInnerFormat,
    safeZipIndex,
    getImage,
  ]);

  const textPreviewContent = useMemo(() => {
    if (!request || !previewMode || exceedsPreviewLimit) return '';
    const targetSections =
      request.format === 'zip'
        ? request.sections[safeZipIndex]
          ? [request.sections[safeZipIndex]]
          : []
        : request.sections;
    const targetOptions =
      request.format === 'zip'
        ? {...options, pageBreakBetweenNotes: false}
        : options;

    if (effectivePreviewFormat === 'md') {
      return buildMarkdownExport(targetSections, targetOptions);
    }
    if (effectivePreviewFormat === 'txt') {
      return buildPlainTextExport(targetSections, targetOptions);
    }
    return '';
  }, [
    request,
    previewMode,
    exceedsPreviewLimit,
    effectivePreviewFormat,
    safeZipIndex,
    options,
  ]);

  if (!request) return null;

  const formatInfo = FORMAT_META[request.format];
  const isTextPreviewFormat =
    effectivePreviewFormat === 'md' || effectivePreviewFormat === 'txt';

  const handleDownload = async () => {
    setError(null);
    setBusy(true);
    setZipProgress(null);
    try {
      if (request.format === 'zip') {
        await exportNotebookToZip({
          filename: request.filename,
          sections: request.sections,
          innerFormat: zipInnerFormat,
          options,
          getImage,
          onProgress: (prog) => setZipProgress(prog),
        });
      } else if (request.format === 'docx') {
        await exportToDocx(request.filename, request.sections, options, getImage);
      } else if (request.format === 'pdf') {
        await exportToPdf(request.filename, request.sections, options, getImage);
      } else if (request.format === 'md') {
        const md = buildMarkdownExport(request.sections, options);
        downloadTextFile(request.filename, md, 'text/markdown');
      } else if (request.format === 'html') {
        const resolvedSections = await Promise.all(
          request.sections.map(async (sec) => {
            const res = await resolveNoteImages(
              sec.contentHtml,
              getImage,
              'dataUrl',
            );
            return {...sec, contentHtml: res.html};
          }),
        );
        const html = buildStandaloneHtml(
          request.documentTitle,
          resolvedSections,
          options,
        );
        downloadTextFile(request.filename, html, 'text/html');
      } else if (request.format === 'txt') {
        const txt = buildPlainTextExport(request.sections, options);
        downloadTextFile(request.filename, txt, 'text/plain');
      } else if (request.format === 'rtf') {
        const rtf = htmlToRtf(request.sections, request.documentTitle, options);
        downloadTextFile(request.filename, rtf, 'application/rtf');
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to generate export file.',
      );
    } finally {
      setBusy(false);
      setZipProgress(null);
    }
  };

  const renderFormatIcon = () => {
    if (formatInfo.icon === 'zip') {
      return <FileArchive className="w-5 h-5 text-cyan-700 dark:text-cyan-400" />;
    }
    if (formatInfo.icon === 'pdf') {
      return <FileDown className="w-5 h-5 text-cyan-700 dark:text-cyan-400" />;
    }
    if (formatInfo.icon === 'code') {
      return <FileCode className="w-5 h-5 text-cyan-700 dark:text-cyan-400" />;
    }
    if (formatInfo.icon === 'txt') {
      return <FileType className="w-5 h-5 text-cyan-700 dark:text-cyan-400" />;
    }
    return <FileText className="w-5 h-5 text-cyan-700 dark:text-cyan-400" />;
  };

  const optionsBlock = (
    <div className="space-y-2">
      <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={options.includeDivider}
          onChange={(e) => updateOption('includeDivider', e.target.checked)}
          className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-cyan-700"
        />
        <span>Include divider line below title</span>
      </label>

      <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={options.includeMeta}
          onChange={(e) => updateOption('includeMeta', e.target.checked)}
          className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-cyan-700"
        />
        <span>Include notebook &amp; updated date</span>
      </label>

      {!isZip && request.isNotebook && request.sections.length > 1 && (
        <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={options.pageBreakBetweenNotes}
            onChange={(e) =>
              updateOption('pageBreakBetweenNotes', e.target.checked)
            }
            className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-cyan-700"
          />
          <span>Page break between notes</span>
        </label>
      )}
    </div>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div
        className={`w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl flex flex-col overflow-hidden transition-all ${
          previewMode && !exceedsPreviewLimit
            ? 'max-w-4xl max-h-[90vh] h-[88vh]'
            : 'max-w-lg max-h-[90vh]'
        }`}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {renderFormatIcon()}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="export-modal-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
                >
                  {previewMode ? 'Export Preview' : formatInfo.label}
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-cyan-50 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800 shrink-0">
                  {formatInfo.badge}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {request.filename} · Est. {formatFileSize(estimatedBytes)}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close export dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {previewMode && !exceedsPreviewLimit ? (
          <>
            {/* Real-time toggles toolbar above preview */}
            <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 shrink-0">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                {isZip && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      File format inside ZIP
                    </span>
                    <select
                      aria-label="File format inside ZIP"
                      value={zipInnerFormat}
                      disabled={busy}
                      onChange={(e) =>
                        setZipInnerFormat(e.target.value as ZipInnerFormat)
                      }
                      className="h-7 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600"
                    >
                      {ZIP_INNER_FORMATS.map((fmt) => (
                        <option key={fmt.value} value={fmt.value}>
                          {fmt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={options.includeDivider}
                    onChange={(e) =>
                      updateOption('includeDivider', e.target.checked)
                    }
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-cyan-700"
                  />
                  <span>Include divider line below title</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={options.includeMeta}
                    onChange={(e) =>
                      updateOption('includeMeta', e.target.checked)
                    }
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-cyan-700"
                  />
                  <span>Include notebook &amp; updated date</span>
                </label>

                {!isZip && request.isNotebook && request.sections.length > 1 && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={options.pageBreakBetweenNotes}
                      onChange={(e) =>
                        updateOption('pageBreakBetweenNotes', e.target.checked)
                      }
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-cyan-700"
                    />
                    <span>Page break between notes</span>
                  </label>
                )}
              </div>
            </div>

            {/* Live Preview Canvas */}
            <div className="flex-1 min-h-0 flex flex-col md:flex-row bg-slate-100 dark:bg-slate-950/70">
              {isZip && (
                <aside
                  data-testid="zip-archive-file-list"
                  className="w-full md:w-64 max-h-44 md:max-h-none shrink-0 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-y-auto p-3"
                >
                  <div className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                    Archive Files ({archiveFilenames.length})
                  </div>
                  <div className="space-y-1">
                    {archiveFilenames.map((entryName, idx) => {
                      const active = idx === safeZipIndex;
                      return (
                        <button
                          key={entryName}
                          type="button"
                          onClick={() => setSelectedZipIndex(idx)}
                          aria-current={active ? 'true' : undefined}
                          className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-xs transition-colors ${
                            active
                              ? 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-300 font-semibold border border-cyan-200 dark:border-cyan-800'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent'
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5 shrink-0 opacity-75" />
                          <span className="truncate font-mono text-[11px]">
                            {entryName}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </aside>
              )}

              <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                {isTextPreviewFormat ? (
                  <pre
                    data-testid="export-preview-text"
                    className="mx-auto max-w-3xl rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words shadow-sm"
                  >
                    {textPreviewContent}
                  </pre>
                ) : previewResolving ? (
                  <div className="mx-auto max-w-[760px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    Preparing preview…
                  </div>
                ) : (
                  <div
                    data-testid="export-preview-document"
                    className="mx-auto max-w-[760px]"
                  >
                    <style>{PREVIEW_PAPER_CSS}</style>
                    {!isZip &&
                    options.pageBreakBetweenNotes &&
                    previewSections.length > 1 ? (
                      <div className="space-y-4">
                        {previewSections.map((sec, idx) => (
                          <div key={`${sec.title}-${idx}`}>
                            {idx > 0 && (
                              <div
                                data-testid="preview-page-break"
                                className="flex items-center gap-3 my-4 text-[11px] font-medium text-slate-400 dark:text-slate-500"
                              >
                                <div className="flex-1 border-t border-dashed border-slate-300 dark:border-slate-700" />
                                <span>Page Break</span>
                                <div className="flex-1 border-t border-dashed border-slate-300 dark:border-slate-700" />
                              </div>
                            )}
                            <article className="bg-white text-slate-900 rounded-lg border border-slate-200 shadow-sm p-8 sm:p-10">
                              <header
                                className={
                                  options.includeDivider
                                    ? 'pb-3 mb-5 border-b border-slate-200'
                                    : 'mb-4'
                                }
                              >
                                <h1 className="text-2xl font-bold text-slate-900 leading-tight">
                                  {sec.title || 'Untitled Note'}
                                </h1>
                                {options.includeMeta && (
                                  <p
                                    data-testid="preview-meta"
                                    className="text-xs text-slate-500 mt-1"
                                  >
                                    {formatExportMeta(sec)}
                                  </p>
                                )}
                              </header>
                              <div
                                className="export-paper-body text-sm"
                                dangerouslySetInnerHTML={{
                                  __html:
                                    sanitizeHtmlForPreview(sec.contentHtml) ||
                                    '<p></p>',
                                }}
                              />
                            </article>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="bg-white text-slate-900 rounded-lg border border-slate-200 shadow-sm p-8 sm:p-10 space-y-8">
                        {previewSections.map((sec, idx) => (
                          <article key={`${sec.title}-${idx}`}>
                            <header
                              className={
                                options.includeDivider
                                  ? 'pb-3 mb-5 border-b border-slate-200'
                                  : 'mb-4'
                              }
                            >
                              <h1 className="text-2xl font-bold text-slate-900 leading-tight">
                                {sec.title || 'Untitled Note'}
                              </h1>
                              {options.includeMeta && (
                                <p
                                  data-testid="preview-meta"
                                  className="text-xs text-slate-500 mt-1"
                                >
                                  {formatExportMeta(sec)}
                                </p>
                              )}
                            </header>
                            <div
                              className="export-paper-body text-sm"
                              dangerouslySetInnerHTML={{
                                __html:
                                  sanitizeHtmlForPreview(sec.contentHtml) ||
                                  '<p></p>',
                              }}
                            />
                          </article>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="p-6 space-y-4 overflow-y-auto">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  Target file
                </span>
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                  {request.filename}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Scope</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {request.scopeLabel
                    ? request.scopeLabel
                    : request.isNotebook
                      ? `Notebook: ${request.notebookName ?? 'Notebook'} (${request.sections.length} ${request.sections.length === 1 ? 'note' : 'notes'})`
                      : 'Current Note'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  Estimated size
                </span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {formatFileSize(estimatedBytes)}
                </span>
              </div>
            </div>

            {isZip && (
              <div className="space-y-1.5">
                <label
                  htmlFor="zip-inner-format-select"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  File format inside ZIP
                </label>
                <select
                  id="zip-inner-format-select"
                  value={zipInnerFormat}
                  disabled={busy}
                  onChange={(e) =>
                    setZipInnerFormat(e.target.value as ZipInnerFormat)
                  }
                  className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600 disabled:opacity-60"
                >
                  {ZIP_INNER_FORMATS.map((fmt) => (
                    <option key={fmt.value} value={fmt.value}>
                      {fmt.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Exports each note as an individual file (e.g.{' '}
                  <span className="font-mono">{archiveFilenames[0]}</span>).
                </p>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Header &amp; Layout Options
              </div>
              {optionsBlock}
            </div>

            {exceedsPreviewLimit && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-800 dark:text-amber-300"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  File exceeds 5 MB — live preview disabled to keep memory fast
                </span>
              </div>
            )}
          </div>
        )}

        {/* Error banner */}
        {error && (
          <div className="px-6 py-2 bg-rose-50 dark:bg-rose-950/50 border-t border-rose-200 dark:border-rose-900 text-xs font-medium text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2">
            {previewMode && !exceedsPreviewLimit ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPreviewMode(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                {onBackToFormats && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onBackToFormats}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Formats</span>
                  </button>
                )}
              </>
            ) : (
              onBackToFormats && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onBackToFormats}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Formats</span>
                </button>
              )
            )}
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              Cancel
            </button>

            {!previewMode && !exceedsPreviewLimit && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setPreviewMode(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                <Eye className="w-4 h-4" />
                <span>Preview</span>
              </button>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>
                {busy
                  ? zipProgress
                    ? `Packing note ${zipProgress.current} of ${zipProgress.total}…`
                    : 'Generating…'
                  : isZip
                    ? 'Download ZIP'
                    : 'Download File'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
