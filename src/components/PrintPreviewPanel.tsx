import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ExternalLink,
  FileDown,
  Info,
  Loader2,
  Printer,
} from 'lucide-react';
import type {Note, Notebook, StoredImage} from '../types/notebook';
import {
  formatExportMeta,
  sanitizeHtmlForPreview,
  type ExportOptions,
  type HtmlExportSection,
} from '../utils/exportUtils';
import {resolveNoteImages} from '../utils/imageUtils';
import {renderMathEquationsInHtml} from '../utils/mathEquationUtils';
import {
  buildCleanPrintDocumentHtml,
  buildPrintableTabHtml,
  loadSharedExportOptions,
  saveSharedExportOptions,
} from '../utils/printPreviewUtils';

const PRINT_PAPER_CSS = `
.ln-print-paper-body h1 { font-size: 1.35rem; font-weight: 700; margin: 1.15rem 0 0.5rem; line-height: 1.3; color: #111827; }
.ln-print-paper-body h2 { font-size: 1.15rem; font-weight: 600; margin: 1rem 0 0.4rem; line-height: 1.35; color: #111827; }
.ln-print-paper-body h3 { font-size: 1rem; font-weight: 600; margin: 0.9rem 0 0.3rem; line-height: 1.4; color: #111827; }
.ln-print-paper-body p { margin: 0.5rem 0; color: #111827; line-height: 1.65; }
.ln-print-paper-body img { max-width: 100%; height: auto; border-radius: 6px; margin: 0.75rem 0; display: block; }
.ln-print-paper-body strong, .ln-print-paper-body b { font-weight: 700; }
.ln-print-paper-body em, .ln-print-paper-body i { font-style: italic; }
.ln-print-paper-body u { text-decoration: underline; }
.ln-print-paper-body sub, .ln-print-paper-body sup { font-size: 0.75em; line-height: 0; position: relative; vertical-align: baseline; }
.ln-print-paper-body sup { top: -0.45em; }
.ln-print-paper-body sub { bottom: -0.25em; }
.ln-print-paper-body code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background: #f1f5f9; color: #0f172a; padding: 0.1rem 0.35rem; border-radius: 4px; font-size: 0.875em; }
.ln-print-paper-body pre { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 0.75rem 0.9rem; overflow-x: auto; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.85em; margin: 0.75rem 0; color: #0f172a; white-space: pre-wrap; }
.ln-print-paper-body pre code { background: transparent; padding: 0; }
.ln-print-paper-body blockquote { margin: 0.75rem 0; padding: 0.45rem 0.9rem; border-left: 3px solid #94a3b8; background: #f8fafc; color: #334155; }
.ln-print-paper-body ul { list-style: disc; padding-left: 1.4rem; margin: 0.5rem 0; color: #111827; }
.ln-print-paper-body ol { list-style: decimal; padding-left: 1.4rem; margin: 0.5rem 0; color: #111827; }
.ln-print-paper-body ul[data-type="taskList"] { list-style: none; padding-left: 0.15rem; }
.ln-print-paper-body ul[data-type="taskList"] li { display: flex; align-items: flex-start; gap: 0.5rem; margin: 0.3rem 0; }
.ln-print-paper-body ul[data-type="taskList"] li > label { display: inline-flex; align-items: center; margin-top: 0.2rem; pointer-events: none; }
.ln-print-paper-body ul[data-type="taskList"] li > div { flex: 1; }
.ln-print-paper-body ul[data-type="taskList"] li > div > p { margin: 0; }
.ln-print-paper-body table { border-collapse: collapse; width: 100%; margin: 0.85rem 0; font-size: 0.92em; font-variant-numeric: tabular-nums; }
.ln-print-paper-body th, .ln-print-paper-body td { border: 1px solid #cbd5e1; padding: 0.45rem 0.65rem; text-align: left; vertical-align: top; color: #111827; }
.ln-print-paper-body th { background: #f1f5f9; font-weight: 600; }
.ln-print-paper-body hr { border: 0; border-top: 1px solid #cbd5e1; margin: 1rem 0; }
.ln-print-paper-body .ln-math-equation { display: inline-block; vertical-align: middle; }
.ln-print-paper-body .ln-math-equation.ln-math-block { display: block; width: 100%; text-align: center; margin: 0.85rem 0; }
.ln-print-paper-body .ln-math-equation .katex { color: #111827; font-size: 1.05em; }
.ln-print-paper-body .ln-math-equation .katex-display { margin: 0; }
`;

interface PrintPreviewPanelProps {
  note: Note;
  notebook: Notebook | undefined;
  getImage: (imageId: string) => Promise<StoredImage | null>;
  onBackToFormats: () => void;
  onDownloadPdf: () => void;
}

