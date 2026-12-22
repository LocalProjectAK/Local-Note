import {useEffect, useRef, useState} from 'react';
import {ChevronDown, ChevronUp, Replace, X} from 'lucide-react';

interface FindReplaceBarProps {
  open: boolean;
  showReplace: boolean;
  query: string;
  caseSensitive: boolean;
  activeIndex: number;
  matchCount: number;
  readOnly?: boolean;
  onToggleShowReplace: () => void;
  onQueryChange: (nextQuery: string) => void;
  onToggleCaseSensitive: () => void;
  onPrevMatch: () => void;
  onNextMatch: () => void;
  onReplaceOne: (replacement: string) => void;
  onReplaceAll: (replacement: string) => void;
  onClose: () => void;
}

export function FindReplaceBar({
  open,
  showReplace,
  query,
  caseSensitive,
  activeIndex,
  matchCount,
  readOnly = false,
  onToggleShowReplace,
  onQueryChange,
  onToggleCaseSensitive,
  onPrevMatch,
  onNextMatch,
  onReplaceOne,
  onReplaceAll,
  onClose,
}: FindReplaceBarProps) {
  const [replacement, setReplacement] = useState('');
  const findInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => {
      findInputRef.current?.focus();
      findInputRef.current?.select();
    });
  }, [open, showReplace]);

  if (!open) return null;

  const counterText =
    matchCount > 0 ? `${activeIndex + 1} / ${matchCount}` : '0 / 0';

  const handleFindKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        onPrevMatch();
      } else {
        onNextMatch();
      }
    }
  };

  const handleReplaceKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === 'Enter' && !readOnly && matchCount > 0) {
      e.preventDefault();
      onReplaceOne(replacement);
    }
  };

  return (
    <div
      role="region"
      aria-label="Find and Replace"
      data-testid="find-replace-bar"
      className="no-print absolute top-3 right-4 z-30 w-[min(360px,calc(100%-2rem))] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-2.5 space-y-2"
    >
      <div className="flex items-center gap-1.5">
        {!readOnly && (
          <button
            type="button"
            onClick={onToggleShowReplace}
            aria-expanded={showReplace}
            aria-label={showReplace ? 'Hide replace options' : 'Show replace options'}
            title={showReplace ? 'Hide Replace' : 'Show Replace (Ctrl+H)'}
            className={`inline-flex items-center justify-center w-7 h-7 rounded-md text-xs shrink-0 transition-colors ${
              showReplace
                ? 'bg-cyan-50 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300'
                : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Replace className="w-3.5 h-3.5" />
          </button>
        )}

        <input
          ref={findInputRef}
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={handleFindKeyDown}
          placeholder="Find in note…"
          aria-label="Find in note"
          className="flex-1 min-w-0 h-8 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
        />

        <button
          type="button"
          onClick={onToggleCaseSensitive}
          aria-pressed={caseSensitive}
          aria-label="Match case"
          title="Case sensitive (Aa)"
          className={`inline-flex items-center justify-center h-7 px-1.5 rounded-md text-[11px] font-semibold border shrink-0 transition-colors ${
            caseSensitive
              ? 'border-cyan-600 bg-cyan-50 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-200'
              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Aa
        </button>

        <span
          data-testid="find-match-counter"
          className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 min-w-[42px] text-center shrink-0"
        >
          {counterText}
        </span>

        <button
          type="button"
          onClick={onPrevMatch}
          disabled={matchCount === 0}
          aria-label="Previous match"
          title="Previous match (Shift+Enter)"
          className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none shrink-0"
        >
          <ChevronUp className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onNextMatch}
          disabled={matchCount === 0}
          aria-label="Next match"
          title="Next match (Enter)"
          className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none shrink-0"
        >
          <ChevronDown className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close find and replace"
          title="Close (Esc)"
          className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {showReplace && !readOnly && (
        <div className="flex items-center gap-1.5 pt-0.5">
          <input
            type="text"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            onKeyDown={handleReplaceKeyDown}
            placeholder="Replace with…"
            aria-label="Replace with"
            className="flex-1 min-w-0 h-8 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
          />

          <button
            type="button"
            onClick={() => onReplaceOne(replacement)}
            disabled={matchCount === 0}
            className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap shrink-0"
          >
            Replace
          </button>

          <button
            type="button"
            onClick={() => onReplaceAll(replacement)}
            disabled={matchCount === 0}
            className="h-7 px-2.5 rounded-md bg-slate-900 dark:bg-cyan-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-cyan-700 disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap shrink-0"
          >
            Replace All
          </button>
        </div>
      )}
    </div>
  );
}
