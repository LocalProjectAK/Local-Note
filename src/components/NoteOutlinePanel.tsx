import {ListTree, X} from 'lucide-react';
import type {OutlineHeading} from '../utils/convenienceUtils';

interface NoteOutlinePanelProps {
  headings: OutlineHeading[];
  onSelectHeading: (pos: number) => void;
  onClose: () => void;
}

export function NoteOutlinePanel({
  headings,
  onSelectHeading,
  onClose,
}: NoteOutlinePanelProps) {
  return (
    <aside
      aria-label="Note outline"
      className="no-print flex w-56 shrink-0 flex-col border-l border-slate-200 bg-slate-50/75 dark:border-slate-800 dark:bg-slate-900/50">
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 dark:border-slate-800">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <ListTree className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
          <span>Outline</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close outline"
          aria-label="Close outline"
          className="rounded p-1 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {headings.length === 0 ? (
          <p className="px-2 py-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Add H1, H2, or H3 headings to build an outline.
          </p>
        ) : (
          <nav className="space-y-0.5">
            {headings.map((h) => {
              const indentClass =
                h.level === 1
                  ? 'pl-2 font-semibold text-slate-800 dark:text-slate-100'
                  : h.level === 2
                    ? 'pl-5 font-medium text-slate-700 dark:text-slate-200'
                    : 'pl-8 font-normal text-slate-600 dark:text-slate-300';
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onSelectHeading(h.pos)}
                  title={h.text}
                  className={`flex w-full items-start gap-1.5 rounded-md py-1.5 pr-2 text-left text-xs leading-snug transition hover:bg-slate-200/75 hover:text-cyan-700 dark:hover:bg-slate-800 dark:hover:text-cyan-300 ${indentClass}`}>
                  <span className="mt-0.5 shrink-0 font-mono text-[9.5px] font-medium text-slate-400 dark:text-slate-500">
                    H{h.level}
                  </span>
                  <span className="min-w-0 flex-1 break-words line-clamp-2">
                    {h.text || 'Untitled heading'}
                  </span>
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </aside>
  );
}
