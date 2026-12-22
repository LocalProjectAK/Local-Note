import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {AlertTriangle, Trash2, X} from 'lucide-react';
import type {Notebook, TrashRetentionDays} from '../types/notebook';
import {TrashRetentionSlider} from './TrashRetentionSlider';

interface DeleteNotebookModalProps {
  open: boolean;
  notebook: Notebook | null;
  noteCount: number;
  initialDays: TrashRetentionDays;
  skipPrompt: boolean;
  onConfirm: (days: TrashRetentionDays, skipFuturePrompts: boolean) => void;
  onCancel: () => void;
}

export function DeleteNotebookModal({
  open,
  notebook,
  noteCount,
  initialDays,
  skipPrompt,
  onConfirm,
  onCancel,
}: DeleteNotebookModalProps) {
  const [selectedDays, setSelectedDays] =
    useState<TrashRetentionDays>(initialDays);
  const [neverAskAgain, setNeverAskAgain] = useState(skipPrompt);

  useEffect(() => {
    if (!open) return;
    setSelectedDays(initialDays);
    setNeverAskAgain(false);
  }, [open, initialDays]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onCancel]);

  if (!open || !notebook) return null;

  const hasNotes = noteCount > 0;
  const showRetentionControls = hasNotes && !skipPrompt;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-notebook-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onCancel();
        }
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="delete-notebook-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Delete Notebook &ldquo;{notebook.name}&rdquo;?
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {hasNotes
                  ? `This notebook contains ${noteCount} note${
                      noteCount === 1 ? '' : 's'
                    }. Deleting the notebook will move those notes to Trash.`
                  : 'This empty notebook will be removed permanently.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Close delete notebook dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Retention Timer Section */}
        {hasNotes && (
          <div className="px-6 pt-2 pb-4 space-y-4">
            {showRetentionControls ? (
              <>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      Auto-delete moved notes after
                    </span>
                    <span className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {selectedDays} days
                    </span>
                  </div>
                  <TrashRetentionSlider
                    value={selectedDays}
                    onChange={setSelectedDays}
                  />
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={neverAskAgain}
                    onChange={(e) => setNeverAskAgain(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-cyan-700 shrink-0"
                  />
                  <span>
                    <span className="block text-xs font-medium text-slate-800 dark:text-slate-200">
                      Never ask me again
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      You can still change this timer anytime in Trash.
                    </span>
                  </span>
                </label>
              </>
            ) : (
              <p className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                Moved notes will auto-delete after {initialDays} days
                (changeable in Trash).
              </p>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/80 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() =>
              onConfirm(
                showRetentionControls ? selectedDays : initialDays,
                showRetentionControls ? neverAskAgain : skipPrompt,
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-rose-600 hover:bg-rose-700 text-white transition-colors"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>Delete Notebook</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
