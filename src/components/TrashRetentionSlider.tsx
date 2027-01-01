import {useRef} from 'react';
import type {TrashRetentionDays} from '../types/notebook';
import {TRASH_RETENTION_STOPS} from '../utils/trashUtils';

interface TrashRetentionSliderProps {
  value: TrashRetentionDays;
  onChange: (days: TrashRetentionDays) => void;
  ariaLabel?: string;
}

const STOP_POS_CLASSES = [
  'left-0',
  'left-[33.333%]',
  'left-[66.667%]',
  'left-full',
] as const;

const FILL_WIDTH_CLASSES = [
  'w-[28px]',
  'w-[calc(28px+(100%-28px)*0.333333)]',
  'w-[calc(28px+(100%-28px)*0.666667)]',
  'w-full',
] as const;

export function TrashRetentionSlider({
  value,
  onChange,
  ariaLabel = 'Trash auto-delete retention period',
}: TrashRetentionSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const activeIndex = Math.max(0, TRASH_RETENTION_STOPS.indexOf(value));

  const pickStopFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;

    // Inner track is inset by 14px on left & right (28px total)
    const usableWidth = Math.max(1, rect.width - 28);
    const ratio = Math.min(
      1,
      Math.max(0, (clientX - (rect.left + 14)) / usableWidth),
    );
    const idx = Math.round(ratio * (TRASH_RETENTION_STOPS.length - 1));
    const next = TRASH_RETENTION_STOPS[idx];
    if (next !== value) {
      onChange(next);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      const prevIdx = Math.max(0, activeIndex - 1);
      onChange(TRASH_RETENTION_STOPS[prevIdx]);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      const nextIdx = Math.min(
        TRASH_RETENTION_STOPS.length - 1,
        activeIndex + 1,
      );
      onChange(TRASH_RETENTION_STOPS[nextIdx]);
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(TRASH_RETENTION_STOPS[0]);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(TRASH_RETENTION_STOPS[TRASH_RETENTION_STOPS.length - 1]);
    }
  };

  return (
    <div className="w-full select-none">
      {/* Labels row directly above the pill */}
      <div className="flex items-center justify-between mb-2">
        {TRASH_RETENTION_STOPS.map((days) => {
          const isActive = days === value;
          return (
            <button
              key={days}
              type="button"
              onClick={() => onChange(days)}
              aria-pressed={isActive}
              className={`text-xs leading-none transition-colors focus-visible:outline-none focus-visible:underline ${
                isActive
                  ? 'font-bold text-slate-900 dark:text-slate-100'
                  : 'font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {days} days
            </button>
          );
        })}
      </div>

      {/* Chunky 28px pill track with inset stop coordinate system */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={TRASH_RETENTION_STOPS.length - 1}
        aria-valuenow={activeIndex}
        aria-valuetext={`${value} days`}
        onKeyDown={handleKeyDown}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          pickStopFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          pickStopFromClientX(e.clientX);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        className="relative h-7 w-full rounded-full bg-slate-200/80 dark:bg-slate-700/80 cursor-pointer select-none overflow-hidden touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600/50"
      >
        {/* Active gradient pill fill flush at left/right caps (hidden at 3 days) */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute left-0 top-0 bottom-0 rounded-full bg-[linear-gradient(90deg,rgba(226,232,240,0.45)_0%,#7dd3fc_25%,#6ee7b7_50%,#fde68a_76%,#fb923c_100%)] dark:bg-[linear-gradient(90deg,rgba(71,85,105,0.45)_0%,#38bdf8_28%,#34d399_54%,#facc15_78%,#f97316_100%)] transition-all duration-200 ease-out ${FILL_WIDTH_CLASSES[activeIndex]} ${
            activeIndex === 0 ? 'opacity-0' : 'opacity-100'
          }`}
        />

        {/* Inset stop coordinate track (14px inset so 20px thumb keeps 4px breathing room) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-3.5 right-3.5"
        >
          {/* Subtle vertical tick marks */}
          {TRASH_RETENTION_STOPS.map((days, idx) => (
            <span
              key={days}
              className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-0.5 h-2 rounded-full ${
                STOP_POS_CLASSES[idx]
              } ${
                activeIndex > 0 && idx <= activeIndex
                  ? 'bg-white/60'
                  : 'bg-slate-500/50 dark:bg-slate-300/40'
              }`}
            />
          ))}

          {/* Plain circular white thumb (no colored border) */}
          <span
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-white shadow-sm transition-all duration-200 ease-out ${STOP_POS_CLASSES[activeIndex]}`}
          />
        </div>
      </div>
    </div>
  );
}
