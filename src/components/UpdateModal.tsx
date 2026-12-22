import {useEffect} from 'react';
import {createPortal} from 'react-dom';
import {AlertTriangle, Loader2, RefreshCw, X} from 'lucide-react';

interface UpdateModalProps {
  open: boolean;
  updating: boolean;
  errorMessage: string | null;
  onAgree: () => void;
  onIgnore: () => void;
}

export function UpdateModal({
  open,
  updating,
  errorMessage,
  onAgree,
  onIgnore,
}: UpdateModalProps) {
  useEffect(() => {
    if (!open || updating) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onIgnore();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, updating, onIgnore]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-update-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !updating) {
          onIgnore();
        }
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-400">
              <RefreshCw
                className={`w-4 h-4 ${updating ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0">
              <h2
                id="app-update-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Update Available
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                A newer version of Local Note is ready on the server. Updating
                downloads the new app files into your installed cache and
                reloads the app.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={updating}
            onClick={onIgnore}
            aria-label="Close update dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-3 space-y-3">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
            Your local notes, notebooks, images, snapshots, and encryption keys
            stored in IndexedDB stay untouched.
          </div>

          {errorMessage && (
            <div
              role="alert"
              data-testid="update-modal-error"
              className="flex items-start gap-2 rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/80 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={updating}
            onClick={onIgnore}
            data-testid="update-ignore-btn"
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            Ignore
          </button>
          <button
            type="button"
            disabled={updating}
            onClick={onAgree}
            data-testid="update-agree-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-cyan-700 hover:bg-cyan-800 text-white disabled:opacity-60 transition-colors"
          >
            {updating ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{updating ? 'Updating…' : 'Agree'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
