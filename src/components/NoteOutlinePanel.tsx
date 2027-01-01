import {useState} from 'react';
import {ChevronDown, ChevronRight, Link2, ListTree, X} from 'lucide-react';
import type {Notebook} from '../types/notebook';
import type {BacklinkItem} from '../utils/backlinksUtils';
import type {OutlineHeading} from '../utils/convenienceUtils';
import {NotebookIconGlyph, getNotebookColorMeta} from './NotebookIcons';

interface NoteOutlinePanelProps {
  headings: OutlineHeading[];
  backlinks?: BacklinkItem[];
  notebooksById?: Map<string, Notebook>;
  onSelectHeading: (pos: number) => void;
  onSelectBacklink?: (noteId: string) => void;
  onClose: () => void;
}

export function NoteOutlinePanel({
  headings,
  backlinks = [],
  notebooksById,
  onSelectHeading,
  onSelectBacklink,
  onClose,
}: NoteOutlinePanelProps) {
  const [backlinksExpanded, setBacklinksExpanded] = useState(true);

  return (
    <aside
      aria-label="Note outline"
      data-testid="note-outline-panel"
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

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2 flex flex-col gap-3">
        <div>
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

        {/* Collapsible Backlinks ("Linked from…") */}
        <section
          aria-label="Backlinks"
          data-testid="outline-backlinks-section"
          className="border-t border-slate-200 pt-2 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setBacklinksExpanded((prev) => !prev)}
            aria-expanded={backlinksExpanded}
            className="flex w-full items-center justify-between gap-1.5 rounded-md px-2 py-1.5 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-slate-800">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              {backlinksExpanded ? (
                <ChevronDown
                  className="h-3.5 w-3.5 shrink-0 text-slate-400"
                  aria-hidden="true"
                />
              ) : (
                <ChevronRight
                  className="h-3.5 w-3.5 shrink-0 text-slate-400"
                  aria-hidden="true"
                />
              )}
              <Link2
                className="h-3 w-3 shrink-0 text-cyan-600 dark:text-cyan-400"
                aria-hidden="true"
              />
              <span className="truncate">Linked from…</span>
            </span>
            {backlinks.length > 0 && (
              <span className="shrink-0 font-mono text-[10px] font-medium text-slate-500 dark:text-slate-400">
                {backlinks.length}
              </span>
            )}
          </button>

          {backlinksExpanded && (
            <div className="mt-1 space-y-0.5">
              {backlinks.length === 0 ? (
                <p className="px-2 py-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  No other notes link here yet.
                </p>
              ) : (
                backlinks.map((item) => {
                  const nb = notebooksById?.get(item.notebookId);
                  const colorMeta = nb ? getNotebookColorMeta(nb.color) : null;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectBacklink?.(item.id)}
                      title={`Open "${item.title}"`}
                      className="flex w-full flex-col items-start gap-1 rounded-md px-2 py-1.5 text-left transition hover:bg-slate-200/75 dark:hover:bg-slate-800">
                      <span className="w-full truncate text-xs font-medium text-slate-800 dark:text-slate-100">
                        {item.title}
                      </span>
                      {nb && (
                        <span className="inline-flex max-w-full items-center gap-1 rounded bg-slate-200/60 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          <span className={colorMeta?.badgeClass}>
                            <NotebookIconGlyph
                              icon={nb.icon}
                              className="h-2.5 w-2.5"
                            />
                          </span>
                          <span className="truncate">{nb.name}</span>
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
