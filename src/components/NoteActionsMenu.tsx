import {useEffect, useRef, useState} from 'react';
import {
  ClipboardCopy,
  Clock,
  Copy,
  FolderInput,
  MoreHorizontal,
  Trash2,
} from 'lucide-react';
import type {Note, Notebook} from '../types/notebook';
import {NotebookIconGlyph, getNotebookColorMeta} from './NotebookIcons';

interface NoteActionsMenuProps {
  note: Note;
  notebooks: Notebook[];
  onCopy: () => void;
  onDuplicate: () => void;
  onMove: (notebookId: string) => void;
  onOpenHistory: () => void;
  onTrash: () => void;
}

export function NoteActionsMenu({
  note,
  notebooks,
  onCopy,
  onDuplicate,
  onMove,
  onOpenHistory,
  onTrash,
}: NoteActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const otherNotebooks = notebooks.filter((nb) => nb.id !== note.notebookId);

  useEffect(() => setOpen(false), [note.id, note.trashedAt]);

  useEffect(() => {
    if (!open) {
      setMoveOpen(false);
      return;
    }
    const handleOutside = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More note actions"
        title="More note actions"
        data-testid="note-more-menu-btn"
        className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
          open
            ? 'border-cyan-300 dark:border-cyan-800 bg-cyan-50 dark:bg-cyan-950/50 text-cyan-800 dark:text-cyan-300'
            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
        }`}
      >
        <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Note actions"
          data-testid="note-more-menu"
          className="absolute right-0 mt-1.5 w-52 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-30"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onCopy();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <ClipboardCopy
              className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400"
              aria-hidden="true"
            />
            <span>Copy Note</span>
          </button>

          {note.trashedAt === null && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onDuplicate();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Copy
                  className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400"
                  aria-hidden="true"
                />
                <span>Duplicate</span>
              </button>

              <button
                type="button"
                role="menuitem"
                aria-expanded={moveOpen}
                onClick={() => setMoveOpen((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <FolderInput
                    className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400"
                    aria-hidden="true"
                  />
                  <span className="truncate">Move to Notebook</span>
                </span>
                <span className="text-[10px] text-slate-400">
                  {moveOpen ? '▾' : '▸'}
                </span>
              </button>

              {moveOpen && (
                <div className="mx-1.5 my-1 rounded-md border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 py-1 max-h-44 overflow-y-auto">
                  {otherNotebooks.length === 0 ? (
                    <p className="px-2.5 py-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      No other notebooks yet.
                    </p>
                  ) : (
                    otherNotebooks.map((nb) => {
                      const colorMeta = getNotebookColorMeta(nb.color);
                      return (
                        <button
                          key={nb.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpen(false);

                            onMove(nb.id);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors"
                        >
                          <span className={`shrink-0 ${colorMeta.textClass}`}>
                            <NotebookIconGlyph
                              icon={nb.icon}
                              className="w-3.5 h-3.5"
                            />
                          </span>
                          <span className="truncate">{nb.name}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onOpenHistory();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Clock
              className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400"
              aria-hidden="true"
            />
            <span>History</span>
          </button>

          {note.trashedAt === null && (
            <>
              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onTrash();
                }}
                aria-label={`Move "${note.title || 'Untitled Note'}" to Trash`}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Trash</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
