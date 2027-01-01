import {useEffect, useMemo, useRef, useState} from 'react';
import {Link2, Search, X} from 'lucide-react';
import {
  NotebookIconGlyph,
  getNotebookColorMeta,
} from './NotebookIcons';
import type {Notebook} from '../types/notebook';

export interface LinkableNoteOption {
  id: string;
  title: string;
  notebookId: string;
}

interface NoteLinkPickerProps {
  open: boolean;
  notes: LinkableNoteOption[];
  notebooksById: Map<string, Notebook>;
  currentNoteId: string;
  onSelectNote: (note: {id: string; title: string}) => void;
  onClose: () => void;
}

export function NoteLinkPicker({
  open,
  notes,
  notebooksById,
  currentNoteId,
  onSelectNote,
  onClose,
}: NoteLinkPickerProps) {
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
    }, 10);

    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes
      .filter((note) => note.id !== currentNoteId)
      .filter((note) => {
        if (!q) return true;
        const title = (note.title || 'Untitled Note').toLowerCase();
        const nbName = (
          notebooksById.get(note.notebookId)?.name ?? ''
        ).toLowerCase();
        return title.includes(q) || nbName.includes(q);
      });
  }, [notes, currentNoteId, notebooksById, query]);

  if (!open) return null;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label="Insert internal note link"
      data-testid="note-link-picker"
      className="absolute left-0 top-full z-40 mt-1.5 w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-2"
    >
      <div className="flex items-center justify-between gap-2 px-1 pb-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
          <Link2 className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-400" aria-hidden="true" />
          <span>Link to Note</span>
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close note link picker"
          className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="relative mb-2">
        <Search
          className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search notes or notebook…"
          aria-label="Search notes to link"
          className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
        />
      </div>

      <div className="max-h-56 overflow-y-auto space-y-0.5">
        {filteredNotes.length === 0 ? (
          <p className="px-2 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
            {query.trim()
              ? 'No matching notes found.'
              : 'No other notes available to link.'}
          </p>
        ) : (
          filteredNotes.map((note) => {
            const title = note.title.trim() || 'Untitled Note';
            const nb = notebooksById.get(note.notebookId);
            const colorMeta = nb ? getNotebookColorMeta(nb.color) : null;
            return (
              <button
                key={note.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onSelectNote({id: note.id, title})}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <span className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                  {title}
                </span>
                {nb && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300 shrink-0 max-w-[7rem]">
                    <span className={colorMeta?.badgeClass}>
                      <NotebookIconGlyph icon={nb.icon} className="w-2.5 h-2.5" />
                    </span>
                    <span className="truncate">{nb.name}</span>
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
