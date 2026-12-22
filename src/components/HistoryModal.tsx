import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {Clock, RotateCcw, X} from 'lucide-react';
import type {NoteSnapshot, StoredImage} from '../types/notebook';
import {sanitizeHtmlForPreview} from '../utils/exportUtils';
import {ImageUrlRegistry, resolveNoteImages} from '../utils/imageUtils';
import {formatRelativeTime} from '../utils/searchUtils';

interface HistoryModalProps {
  open: boolean;
  noteTitle: string;
  snapshots: NoteSnapshot[];
  loading: boolean;
  readOnly?: boolean;
  getImage: (imageId: string) => Promise<StoredImage | null>;
  onRestoreSnapshot: (snapshot: NoteSnapshot) => Promise<void>;
  onClose: () => void;
}

export function HistoryModal({
  open,
  noteTitle,
  snapshots,
  loading,
  readOnly = false,
  getImage,
  onRestoreSnapshot,
  onClose,
}: HistoryModalProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [resolvedPreviewHtml, setResolvedPreviewHtml] = useState<string>('');
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelectedId(snapshots[0]?.id ?? null);
    setRestoring(false);
  }, [open, snapshots]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !restoring) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, restoring, onClose]);

  const selectedSnapshot =
    snapshots.find((s) => s.id === selectedId) ?? snapshots[0] ?? null;

  useEffect(() => {
    if (!open || !selectedSnapshot) {
      setResolvedPreviewHtml('');
      return;
    }
    let active = true;
    const registry = new ImageUrlRegistry();
    resolveNoteImages(
      selectedSnapshot.contentHtml,
      getImage,
      'objectUrl',
      (img) => registry.acquire(img),
    ).then((res) => {
      if (active) {
        setResolvedPreviewHtml(sanitizeHtmlForPreview(res.html) || '<p></p>');
      } else {
        registry.revokeAll();
      }
    });

    return () => {
      active = false;
      registry.revokeAll();
    };
  }, [open, selectedSnapshot, getImage]);

  if (!open) return null;

  const handleRestore = async () => {
    if (!selectedSnapshot || readOnly || restoring) return;
    setRestoring(true);
    try {
      await onRestoreSnapshot(selectedSnapshot);
      onClose();
    } finally {
      setRestoring(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !restoring) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-4xl max-h-[88vh] h-[min(640px,88vh)] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Clock className="w-5 h-5 text-cyan-700 dark:text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <h2
                id="history-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
              >
                Version History — {noteTitle || 'Untitled Note'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Up to 10 local snapshots saved automatically when content changes (every 3 minutes).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={restoring}
            aria-label="Close version history"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {loading ? (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            Loading local snapshots…
          </div>
        ) : snapshots.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <Clock className="w-8 h-8 text-slate-300 dark:text-slate-600 mb-3" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              No saved versions yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
              Local snapshots are created automatically when you edit a note (at most once every 3 minutes).
            </p>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
            {/* Snapshot list */}
            <aside
              aria-label="Saved versions"
              className="w-full sm:w-64 shrink-0 border-b sm:border-b-0 sm:border-r border-slate-200 dark:border-slate-800 overflow-y-auto max-h-48 sm:max-h-none divide-y divide-slate-100 dark:divide-slate-800"
            >
              {snapshots.map((snap, idx) => {
                const isSelected = snap.id === selectedSnapshot?.id;
                return (
                  <button
                    key={snap.id}
                    type="button"
                    onClick={() => setSelectedId(snap.id)}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      isSelected
                        ? 'bg-cyan-50/80 dark:bg-cyan-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {formatRelativeTime(snap.createdAt)}
                      </span>
                      {idx === 0 && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          Latest
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {new Date(snap.createdAt).toLocaleString()}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 truncate mt-1">
                      {snap.title.trim() || 'Untitled Note'}
                    </div>
                  </button>
                );
              })}
            </aside>

            {/* Snapshot preview */}
            <div className="flex-1 min-w-0 overflow-y-auto p-6 bg-slate-50/50 dark:bg-slate-950/50">
              {selectedSnapshot && (
                <div className="max-w-2xl mx-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs">
                  <div className="pb-3 mb-4 border-b border-slate-200 dark:border-slate-800">
                    <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                      {selectedSnapshot.title.trim() || 'Untitled Note'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Saved {new Date(selectedSnapshot.createdAt).toLocaleString()}
                    </p>
                  </div>

                  <div
                    className="bn-editor prose-preview text-sm text-slate-800 dark:text-slate-200 leading-relaxed space-y-2 [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-lg [&_img]:my-2 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-300 [&_th]:dark:border-slate-700 [&_th]:bg-slate-100 [&_th]:dark:bg-slate-800 [&_th]:px-2.5 [&_th]:py-1.5 [&_td]:border [&_td]:border-slate-300 [&_td]:dark:border-slate-700 [&_td]:px-2.5 [&_td]:py-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_h1]:text-lg [&_h1]:font-bold [&_h2]:text-base [&_h2]:font-semibold"
                    dangerouslySetInnerHTML={{__html: resolvedPreviewHtml}}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {readOnly
              ? 'Restore this note from Trash before restoring a snapshot.'
              : 'Restoring saves a safety snapshot of your current note first.'}
          </span>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={restoring}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              Close
            </button>

            {snapshots.length > 0 && !readOnly && (
              <button
                type="button"
                onClick={() => void handleRestore()}
                disabled={!selectedSnapshot || restoring}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700 disabled:opacity-50"
              >
                <RotateCcw className="w-4 h-4" />
                <span>
                  {restoring ? 'Restoring…' : 'Restore This Version'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
