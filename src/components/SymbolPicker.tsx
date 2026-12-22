import {useEffect, useMemo, useRef, useState} from 'react';
import {Search, X} from 'lucide-react';
import {
  SCIENTIFIC_SYMBOLS,
  SYMBOL_CATEGORIES,
  type SymbolCategoryId,
} from '../data/symbols';

interface SymbolPickerProps {
  isOpen: boolean;
  recentSymbols: string[];
  onSelectSymbol: (char: string) => void;
  onClose: () => void;
}

export function SymbolPicker({
  isOpen,
  recentSymbols,
  onSelectSymbol,
  onClose,
}: SymbolPickerProps) {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<
    SymbolCategoryId | 'all'
  >('chemistry');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    const t = setTimeout(() => searchInputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen, onClose]);

  const filteredSymbols = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SCIENTIFIC_SYMBOLS.filter((sym) => {
      if (!q && activeCategory !== 'all' && sym.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        sym.char.toLowerCase().includes(q) ||
        sym.label.toLowerCase().includes(q) ||
        sym.keywords.toLowerCase().includes(q)
      );
    });
  }, [query, activeCategory]);

  if (!isOpen) return null;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label="Insert scientific or special symbol"
      className="absolute left-0 top-full z-40 mt-1.5 w-[340px] sm:w-[390px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-3"
    >
      <div className="flex items-center gap-2 mb-2.5">
        <div className="relative flex-1">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search symbols (e.g. delta, arrow, micro)..."
            aria-label="Search symbols"
            className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close symbol picker"
          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {recentSymbols.length > 0 && !query.trim() && (
        <div className="mb-2.5 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            Recently Used
          </div>
          <div className="flex flex-wrap gap-1">
            {recentSymbols.map((char) => (
              <button
                key={`recent-${char}`}
                type="button"
                onClick={() => onSelectSymbol(char)}
                title={`Insert ${char}`}
                aria-label={`Insert recent symbol ${char}`}
                className="min-w-[32px] h-8 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-100 hover:border-cyan-600 hover:bg-cyan-50 dark:hover:bg-cyan-950/50 transition-colors"
              >
                {char}
              </button>
            ))}
          </div>
        </div>
      )}

      {!query.trim() && (
        <div
          className="flex items-center gap-1 overflow-x-auto pb-2 mb-2 border-b border-slate-100 dark:border-slate-800"
          role="tablist"
          aria-label="Symbol categories"
        >
          {SYMBOL_CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveCategory(cat.id)}
                className={`px-2 py-1 text-[11px] font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-cyan-600 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {cat.label.split(' ')[0]}
              </button>
            );
          })}
        </div>
      )}

      {filteredSymbols.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
          No symbols match "{query}"
        </div>
      ) : (
        <div className="grid grid-cols-6 gap-1 max-h-56 overflow-y-auto pr-0.5">
          {filteredSymbols.map((sym, idx) => (
            <button
              key={`${sym.category}-${sym.char}-${idx}`}
              type="button"
              onClick={() => onSelectSymbol(sym.char)}
              title={`${sym.label} (${sym.char})`}
              aria-label={`Insert ${sym.label} ${sym.char}`}
              className="h-9 rounded-md border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-800/70 text-sm font-medium text-slate-800 dark:text-slate-100 hover:border-cyan-600 hover:bg-cyan-50 dark:hover:bg-cyan-950/60 transition-colors flex items-center justify-center"
            >
              {sym.char}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
