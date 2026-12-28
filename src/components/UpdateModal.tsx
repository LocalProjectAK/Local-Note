import {useEffect} from 'react';
import {createPortal} from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  formatTransferBytes,
  type UpdateDownloadProgress,
} from '../utils/pwaUpdateUtils';

export type UpdateModalPhase =
  | 'available'
  | 'downloading'
  | 'error'
  | 'ready'
  | 'applying';

interface UpdateModalProps {
  open: boolean;
  phase: UpdateModalPhase;
  progress: UpdateDownloadProgress | null;
  errorMessage: string | null;
  onAgree: () => void;
  onCancel: () => void;
  onIgnore: () => void;
  onReloadNow: () => void;
}

export function UpdateModal({
  open,
  phase,
  progress,
  errorMessage,
  onAgree,
  onCancel,
  onIgnore,
  onReloadNow,
}: UpdateModalProps) {
  const canDismiss = phase === 'available' || phase === 'error';

  useEffect(() => {
    if (!open || !canDismiss) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onIgnore();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, canDismiss, onIgnore]);

  if (!open) return null;

  const isReadyOrApplying = phase === 'ready' || phase === 'applying';
  const percent = progress?.percent ?? 0;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-update-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && canDismiss) {
          onIgnore();
        }
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                isReadyOrApplying
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                  : phase === 'error'
                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
                    : 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-400'
              }`}
            >
              {isReadyOrApplying ? (
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              ) : phase === 'downloading' ? (
                <Download className="w-4 h-4" aria-hidden="true" />
              ) : phase === 'error' ? (
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="app-update-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {phase === 'available'
                  ? 'Update Available'
                  : phase === 'downloading'
                    ? 'Downloading Update'
                    : phase === 'error'
                      ? 'Update Download Failed'
                      : 'Almost done!'}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {phase === 'available'
                  ? 'A newer version of Local Note is ready on the server. Updating downloads the new app files first, then asks you to reload to apply them.'
                  : phase === 'downloading'
                    ? 'Downloading verified app files to a temporary staging cache. Your current version stays untouched until you reload.'
                    : phase === 'error'
                      ? 'The download could not be completed. The temporary staging cache was cleared and your current installed version was kept.'
                      : 'All new app files have been downloaded. In order to apply the new update, you must reload the app.'}
              </p>
            </div>
          </div>

          {canDismiss && (
            <button
              type="button"
              onClick={onIgnore}
              aria-label="Close update dialog"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="px-6 py-3 space-y-3">
          {phase === 'downloading' && (
            <div
              data-testid="update-progress-section"
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-3.5 py-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span
                  data-testid="update-progress-label"
                  className="truncate font-medium text-slate-700 dark:text-slate-200"
                >
                  {progress && progress.totalFiles > 0
                    ? `Downloading ${Math.min(progress.completedFiles + 1, progress.totalFiles)} of ${progress.totalFiles} — ${progress.currentFile}`
                    : 'Preparing download…'}
                </span>
                <span
                  data-testid="update-progress-percent"
                  className="shrink-0 font-mono tabular-nums font-semibold text-cyan-700 dark:text-cyan-400"
                >
                  {percent}%
                </span>
              </div>

              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                aria-label="Update download progress"
                className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
              >
                <div
                  className="h-full rounded-full bg-cyan-600 dark:bg-cyan-500 transition-[width] duration-150"
                  style={{width: `${percent}%`}}
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>
                  {progress
                    ? `${progress.completedFiles} of ${progress.totalFiles} files verified`
                    : 'Starting…'}
                </span>
                <span data-testid="update-progress-bytes">
                  {progress && progress.receivedBytes > 0
                    ? `${formatTransferBytes(progress.receivedBytes)} downloaded`
                    : '0 B downloaded'}
                </span>
              </div>
            </div>
          )}

          {phase === 'error' && errorMessage && (
            <div
              role="alert"
              data-testid="update-modal-error"
              className="flex items-start gap-2 rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
            Your local notes, notebooks, images, snapshots, and encryption keys
            stored in IndexedDB stay untouched.
          </div>
        </div>

        {/* Footer Buttons */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/80 flex items-center justify-end gap-2.5">
          {phase === 'available' && (
            <>
              <button
                type="button"
                onClick={onIgnore}
                data-testid="update-ignore-btn"
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors"
              >
                Ignore
              </button>
              <button
                type="button"
                onClick={onAgree}
                data-testid="update-agree-btn"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-cyan-700 hover:bg-cyan-800 text-white transition-colors"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Agree</span>
              </button>
            </>
          )}

          {phase === 'downloading' && (
            <button
              type="button"
              onClick={onCancel}
              data-testid="update-cancel-btn"
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
          )}

          {phase === 'error' && (
            <>
              <button
                type="button"
                onClick={onIgnore}
                data-testid="update-close-btn"
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors"
              >
                Close
              </button>
              <button
                type="button"
                onClick={onAgree}
                data-testid="update-retry-btn"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-cyan-700 hover:bg-cyan-800 text-white transition-colors"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </>
          )}

          {isReadyOrApplying && (
            <button
              type="button"
              disabled={phase === 'applying'}
              onClick={onReloadNow}
              data-testid="update-reload-now-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-cyan-700 hover:bg-cyan-800 text-white disabled:opacity-70 transition-colors"
            >
              {phase === 'applying' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Applying update...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  <span>Reload Now</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
