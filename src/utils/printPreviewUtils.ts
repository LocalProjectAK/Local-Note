import {
  buildStandaloneHtml,
  DEFAULT_EXPORT_OPTIONS,
  sanitizeHtmlForPreview,
  type ExportOptions,
  type HtmlExportSection,
} from './exportUtils';
import {
  collectKatexCssFromDocument,
  renderMathEquationsInHtml,
} from './mathEquationUtils';

const EXPORT_PREFS_STORAGE_KEY = 'localnote-export-prefs';

export function loadSharedExportOptions(): ExportOptions {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return {...DEFAULT_EXPORT_OPTIONS};
    }
    const raw = window.localStorage.getItem(EXPORT_PREFS_STORAGE_KEY);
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

export function saveSharedExportOptions(opts: ExportOptions): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        EXPORT_PREFS_STORAGE_KEY,
        JSON.stringify(opts),
      );
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

/**
 * Builds clean standalone white-paper HTML for direct iframe printing by reusing
 * the existing `buildStandaloneHtml` generator and sanitizing note HTML.
 */
export function buildCleanPrintDocumentHtml(
  section: HtmlExportSection,
  options: Pick<ExportOptions, 'includeDivider' | 'includeMeta'>,
): string {
  const sanitizedHtml = sanitizeHtmlForPreview(section.contentHtml);
  const hasEquations = sanitizedHtml.includes('data-math-equation');
  const safeSection: HtmlExportSection = {
    ...section,
    contentHtml: hasEquations
      ? renderMathEquationsInHtml(sanitizedHtml)
      : sanitizedHtml,
  };
  const base = buildStandaloneHtml(safeSection.title || 'Untitled Note', [safeSection], {
    includeDivider: options.includeDivider,
    includeMeta: options.includeMeta,
    pageBreakBetweenNotes: false,
  });
  const katexCss = hasEquations ? collectKatexCssFromDocument() : '';

  const extraPrintCss = `
    html, body { background: #ffffff !important; color: #111827 !important; }
    .note-header h1 { color: #111827; }
    .note-body { color: #111827; }
    .note-body ul { list-style: disc; padding-left: 1.4rem; margin: 0.5rem 0; }
    .note-body ol { list-style: decimal; padding-left: 1.4rem; margin: 0.5rem 0; }
    .note-body ul[data-type="taskList"] { list-style: none; padding-left: 0.15rem; }
    .note-body ul[data-type="taskList"] li > label { display: inline-flex; align-items: center; margin-top: 0.2rem; }
    .note-body ul[data-type="taskList"] li > div { flex: 1; }
    .note-body ul[data-type="taskList"] li > div > p { margin: 0; }
    .note-body hr { border: 0; border-top: 1px solid #cbd5e1; margin: 1rem 0; }
    .note-body .ln-math-equation { display: inline-block; vertical-align: middle; }
    .note-body .ln-math-equation.ln-math-block { display: block; width: 100%; text-align: center; margin: 0.85rem 0; }
    .note-body .ln-math-equation .katex { color: #111827; font-size: 1.05em; }
    .note-body .ln-math-equation .katex-display { margin: 0; }
    ${katexCss}
    @page { size: A4; margin: 16mm; }
    @media print {
      body { margin: 0 !important; padding: 0 !important; max-width: none !important; }
    }
  `;

  return base.replace('</style>', `${extraPrintCss}\n  </style>`);
}

/**
 * Builds a standalone offline HTML page for `Open Print Tab` (opened via `blob:`),
 * reusing `buildCleanPrintDocumentHtml` and adding a sticky top toolbar that hides
 * automatically under `@media print`.
 */
export function buildPrintableTabHtml(
  section: HtmlExportSection,
  options: Pick<ExportOptions, 'includeDivider' | 'includeMeta'>,
): string {
  const cleanDoc = buildCleanPrintDocumentHtml(section, options);

  const tabCss = `
    html, body {
      background: #e2e8f0 !important;
      margin: 0 !important;
      padding: 0 !important;
      max-width: none !important;
    }
    .ln-tab-bar {
      position: sticky;
      top: 0;
      z-index: 100;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      padding: 0.75rem 1.25rem;
      background: #0f172a;
      color: #f8fafc;
      border-bottom: 1px solid #1e293b;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
      font-size: 0.875rem;
    }
    .ln-tab-bar-title {
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ln-tab-actions {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-shrink: 0;
    }
    .ln-tab-btn {
      appearance: none;
      border: 1px solid #334155;
      background: #1e293b;
      color: #f8fafc;
      padding: 0.45rem 0.85rem;
      border-radius: 0.5rem;
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 600;
      cursor: pointer;
    }
    .ln-tab-btn:hover { background: #334155; }
    .ln-tab-btn-primary {
      background: #0e7490;
      border-color: #0e7490;
      color: #ffffff;
    }
    .ln-tab-btn-primary:hover { background: #155e75; }
    .ln-paper-wrap {
      padding: 2rem 1rem 3rem;
      display: flex;
      justify-content: center;
    }
    .ln-paper-sheet {
      width: 100%;
      max-width: 794px;
      min-height: 980px;
      background: #ffffff;
      color: #111827;
      border: 1px solid #cbd5e1;
      border-radius: 0.5rem;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
      padding: 3rem 3.5rem;
      box-sizing: border-box;
    }
    @media print {
      html, body { background: #ffffff !important; }
      .ln-tab-bar { display: none !important; }
      .ln-paper-wrap { padding: 0 !important; display: block !important; }
      .ln-paper-sheet {
        max-width: none !important;
        min-height: 0 !important;
        border: 0 !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        padding: 0 !important;
      }
    }
  `;

  const toolbarHtml = `<header class="ln-tab-bar">
  <span class="ln-tab-bar-title">Print Preview — ${safeLabelForHeader(section.title)}</span>
  <div class="ln-tab-actions">
    <button type="button" id="ln-print-btn" class="ln-tab-btn ln-tab-btn-primary">Print / Save PDF</button>
    <button type="button" id="ln-close-btn" class="ln-tab-btn">Close Tab</button>
  </div>
</header>
<main class="ln-paper-wrap">
  <div class="ln-paper-sheet">`;

  const scriptHtml = `  </div>
</main>
<script>
  (function () {
    var printBtn = document.getElementById('ln-print-btn');
    var closeBtn = document.getElementById('ln-close-btn');
    if (printBtn) {
      printBtn.addEventListener('click', function () { window.print(); });
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', function () { window.close(); });
    }
  })();
</script>`;

  return cleanDoc
    .replace('</style>', `${tabCss}\n  </style>`)
    .replace('<body>', `<body>\n${toolbarHtml}`)
    .replace('</body>', `${scriptHtml}\n</body>`);
}

function safeLabelForHeader(title: string): string {
  return (title || 'Untitled Note')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
