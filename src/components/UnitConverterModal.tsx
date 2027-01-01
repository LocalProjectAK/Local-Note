import {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Copy,
  CornerDownLeft,
  Ruler,
  X,
} from 'lucide-react';
import {
  UNIT_CATEGORIES,
  convertUnitValue,
  type UnitCategory,
} from '../utils/unitConverterUtils';

interface UnitConverterModalProps {
  open: boolean;
  onInsertResult: (text: string) => void;
  onNotify: (message: string) => void;
  onClose: () => void;
}

export function UnitConverterModal({
  open,
  onInsertResult,
  onNotify,
  onClose,
}: UnitConverterModalProps) {
  const [category, setCategory] = useState<UnitCategory>('temperature');
  const [rawValue, setRawValue] = useState('25');
  const [fromUnit, setFromUnit] = useState('C');
  const [toUnit, setToUnit] = useState('F');
  const inputRef = useRef<HTMLInputElement>(null);

  const activeCategory = useMemo(
    () =>
      UNIT_CATEGORIES.find((c) => c.id === category) ?? UNIT_CATEGORIES[0],
    [category],
  );

  useEffect(() => {
    if (!open) return;
    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 20);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  const handleCategoryChange = (nextCategory: UnitCategory) => {
    const def = UNIT_CATEGORIES.find((c) => c.id === nextCategory);
    if (!def) return;
    setCategory(nextCategory);
    setFromUnit(def.defaultFrom);
    setToUnit(def.defaultTo);
    setRawValue(nextCategory === 'temperature' ? '25' : '1');
  };

  const handleSwap = () => {
    setFromUnit(toUnit);
    setToUnit(fromUnit);
  };

  const result = useMemo(
    () => convertUnitValue(category, rawValue, fromUnit, toUnit),
    [category, rawValue, fromUnit, toUnit],
  );

  const toUnitMeta = activeCategory.units.find((u) => u.id === toUnit);

  const handleCopy = async () => {
    if (!result.expression) return;
    try {
      await navigator.clipboard.writeText(result.expression);
      onNotify('Copied conversion to clipboard');
    } catch {
      onNotify('Could not copy conversion');
    }
  };

  const handleInsert = () => {
    if (!result.expression) return;
    onInsertResult(result.expression);
    onClose();
  };

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Unit Converter"
        data-testid="unit-converter-modal"
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Ruler
              className="w-4 h-4 text-cyan-700 dark:text-cyan-400"
              aria-hidden="true"
            />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Unit Converter
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close unit converter"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Category Tabs */}
          <div
            role="tablist"
            aria-label="Unit categories"
            className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80"
          >
            {UNIT_CATEGORIES.map((cat) => {
              const active = cat.id === category;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleCategoryChange(cat.id)}
                  className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Input Value & Unit Controls */}
          <div className="space-y-3">
            <label className="block">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Value
              </span>
              <input
                ref={inputRef}
                type="number"
                step="any"
                value={rawValue}
                onChange={(e) => setRawValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && result.expression) {
                    e.preventDefault();
                    handleInsert();
                  }
                }}
                aria-label="Value to convert"
                placeholder="Enter number…"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
              />
            </label>

            <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
              <label className="block min-w-0">
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  From
                </span>
                <select
                  aria-label="From unit"
                  value={fromUnit}
                  onChange={(e) => setFromUnit(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
                >
                  {activeCategory.units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.label}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={handleSwap}
                title="Swap units"
                aria-label="Swap units"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
              >
                <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <label className="block min-w-0">
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  To
                </span>
                <select
                  aria-label="To unit"
                  value={toUnit}
                  onChange={(e) => setToUnit(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
                >
                  {activeCategory.units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Live Output */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-4 py-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Result
              </span>
              {result.expression && (
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                  {result.expression}
                </span>
              )}
            </div>
            <div
              data-testid="unit-converter-result"
              className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white break-all"
            >
              {result.formatted ? (
                <>
                  {result.formatted}{' '}
                  <span className="text-base font-medium text-slate-500 dark:text-slate-400">
                    {toUnitMeta?.symbol}
                  </span>
                </>
              ) : (
                <span className="text-slate-400 dark:text-slate-500">—</span>
              )}
            </div>
          </div>

          {result.warning && (
            <div
              role="alert"
              data-testid="unit-converter-warning"
              className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
            >
              <AlertTriangle
                className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
              <span>{result.warning}</span>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleCopy()}
              disabled={!result.expression}
              title="Copy conversion"
              aria-label="Copy conversion"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copy</span>
            </button>
            <button
              type="button"
              onClick={handleInsert}
              disabled={!result.expression}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-medium disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <CornerDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Insert into Note</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
