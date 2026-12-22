import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {createPortal} from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileArchive,
  FileCode,
  FileDown,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FileType,
  FolderOpen,
  Loader2,
  Printer,
  Upload,
  X,
} from 'lucide-react';
import type {Note, Notebook, StoredImage} from '../types/notebook';
import {
  formatFileSize,
  sanitizeFilename,
  type ExportFormat,
  type HtmlExportSection,
} from '../utils/exportUtils';
import type {
  ImportProgress,
  ImportedNoteDraft,
} from '../utils/fileImporters';
import {
  buildInsertFragmentHtml,
  detectQueueFormat,
  formatQueueBadge,
  getImportButtonLabel,
  getZipNotebookName,
  mergeQueuedFiles,
  SUPPORTED_IMPORT_ACCEPT,
  SUPPORTED_IMPORT_CHIPS,
  type ImportQueueFormat,
} from '../utils/importExportQueue';
import type {ExportRequest} from './ExportModal';
import {PrintPreviewPanel} from './PrintPreviewPanel';

export type ImportExportTab = 'import' | 'export';
export type ExportScope = 'note' | 'notebook';

export interface ImportNotification {
  type: 'success' | 'warning' | 'error';
  message: string;
}

export type ImportDestination =
  | {
      mode: 'new';
      notebookId?: string;
      newNotebookName?: string;
    }
  | {
      mode: 'insert';
      html: string;
      draftCount: number;
    };

interface ImportSummary {
  importedCount: number;
  destinationLabel: string;
  insertedIntoCurrent: boolean;
  warnings: string[];
  skippedZipEntries: number;
}

interface ExportCardDef {
  id: ExportFormat | 'print';
  title: string;
  badge: string;
  subtitle: string;
  icon: 'doc' | 'pdf' | 'print' | 'code' | 'txt' | 'zip';
}

const NOTE_EXPORT_CARDS: ExportCardDef[] = [
  {
    id: 'docx',
    title: 'Word (.docx)',
    badge: 'DOCX',
    subtitle: 'Editable document',
    icon: 'doc',
  },
  {
    id: 'pdf',
    title: 'PDF (.pdf)',
    badge: 'PDF',
    subtitle: 'Fixed page layout',
    icon: 'pdf',
  },
  {
    id: 'print',
    title: 'Print / Save PDF',
    badge: 'PRINT',
    subtitle: 'Preview & print or PDF',
    icon: 'print',
  },
  {
    id: 'md',
    title: 'Markdown (.md)',
    badge: 'MD',
    subtitle: 'Plain text & tables',
    icon: 'doc',
  },
  {
    id: 'html',
    title: 'HTML (.html)',
    badge: 'HTML',
    subtitle: 'Standalone UTF-8 page',
    icon: 'code',
  },
  {
    id: 'txt',
    title: 'Plain Text (.txt)',
    badge: 'TXT',
    subtitle: 'Universal text',
    icon: 'txt',
  },
  {
    id: 'rtf',
    title: 'Rich Text (.rtf)',
    badge: 'RTF',
    subtitle: 'Legacy office apps',
    icon: 'doc',
  },
];

const NOTEBOOK_EXPORT_CARDS: ExportCardDef[] = [
  {
    id: 'zip',
    title: 'ZIP Archive (.zip)',
    badge: 'ZIP',
    subtitle: 'Low-RAM bundle',
    icon: 'zip',
  },
  {
    id: 'docx',
    title: 'Word (.docx)',
    badge: 'DOCX',
    subtitle: 'All notes in one file',
    icon: 'doc',
  },
  {
    id: 'pdf',
    title: 'PDF (.pdf)',
    badge: 'PDF',
    subtitle: 'All notes in one PDF',
    icon: 'pdf',
  },
  {
    id: 'md',
    title: 'Markdown (.md)',
    badge: 'MD',
    subtitle: 'Combined Markdown',
    icon: 'doc',
  },
  {
    id: 'html',
    title: 'HTML (.html)',
    badge: 'HTML',
    subtitle: 'Combined web page',
    icon: 'code',
  },
];

const ZIP_NEW_NOTEBOOK_OPTION = '__new_notebook_from_zip__';

