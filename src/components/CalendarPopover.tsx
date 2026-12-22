import {useEffect, useMemo, useRef, useState} from 'react';
import {CheckSquare, ChevronLeft, ChevronRight, CalendarDays, X} from 'lucide-react';
import {
  WEEKDAY_LABELS,
  buildMonthGrid,
  formatCalendarDate,
  formatMonthYearTitle,
  isSameCalendarDay,
  stepCalendarMonth,
  type CalendarDateFormat,
  type CalendarInsertMode,
} from '../utils/calendarUtils';

interface CalendarPopoverProps {
  isOpen: boolean;
  onSelectDate: (payload: {
    date: Date;
    formatted: string;
    mode: CalendarInsertMode;
  }) => void;
  onClose: () => void;
}

export function CalendarPopover({
  isOpen,
  onSelectDate,
  onClose,
}: CalendarPopoverProps) {
  const today = useMemo(() => new Date(), [isOpen]);
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [mode, setMode] = useState<CalendarInsertMode>('date');
  const [dateFormat, setDateFormat] = useState<CalendarDateFormat>('friendly');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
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
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen, onClose]);

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  if (!isOpen) return null;

  const samplePreview = formatCalendarDate(today, dateFormat);

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label="Insert date or dated checklist item"
      className="absolute right-0 top-full z-40 mt-1.5 w-[310px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-3"
    >
      {/* Mode Toggle Header */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div
          className="flex-1 grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800"
          role="tablist"
          aria-label="Calendar insert mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'date'}
            onClick={() => setMode('date')}
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              mode === 'date'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <CalendarDays className="w-3 h-3" aria-hidden="true" />
            <span>Insert Date</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'checklist'}
            onClick={() => setMode('checklist')}
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              mode === 'checklist'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <CheckSquare className="w-3 h-3" aria-hidden="true" />
            <span>Checklist</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close calendar picker"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Format & Helper */}
      <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-slate-100 dark:border-slate-800">
        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
          {mode === 'checklist'
            ? `Inserts ☐ ${samplePreview} —`
            : `Format: ${samplePreview}`}
        </span>
        <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0">
          <button
            type="button"
            onClick={() => setDateFormat('friendly')}
            aria-pressed={dateFormat === 'friendly'}
            className={`px-2 py-0.5 text-[10px] font-medium transition-colors ${
              dateFormat === 'friendly'
                ? 'bg-slate-900 text-white dark:bg-cyan-600'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            Short
          </button>
          <button
            type="button"
            onClick={() => setDateFormat('iso')}
            aria-pressed={dateFormat === 'iso'}
            className={`px-2 py-0.5 text-[10px] font-mono font-medium transition-colors ${
              dateFormat === 'iso'
                ? 'bg-slate-900 text-white dark:bg-cyan-600'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            ISO
          </button>
        </div>
      </div>

      {/* Month Navigation & Today Shortcut */}
      <div className="flex items-center justify-between gap-1 mb-2">
        <button
          type="button"
          onClick={() => {
            const next = stepCalendarMonth(viewYear, viewMonth, -1);
            setViewYear(next.year);
            setViewMonth(next.month);
          }}
          aria-label="Previous month"
          className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          {formatMonthYearTitle(viewYear, viewMonth)}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              setViewYear(now.getFullYear());
              setViewMonth(now.getMonth());
            }}
            className="px-2 py-1 rounded-md text-[11px] font-medium text-cyan-700 dark:text-cyan-400 hover:bg-cyan-50 dark:hover:bg-cyan-950/50"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => {
              const next = stepCalendarMonth(viewYear, viewMonth, 1);
              setViewYear(next.year);
              setViewMonth(next.month);
            }}
            aria-label="Next month"
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Weekday Row */}
      <div className="grid grid-cols-7 gap-0.5 mb-1 text-center">
        {WEEKDAY_LABELS.map((wd) => (
          <div
            key={wd}
            className="py-1 text-[10px] font-semibold text-slate-400 dark:text-slate-500"
          >
            {wd}
          </div>
        ))}
      </div>

      {/* 6x7 Day Grid */}
      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((cell) => {
          const cellDate = new Date(cell.year, cell.month, cell.day);
          const isToday = isSameCalendarDay(cellDate, today);
          const formatted = formatCalendarDate(cellDate, dateFormat);
          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() =>
                onSelectDate({
                  date: cellDate,
                  formatted,
                  mode,
                })
              }
              aria-label={`Select ${formatCalendarDate(cellDate, 'friendly')}`}
              className={`h-8 rounded-md text-xs font-mono tabular-nums transition-colors flex items-center justify-center ${
                isToday
                  ? 'bg-cyan-700 text-white font-bold hover:bg-cyan-800'
                  : cell.inCurrentMonth
                    ? 'text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                    : 'text-slate-400 dark:text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              {cell.day}
            </button>
          );
        })}
      </div>
    </div>
  );
}
