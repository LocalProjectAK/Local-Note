import {Download, X} from 'lucide-react';

interface InstallModalProps {
  open: boolean;
  isIOS: boolean;
  onClose: () => void;
}

export function InstallModal({open, isIOS, onClose}: InstallModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <Download className="w-5 h-5 text-cyan-700 dark:text-cyan-400" />
            <h2
              id="install-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Install Local Note Offline App
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
          Local Note works 100% offline once cached. Install it to your desktop
          or dock for instant launch without a browser address bar:
        </p>

        {isIOS ? (
          <ol className="space-y-2 text-sm text-slate-700 dark:text-slate-200 list-decimal pl-5">
            <li>
              Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
            </li>
            <li>
              Scroll down and choose <strong>Add to Home Screen</strong>.
            </li>
          </ol>
        ) : (
          <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3">
              <div className="font-semibold text-xs text-slate-900 dark:text-slate-100 mb-1">
                Chrome / Edge / Brave (Windows &amp; Mac)
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Click the <strong>Install app</strong> icon on the right side of
                the browser address bar, or open the browser menu (⋮) and select{' '}
                <strong>Install Local Note</strong>.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3">
              <div className="font-semibold text-xs text-slate-900 dark:text-slate-100 mb-1">
                Safari (macOS Sonoma+)
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Choose <strong>File → Add to Dock…</strong> from the Safari menu
                bar.
              </p>
            </div>
          </div>
        )}

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