interface ImportExportModalProps {
  open: boolean;
  initialTab: ImportExportTab;
  initialExportScope?: ExportScope;
  notebooks: Notebook[];
  activeNotebook: Notebook | undefined;
  currentNote: Note | null;
  exportNotebook: Notebook | undefined;
  exportNotebookNotes: Note[];
  saveImage: (payload: {
    mimeType: string;
    dataBase64: string;
    width: number;
    height: number;
  }) => Promise<StoredImage>;
  getImage: (imageId: string) => Promise<StoredImage | null>;
  onImportComplete: (
    drafts: ImportedNoteDraft[],
    destination: ImportDestination,
  ) => Promise<string>;
  onSelectExportRequest: (request: ExportRequest, scope: ExportScope) => void;
  onClose: () => void;
}

interface QueuedFileItem {
  id: string;
  file: File;
  format: ImportQueueFormat;
}

let queueItemSeq = 1;

function renderQueueIcon(format: ImportQueueFormat) {
  if (format === 'xlsx' || format === 'xls' || format === 'csv') {
    return (
      <FileSpreadsheet
        className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
        aria-hidden="true"
      />
    );
  }
  if (format === 'html') {
    return (
      <FileCode
        className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0"
        aria-hidden="true"
      />
    );
  }
  if (format === 'txt') {
    return (
      <FileType
        className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0"
        aria-hidden="true"
      />
    );
  }
  if (format === 'zip') {
    return (
      <FileArchive
        className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0"
        aria-hidden="true"
      />
    );
  }
  return (
    <FileText
      className="w-4 h-4 text-cyan-700 dark:text-cyan-400 shrink-0"
      aria-hidden="true"
    />
  );
}

function renderExportCardIcon(icon: ExportCardDef['icon']) {
  if (icon === 'zip') {
    return <FileArchive className="w-5 h-5 text-cyan-700 dark:text-cyan-400" />;
  }
  if (icon === 'pdf') {
    return <FileDown className="w-5 h-5 text-cyan-700 dark:text-cyan-400" />;
  }
  if (icon === 'print') {
    return <Printer className="w-5 h-5 text-slate-700 dark:text-slate-300" />;
  }
  if (icon === 'code') {
    return <FileCode className="w-5 h-5 text-cyan-700 dark:text-cyan-400" />;
  }
  if (icon === 'txt') {
    return <FileType className="w-5 h-5 text-slate-700 dark:text-slate-300" />;
  }
  return <FileText className="w-5 h-5 text-cyan-700 dark:text-cyan-400" />;
}

