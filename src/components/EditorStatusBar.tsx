import {Lock} from 'lucide-react';
import type {SaveState} from '../hooks/useNoteAutosave';
import {
  EDITOR_FONT_SIZE_PRESETS,
  formatSavedAgo,
  type EditorFontSize,
} from '../utils/convenienceUtils';

interface EditorStatusBarProps {
  stats: {words: number; chars: number};
  saveState: SaveState;
  savedAt: number;
  now: number;
  vaultEnabled: boolean;
  fontSize: EditorFontSize;
  onFontSizeChange: (size: EditorFontSize) => void;
}

export function EditorStatusBar({
  stats,
  saveState,
  savedAt,
  now,
  vaultEnabled,
  fontSize,
  onFontSizeChange,
}: EditorStatusBarProps) {
  return (
    <footer className="no-print px-4 sm:px-6 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
        <span className="font-mono">
          {stats.words} {stats.words === 1 ? 'word' : 'words'}
          <span aria-hidden="true" className="mx-1.5">
            ·
          </span>
          {stats.chars} {stats.chars === 1 ? 'char' : 'chars'}
        </span>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
          |
        </span>
        <span data-testid="save-status">
          {saveState === 'error' ? (
            <span
              role="alert"
              className="font-semibold text-rose-600 dark:text-rose-400"
            >
              Not saved. This device may be out of space. Copy your text
              somewhere safe.
            </span>
          ) : saveState === 'saving' ? (
            'Saving…'
          ) : (
            `Saved locally • ${formatSavedAgo(savedAt, now)}`
          )}
        </span>
        {vaultEnabled && (
          <>
            <span
              aria-hidden="true"
              className="text-slate-300 dark:text-slate-700"
            >
              |
            </span>
            <span
              title="Local AES-GCM vault encryption is active"
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-900/60"
            >
              <Lock className="w-2.5 h-2.5" aria-hidden="true" />
              <span>Encrypted</span>
            </span>
          </>
        )}
      </div>

      <div
        role="group"
        aria-label="Editor reading font size"
        className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-0.5 shrink-0"
      >
        {EDITOR_FONT_SIZE_PRESETS.map((preset) => {
          const active = fontSize === preset.value;
          return (
            <button
              key={preset.value}
              type="button"
              onClick={() => onFontSizeChange(preset.value)}
              aria-pressed={active}
              title={preset.title}
              className={`px-2 py-0.5 rounded text-[11px] font-medium leading-tight transition-colors ${
                active
                  ? 'bg-cyan-700 text-white dark:bg-cyan-600'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </footer>
  );
}
