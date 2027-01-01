import {Check, WifiOff, X} from 'lucide-react';

interface UpdateNoticeProps {
  upToDate: boolean;
  message: string | null;
  fading: boolean;
  onDismiss: () => void;
}

export function UpdateNotice({
  upToDate,
  message,
  fading,
  onDismiss,
}: UpdateNoticeProps) {
  return (
    <div
      role="status"
      data-testid="app-update-notice"
      className={`no-print fixed bottom-16 right-4 z-50 max-w-sm flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium shadow-lg transition-all duration-200 ease-out ${
        fading
          ? 'opacity-0 translate-y-1 pointer-events-none'
          : 'opacity-100 translate-y-0'
      } ${
        upToDate
          ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/90 text-emerald-800 dark:text-emerald-200'
          : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/90 text-amber-900 dark:text-amber-200'
      }`}
    >
      {upToDate ? (
        <Check className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <WifiOff className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
      )}
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss update message"
        className="ml-1 p-0.5 rounded opacity-70 hover:opacity-100"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