export function ImportExportModal({
  open,
  initialTab,
  initialExportScope,
  notebooks,
  activeNotebook,
  currentNote,
  exportNotebook,
  exportNotebookNotes,
  saveImage,
  getImage,
  onImportComplete,
  onSelectExportRequest,
  onClose,
}: ImportExportModalProps) {
  const [activeTab, setActiveTab] = useState<ImportExportTab>(initialTab);
  const [queuedFiles, setQueuedFiles] = useState<QueuedFileItem[]>([]);
  const [rejectedWarning, setRejectedWarning] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [destinationMode, setDestinationMode] = useState<'new' | 'insert'>(
    'new',
  );
  const [targetNotebookChoice, setTargetNotebookChoice] = useState<string>(
    activeNotebook?.id ?? '',
  );
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [exportScope, setExportScope] = useState<ExportScope>('note');
  const [showPrintPreview, setShowPrintPreview] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);

  const canInsertIntoCurrent =
    currentNote !== null && currentNote.trashedAt === null;
  const hasZipQueued = useMemo(
    () => queuedFiles.some((item) => item.format === 'zip'),
    [queuedFiles],
  );
  const firstZipFile = useMemo(
    () => queuedFiles.find((item) => item.format === 'zip')?.file ?? null,
    [queuedFiles],
  );
  const zipDerivedNotebookName = firstZipFile
    ? getZipNotebookName(firstZipFile.name)
    : '';
  const canUseInsertMode = canInsertIntoCurrent && !hasZipQueued;

  const effectiveExportNotebook = exportNotebook ?? activeNotebook;
  const canExportNote = currentNote !== null;
  const canExportNotebook =
    Boolean(effectiveExportNotebook) && exportNotebookNotes.length > 0;

  const resetImportState = () => {
    setQueuedFiles([]);
    setRejectedWarning(null);
    setIsDragging(false);
    dragDepthRef.current = 0;
    setDestinationMode('new');
    setTargetNotebookChoice(activeNotebook?.id ?? notebooks[0]?.id ?? '');
    setBusy(false);
    setProgressText(null);
    setImportError(null);
    setSummary(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    if (!open) {
      // Release queued File references promptly on close for 8GB-RAM devices
      setQueuedFiles([]);
      setRejectedWarning(null);
      setIsDragging(false);
      dragDepthRef.current = 0;
      setBusy(false);
      setProgressText(null);
      setImportError(null);
      setSummary(null);
      setShowPrintPreview(false);
      return;
    }

    setActiveTab(initialTab);
    setTargetNotebookChoice(activeNotebook?.id ?? notebooks[0]?.id ?? '');
    setDestinationMode('new');
    setQueuedFiles([]);
    setRejectedWarning(null);
    setImportError(null);
    setSummary(null);
    setBusy(false);
    setProgressText(null);
    setShowPrintPreview(false);

    if (initialExportScope === 'notebook' && canExportNotebook) {
      setExportScope('notebook');
    } else if (initialExportScope === 'note' && canExportNote) {
      setExportScope('note');
    } else if (canExportNote) {
      setExportScope('note');
    } else {
      setExportScope('notebook');
    }
    // Intentionally sync only when the modal opens or initial tab changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab, initialExportScope]);

  // Keep destination valid if user adds a .zip or removes current note
  useEffect(() => {
    if (!canUseInsertMode && destinationMode === 'insert') {
      setDestinationMode('new');
    }
  }, [canUseInsertMode, destinationMode]);

  // Reset ZIP-derived notebook option if ZIP files are removed from queue
  useEffect(() => {
    if (!hasZipQueued && targetNotebookChoice === ZIP_NEW_NOTEBOOK_OPTION) {
      setTargetNotebookChoice(activeNotebook?.id ?? notebooks[0]?.id ?? '');
    }
  }, [hasZipQueued, targetNotebookChoice, activeNotebook, notebooks]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  const enqueueFiles = (incomingList: File[]) => {
    if (incomingList.length === 0) return;
    setImportError(null);
    setSummary(null);

    const {accepted, rejectedNames} = mergeQueuedFiles(
      queuedFiles.map((item) => item.file),
      incomingList,
    );

    if (rejectedNames.length > 0) {
      setRejectedWarning(
        `Skipped unsupported file${rejectedNames.length === 1 ? '' : 's'}: ${rejectedNames.slice(0, 3).join(', ')}${rejectedNames.length > 3 ? ` (+${rejectedNames.length - 3} more)` : ''}.`,
      );
    } else {
      setRejectedWarning(null);
    }

    if (accepted.length > 0) {
      const additions: QueuedFileItem[] = [];
      for (const file of accepted) {
        const format = detectQueueFormat(file.name);
        if (!format) continue;
        additions.push({
          id: `qf_${queueItemSeq++}`,
          file,
          format,
        });
      }
      setQueuedFiles((prev) => [...prev, ...additions]);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    enqueueFiles(files);
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (busy) return;
    const files = Array.from(e.dataTransfer?.files ?? []);
    enqueueFiles(files);
  };

  const handleRemoveQueuedFile = (id: string) => {
    setQueuedFiles((prev) => prev.filter((item) => item.id !== id));
    setImportError(null);
  };

  const handleRunImport = async () => {
    if (queuedFiles.length === 0 || busy) return;
    setBusy(true);
    setImportError(null);
    setRejectedWarning(null);
    const totalFiles = queuedFiles.length;
    setProgressText(
      totalFiles === 1 ? 'Importing 1 of 1…' : `Importing 1 of ${totalFiles}…`,
    );

    const drafts: ImportedNoteDraft[] = [];
    const warnings: string[] = [];
    let skippedZipEntries = 0;

    try {
      const {importSingleFile, importZipArchiveFile} = await import(
        '../utils/fileImporters'
      );
      const ctx = {saveImage};

      for (let i = 0; i < queuedFiles.length; i++) {
        const item = queuedFiles[i];
        setProgressText(`Importing ${i + 1} of ${totalFiles}…`);

        try {
          if (item.format === 'zip') {
            const zipSummary = await importZipArchiveFile(
              item.file,
              ctx,
              (prog: ImportProgress) => {
                setProgressText(
                  totalFiles > 1
                    ? `Importing ${i + 1} of ${totalFiles} (entry ${prog.current}/${prog.total})…`
                    : `Importing ${prog.current} of ${prog.total}…`,
                );
              },
            );
            drafts.push(...zipSummary.drafts);
            warnings.push(...zipSummary.warnings);
            skippedZipEntries += zipSummary.skippedCount;
            if (zipSummary.skippedCount > 0) {
              warnings.push(
                `Skipped ${zipSummary.skippedCount} unsupported or hidden file${zipSummary.skippedCount === 1 ? '' : 's'} inside "${item.file.name}".`,
              );
            }
          } else {
            const draft = await importSingleFile(item.file, ctx);
            drafts.push(draft);
            warnings.push(...draft.warnings);
          }
        } catch (err) {
          warnings.push(
            err instanceof Error
              ? err.message
              : `Could not import "${item.file.name}".`,
          );
        }

        // Yield between queued files to keep memory & UI responsive on 8GB laptops
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }

      if (drafts.length === 0) {
        setImportError(
          warnings[0] || 'No notes could be imported from the selected files.',
        );
        setSummary({
          importedCount: 0,
          destinationLabel: '',
          insertedIntoCurrent: false,
          warnings,
          skippedZipEntries,
        });
        setQueuedFiles([]);
        return;
      }

      let destinationLabel = '';
      if (destinationMode === 'insert' && canUseInsertMode) {
        const fragmentHtml = buildInsertFragmentHtml(drafts);
        destinationLabel = await onImportComplete(drafts, {
          mode: 'insert',
          html: fragmentHtml,
          draftCount: drafts.length,
        });
      } else {
        const useNewFromZip =
          targetNotebookChoice === ZIP_NEW_NOTEBOOK_OPTION &&
          Boolean(zipDerivedNotebookName);
        destinationLabel = await onImportComplete(drafts, {
          mode: 'new',
          notebookId: useNewFromZip
            ? undefined
            : targetNotebookChoice || activeNotebook?.id || notebooks[0]?.id,
          newNotebookName: useNewFromZip ? zipDerivedNotebookName : undefined,
        });
      }

      setSummary({
        importedCount: drafts.length,
        destinationLabel,
        insertedIntoCurrent: destinationMode === 'insert' && canUseInsertMode,
        warnings,
        skippedZipEntries,
      });
      setQueuedFiles([]);
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Failed to import selected file(s).',
      );
    } finally {
      setBusy(false);
      setProgressText(null);
    }
  };

  const handleDownloadPdfFromPrint = () => {
    if (!currentNote) return;
    const title = currentNote.title || 'Untitled Note';
    const baseName = sanitizeFilename(currentNote.title || 'Untitled_Note');
    const section: HtmlExportSection = {
      title,
      notebookName: effectiveExportNotebook?.name,
      updatedAt: currentNote.updatedAt,
      contentHtml: currentNote.contentHtml,
    };
    onSelectExportRequest(
      {
        format: 'pdf',
        filename: `${baseName}.pdf`,
        documentTitle: title,
        sections: [section],
        isNotebook: false,
        notebookName: effectiveExportNotebook?.name,
      },
      'note',
    );
  };

  const handleExportCardClick = (card: ExportCardDef) => {
    if (exportScope === 'note') {
      if (!currentNote) return;
      if (card.id === 'print') {
        setShowPrintPreview(true);
        return;
      }
      const title = currentNote.title || 'Untitled Note';
      const baseName = sanitizeFilename(currentNote.title || 'Untitled_Note');
      const section: HtmlExportSection = {
        title,
        notebookName: effectiveExportNotebook?.name,
        updatedAt: currentNote.updatedAt,
        contentHtml: currentNote.contentHtml,
      };
      onSelectExportRequest(
        {
          format: card.id,
          filename: `${baseName}.${card.id}`,
          documentTitle: title,
          sections: [section],
          isNotebook: false,
          notebookName: effectiveExportNotebook?.name,
        },
        'note',
      );
      return;
    }

    if (!effectiveExportNotebook || exportNotebookNotes.length === 0) return;
    if (card.id === 'print') return;
    const baseName = sanitizeFilename(effectiveExportNotebook.name);
    const sections: HtmlExportSection[] = exportNotebookNotes.map((n) => ({
      title: n.title || 'Untitled Note',
      notebookName: effectiveExportNotebook.name,
      updatedAt: n.updatedAt,
      contentHtml: n.contentHtml,
    }));
    onSelectExportRequest(
      {
        format: card.id,
        filename:
          card.id === 'zip'
            ? `${baseName}.zip`
            : `${baseName}_Notebook.${card.id}`,
        documentTitle: effectiveExportNotebook.name,
        sections,
        isNotebook: true,
        notebookName: effectiveExportNotebook.name,
      },
      'notebook',
    );
  };

  const activeExportCards =
    exportScope === 'note' ? NOTE_EXPORT_CARDS : NOTEBOOK_EXPORT_CARDS;
  const exportScopeDisabled =
    exportScope === 'note' ? !canExportNote : !canExportNotebook;
  const isPrintPreviewActive = showPrintPreview && currentNote !== null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-export-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div
        className={`w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl flex flex-col overflow-hidden ${
          isPrintPreviewActive
            ? 'max-w-4xl max-h-[90vh] h-[88vh]'
            : 'max-w-2xl max-h-[85vh]'
        }`}
      >
        {/* Modal Header */}
        <div
          className={`px-6 border-b border-slate-200 dark:border-slate-800 shrink-0 ${
            isPrintPreviewActive ? 'py-4' : 'pt-5 pb-4 space-y-4'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2
                id="import-export-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {isPrintPreviewActive ? 'Print Preview' : 'Import / Export'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {isPrintPreviewActive
                  ? currentNote.title?.trim() || 'Untitled Note'
                  : '100% local & offline — files never leave your device.'}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              aria-label={
                isPrintPreviewActive
                  ? 'Close Print Preview'
                  : 'Close Import / Export'
              }
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Segmented 2-Tab Pill Switcher */}
          {!isPrintPreviewActive && (
            <div
              role="tablist"
              aria-label="Import or Export mode"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'import'}
                disabled={busy}
                onClick={() => setActiveTab('import')}
                className={`inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all disabled:opacity-60 ${
                  activeTab === 'import'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Import</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'export'}
                disabled={busy}
                onClick={() => setActiveTab('export')}
                className={`inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all disabled:opacity-60 ${
                  activeTab === 'export'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export</span>
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        {isPrintPreviewActive ? (
          <PrintPreviewPanel
            note={currentNote}
            notebook={effectiveExportNotebook}
            getImage={getImage}
            onBackToFormats={() => setShowPrintPreview(false)}
            onDownloadPdf={handleDownloadPdfFromPrint}
          />
        ) : (
          <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'import' ? (
            <div className="space-y-5" role="tabpanel" aria-label="Import files">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={SUPPORTED_IMPORT_ACCEPT}
                aria-hidden="true"
                tabIndex={-1}
                data-testid="import-modal-file-input"
                className="hidden"
                onChange={handleFileInputChange}
              />

              {summary ? (
                /* Inline Post-Import Summary */
                <div
                  data-testid="import-summary"
                  className="space-y-4"
                >
                  <div
                    className={`rounded-xl border p-4 flex items-start gap-3 ${
                      summary.importedCount === 0
                        ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40'
                        : summary.warnings.length > 0
                          ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30'
                          : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30'
                    }`}
                  >
                    {summary.importedCount === 0 ? (
                      <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    ) : summary.warnings.length > 0 ? (
                      <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    )}

                    <div className="space-y-1.5 min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {summary.importedCount === 0
                          ? 'No notes imported'
                          : summary.insertedIntoCurrent
                            ? `Inserted ${summary.importedCount} ${summary.importedCount === 1 ? 'file' : 'files'} into "${summary.destinationLabel}"`
                            : `Imported ${summary.importedCount} ${summary.importedCount === 1 ? 'note' : 'notes'} into "${summary.destinationLabel}"`}
                      </p>
                      {summary.warnings.length > 0 && (
                        <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                          {summary.warnings.map((w, idx) => (
                            <li key={idx}>{w}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={resetImportState}
                      className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Import More
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-cyan-600 text-white text-sm font-medium hover:bg-slate-800 dark:hover:bg-cyan-700"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Smart Dropzone */}
                  {queuedFiles.length === 0 ? (
                    <div
                      onDragEnter={handleDragEnter}
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      data-testid="import-dropzone"
                      className={`rounded-xl border-2 border-dashed p-7 sm:p-9 text-center transition-colors ${
                        isDragging
                          ? 'border-cyan-600 bg-cyan-50/70 dark:bg-cyan-950/30'
                          : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40'
                      }`}
                    >
                      <div className="mx-auto w-11 h-11 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center mb-3 shadow-xs">
                        <Download
                          className={`w-5 h-5 ${
                            isDragging
                              ? 'text-cyan-600 dark:text-cyan-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {isDragging
                          ? 'Drop files to add to queue'
                          : 'Drag & drop files here'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Or choose one or multiple files from your computer
                      </p>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700 text-white text-xs font-semibold transition-colors"
                      >
                        <FolderOpen className="w-4 h-4" aria-hidden="true" />
                        <span>Browse Files</span>
                      </button>

                      {/* Supported Format Chips */}
                      <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5">
                        {SUPPORTED_IMPORT_CHIPS.map((ext) => (
                          <span
                            key={ext}
                            className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px] text-slate-600 dark:text-slate-300"
                          >
                            {ext}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : (
                    /* File Queue View */
                    <div
                      onDragEnter={handleDragEnter}
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      className={`rounded-xl border transition-colors ${
                        isDragging
                          ? 'border-cyan-600 bg-cyan-50/40 dark:bg-cyan-950/20'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          File Queue ({queuedFiles.length})
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => fileInputRef.current?.click()}
                          className="text-xs font-medium text-cyan-700 dark:text-cyan-400 hover:underline disabled:opacity-50"
                        >
                          + Add more
                        </button>
                      </div>

                      <ul
                        data-testid="import-file-queue"
                        className="divide-y divide-slate-200/80 dark:divide-slate-800 max-h-48 overflow-y-auto"
                      >
                        {queuedFiles.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-3 px-4 py-2.5 bg-white/80 dark:bg-slate-900/60"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {renderQueueIcon(item.format)}
                              <div className="min-w-0">
                                <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                  {item.file.name}
                                </p>
                                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                  {formatFileSize(item.file.size)}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                {formatQueueBadge(item.format)}
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleRemoveQueuedFile(item.id)}
                                aria-label={`Remove ${item.file.name}`}
                                className="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {rejectedWarning && (
                    <div
                      role="status"
                      className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{rejectedWarning}</span>
                    </div>
                  )}

                  {/* Destination Mode */}
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Destination
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={destinationMode === 'new'}
                        disabled={busy}
                        onClick={() => setDestinationMode('new')}
                        className={`text-left rounded-xl border p-3.5 transition-colors disabled:opacity-60 ${
                          destinationMode === 'new'
                            ? 'border-cyan-600 bg-cyan-50/60 dark:bg-cyan-950/30'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <FilePlus2
                            className={`w-4 h-4 shrink-0 ${
                              destinationMode === 'new'
                                ? 'text-cyan-700 dark:text-cyan-400'
                                : 'text-slate-500'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Create as New Note(s)
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          Save each imported file into a notebook.
                        </p>
                      </button>

                      <button
                        type="button"
                        role="radio"
                        aria-checked={destinationMode === 'insert'}
                        disabled={busy || !canUseInsertMode}
                        onClick={() => setDestinationMode('insert')}
                        className={`text-left rounded-xl border p-3.5 transition-colors ${
                          !canUseInsertMode
                            ? 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 opacity-55 cursor-not-allowed'
                            : destinationMode === 'insert'
                              ? 'border-cyan-600 bg-cyan-50/60 dark:bg-cyan-950/30'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <FileText
                            className={`w-4 h-4 shrink-0 ${
                              destinationMode === 'insert'
                                ? 'text-cyan-700 dark:text-cyan-400'
                                : 'text-slate-500'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Insert into Current Note
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          {hasZipQueued
                            ? 'Unavailable while a .zip archive is queued.'
                            : !canInsertIntoCurrent
                              ? currentNote?.trashedAt !== null && currentNote
                                ? 'Restore the trashed note first to insert content.'
                                : 'Open an editable note first to append content.'
                              : `Appends to "${currentNote?.title?.trim() || 'Untitled Note'}".`}
                        </p>
                      </button>
                    </div>

                    {destinationMode === 'new' && (
                      <div className="pt-1 flex flex-col sm:flex-row sm:items-center gap-2">
                        <label
                          htmlFor="import-target-notebook"
                          className="text-xs font-medium text-slate-600 dark:text-slate-300 shrink-0"
                        >
                          Target notebook
                        </label>
                        <select
                          id="import-target-notebook"
                          value={targetNotebookChoice}
                          disabled={busy}
                          onChange={(e) =>
                            setTargetNotebookChoice(e.target.value)
                          }
                          className="flex-1 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600 disabled:opacity-60"
                        >
                          {notebooks.map((nb) => (
                            <option key={nb.id} value={nb.id}>
                              {nb.name}
                              {nb.id === activeNotebook?.id ? ' (active)' : ''}
                            </option>
                          ))}
                          {hasZipQueued && (
                            <option value={ZIP_NEW_NOTEBOOK_OPTION}>
                              New Notebook: &ldquo;{zipDerivedNotebookName}
                              &rdquo; (from ZIP)
                            </option>
                          )}
                        </select>
                      </div>
                    )}
                  </div>

                  {importError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300"
                    >
                      {importError}
                    </div>
                  )}

                  {/* Import Footer Actions */}
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {progressText ||
                        (queuedFiles.length > 0
                          ? 'Ready to import locally.'
                          : 'No files selected yet.')}
                    </span>

                    <div className="flex items-center gap-2 ml-auto">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={onClose}
                        className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy || queuedFiles.length === 0}
                        onClick={() => void handleRunImport()}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700 text-white disabled:opacity-45 disabled:pointer-events-none transition-colors"
                      >
                        {busy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                        <span>
                          {busy
                            ? progressText || 'Importing…'
                            : getImportButtonLabel(queuedFiles.length)}
                        </span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            /* Export Tab */
            <div className="space-y-5" role="tabpanel" aria-label="Export options">
              {/* Step 1 — Scope Pills */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  1. Choose what to export
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-pressed={exportScope === 'note'}
                    disabled={!canExportNote}
                    onClick={() => setExportScope('note')}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                      !canExportNote
                        ? 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 text-slate-400 cursor-not-allowed'
                        : exportScope === 'note'
                          ? 'border-cyan-600 bg-cyan-50 dark:bg-cyan-950/50 text-cyan-800 dark:text-cyan-200'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>This Note</span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={exportScope === 'notebook'}
                    disabled={!canExportNotebook}
                    onClick={() => setExportScope('notebook')}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                      !canExportNotebook
                        ? 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 text-slate-400 cursor-not-allowed'
                        : exportScope === 'notebook'
                          ? 'border-cyan-600 bg-cyan-50 dark:bg-cyan-950/50 text-cyan-800 dark:text-cyan-200'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      Current Notebook
                      {effectiveExportNotebook
                        ? `: ${effectiveExportNotebook.name} (${exportNotebookNotes.length})`
                        : ''}
                    </span>
                  </button>
                </div>

                {!canExportNote && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Open a note to enable &ldquo;This Note&rdquo; export.
                  </p>
                )}
              </div>

              {/* Step 2 — Format Card Grid */}
              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  2. Pick a format
                </div>

                {exportScopeDisabled ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No active notes available to export in this scope.
                  </div>
                ) : (
                  <div
                    data-testid="export-format-grid"
                    className="grid grid-cols-2 sm:grid-cols-3 gap-2.5"
                  >
                    {activeExportCards.map((card) => (
                      <button
                        key={`${exportScope}-${card.id}`}
                        type="button"
                        onClick={() => handleExportCardClick(card)}
                        className="group text-left rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/70 hover:border-cyan-600 dark:hover:border-cyan-500 hover:bg-cyan-50/40 dark:hover:bg-cyan-950/30 p-3.5 transition-all flex flex-col gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600/50"
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          {renderExportCardIcon(card.icon)}
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            {card.badge}
                          </span>
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                            {card.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                            {card.subtitle}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Choose any downloadable format to preview options before saving.
                </p>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                >
                  Close
                </button>
              </div>
            </div>
          )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