export function PrintPreviewPanel({
  note,
  notebook,
  getImage,
  onBackToFormats,
  onDownloadPdf,
}: PrintPreviewPanelProps) {
  const [options, setOptions] = useState<ExportOptions>(
    loadSharedExportOptions,
  );
  const [resolving, setResolving] = useState(true);
  const [resolvedHtml, setResolvedHtml] = useState<string>('');
  const [printing, setPrinting] = useState(false);
  const [notice, setNotice] = useState<
    | {kind: 'blocked-print'}
    | {kind: 'blocked-popup'}
    | {kind: 'error'; text: string}
    | null
  >(null);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cleanupIframeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const blobCleanupTimersRef = useRef<
    Array<{url: string; timer: ReturnType<typeof setTimeout>}>
  >([]);

  const removePrintIframe = useCallback(() => {
    if (iframeRef.current) {
      iframeRef.current.remove();
      iframeRef.current = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (cleanupIframeTimerRef.current) {
      clearTimeout(cleanupIframeTimerRef.current);
      cleanupIframeTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    setResolving(true);
    setNotice(null);

    resolveNoteImages(note.contentHtml, getImage, 'dataUrl')
      .then((res) => {
        if (!active) return;
        setResolvedHtml(res.html);
        setResolving(false);
      })
      .catch(() => {
        if (!active) return;
        setResolvedHtml(note.contentHtml);
        setResolving(false);
      });

    return () => {
      active = false;
    };
  }, [note.id, note.contentHtml, getImage]);

  useEffect(() => {
    return () => {
      clearTimers();
      removePrintIframe();
      for (const entry of blobCleanupTimersRef.current) {
        clearTimeout(entry.timer);
        URL.revokeObjectURL(entry.url);
      }
      blobCleanupTimersRef.current = [];
    };
  }, [clearTimers, removePrintIframe]);

  const section: HtmlExportSection = useMemo(
    () => ({
      title: note.title || 'Untitled Note',
      notebookName: notebook?.name,
      updatedAt: note.updatedAt,
      contentHtml: resolvedHtml || note.contentHtml,
    }),
    [note.title, note.updatedAt, note.contentHtml, notebook?.name, resolvedHtml],
  );

  const sanitizedPreviewHtml = useMemo(() => {
    const safe = sanitizeHtmlForPreview(section.contentHtml) || '<p></p>';
    return renderMathEquationsInHtml(safe);
  }, [section.contentHtml]);

  const updateOption = (key: 'includeDivider' | 'includeMeta', val: boolean) => {
    setOptions((prev) => {
      const next = {...prev, [key]: val};
      saveSharedExportOptions(next);
      return next;
    });
  };

  const handlePrintNow = useCallback(() => {
    if (resolving || printing) return;
    setNotice(null);
    setPrinting(true);
    clearTimers();
    removePrintIframe();

    const docHtml = buildCleanPrintDocumentHtml(section, options);
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.setAttribute('tabindex', '-1');
    iframe.style.position = 'fixed';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.srcdoc = docHtml;
    iframeRef.current = iframe;

    let beforePrintFired = false;
    let settled = false;

    const markPrintOpened = () => {
      beforePrintFired = true;
      if (fallbackTimerRef.current) {
        clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      setPrinting(false);
    };

    const onParentBeforePrint = () => markPrintOpened();
    window.addEventListener('beforeprint', onParentBeforePrint);

    const finalizeListeners = () => {
      window.removeEventListener('beforeprint', onParentBeforePrint);
    };

    const showBlockedNotice = () => {
      if (settled || beforePrintFired) return;
      settled = true;
      finalizeListeners();
      setPrinting(false);
      setNotice({kind: 'blocked-print'});
      removePrintIframe();
    };

    iframe.onload = () => {
      const win = iframe.contentWindow;
      if (!win) {
        showBlockedNotice();
        return;
      }

      const onIframeBeforePrint = () => {
        markPrintOpened();
        finalizeListeners();
        win.removeEventListener('beforeprint', onIframeBeforePrint);
      };

      const onIframeAfterPrint = () => {
        win.removeEventListener('afterprint', onIframeAfterPrint);
        cleanupIframeTimerRef.current = setTimeout(() => {
          removePrintIframe();
        }, 400);
      };

      win.addEventListener('beforeprint', onIframeBeforePrint);
      win.addEventListener('afterprint', onIframeAfterPrint);

      fallbackTimerRef.current = setTimeout(() => {
        win.removeEventListener('beforeprint', onIframeBeforePrint);
        showBlockedNotice();
      }, 1500);

      try {
        win.focus();
        win.print();
      } catch {
        clearTimers();
        win.removeEventListener('beforeprint', onIframeBeforePrint);
        win.removeEventListener('afterprint', onIframeAfterPrint);
        showBlockedNotice();
      }
    };

    document.body.appendChild(iframe);
  }, [resolving, printing, clearTimers, removePrintIframe, section, options]);

  // Intercept Ctrl+P / Cmd+P while Print Preview is active so the clean sheet prints
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        e.stopPropagation();
        handlePrintNow();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handlePrintNow]);

  const handleOpenPrintTab = () => {
    if (resolving) return;
    setNotice(null);
    const html = buildPrintableTabHtml(section, options);
    const blob = new Blob([html], {type: 'text/html;charset=utf-8'});
    const url = URL.createObjectURL(blob);

    const win = window.open(url, '_blank');
    if (!win) {
      URL.revokeObjectURL(url);
      setNotice({kind: 'blocked-popup'});
      return;
    }

    // Revoke blob URL after the new tab has loaded so memory stays low
    const timer = setTimeout(() => {
      URL.revokeObjectURL(url);
      blobCleanupTimersRef.current = blobCleanupTimersRef.current.filter(
        (entry) => entry.url !== url,
      );
    }, 30_000);
    blobCleanupTimersRef.current.push({url, timer});
  };

  return (
    <div
      className="flex flex-col flex-1 min-h-0"
      data-testid="print-preview-panel"
    >
      {/* Top Info Banner & Options */}
      <div className="px-6 py-3.5 space-y-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
        <div
          role="status"
          data-testid="print-info-banner"
          className="flex items-start gap-2.5 rounded-lg border border-cyan-200 dark:border-cyan-900/70 bg-cyan-50/80 dark:bg-cyan-950/40 px-3.5 py-2.5 text-xs text-cyan-900 dark:text-cyan-200"
        >
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-cyan-700 dark:text-cyan-400" />
          <span>
            No printer connected? You can still choose &lsquo;Save as PDF&rsquo;
            inside the print dialog — or click &lsquo;Download PDF (.pdf)&rsquo;
            below.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={options.includeDivider}
              onChange={(e) => updateOption('includeDivider', e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-cyan-700"
            />
            <span>Include divider line below title</span>
          </label>

          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={options.includeMeta}
              onChange={(e) => updateOption('includeMeta', e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-cyan-700"
            />
            <span>Include notebook &amp; updated date</span>
          </label>
        </div>

        {notice && (
          <div
            role="alert"
            data-testid="print-fallback-notice"
            className="flex items-start gap-2.5 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/50 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>
              {notice.kind === 'blocked-print' ? (
                <>
                  This preview window blocked the print dialog. Click{' '}
                  <strong>Open Print Tab</strong>, press{' '}
                  <strong>Ctrl + P / Cmd + P</strong> inside that tab, or use{' '}
                  <strong>Download PDF (.pdf)</strong>.
                </>
              ) : notice.kind === 'blocked-popup' ? (
                <>
                  Your browser blocked the new tab. Allow pop-ups for this site
                  or click <strong>Download PDF (.pdf)</strong> instead.
                </>
              ) : (
                notice.text
              )}
            </span>
          </div>
        )}
      </div>

      {/* White-Paper A4 Preview Sheet */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100 dark:bg-slate-950/70">
        {resolving ? (
          <div className="mx-auto max-w-[720px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white p-10 text-center text-sm text-slate-500">
            Preparing white-paper preview…
          </div>
        ) : (
          <div
            data-testid="print-paper-sheet"
            className="mx-auto max-w-[720px] min-h-[420px] rounded-lg border border-slate-200 bg-white text-[#111827] shadow-sm p-8 sm:p-10"
            style={{colorScheme: 'light'}}
          >
            <style>{PRINT_PAPER_CSS}</style>
            <article>
              <header
                className={
                  options.includeDivider
                    ? 'pb-3 mb-5 border-b border-slate-200'
                    : 'mb-4'
                }
              >
                <h1 className="text-2xl font-bold text-[#111827] leading-tight">
                  {section.title || 'Untitled Note'}
                </h1>
                {options.includeMeta && (
                  <p
                    data-testid="print-preview-meta"
                    className="text-xs text-slate-500 mt-1"
                  >
                    {formatExportMeta(section)}
                  </p>
                )}
              </header>
              <div
                className="ln-print-paper-body text-sm"
                dangerouslySetInnerHTML={{__html: sanitizedPreviewHtml}}
              />
            </article>
          </div>
        )}
      </div>

      {/* Footer Action Bar */}
      <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onBackToFormats}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Formats</span>
        </button>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <button
            type="button"
            disabled={resolving}
            onClick={onDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download PDF (.pdf)</span>
          </button>

          <button
            type="button"
            disabled={resolving}
            onClick={handleOpenPrintTab}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open Print Tab</span>
          </button>

          <button
            type="button"
            disabled={resolving || printing}
            onClick={handlePrintNow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700 text-white disabled:opacity-60 whitespace-nowrap"
          >
            {printing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>Print Now (Ctrl + P)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
