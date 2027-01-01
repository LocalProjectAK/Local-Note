import {
  ArrowLeft,
  Download,
  ListTree,
  Maximize2,
  Pin,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type {Note, Notebook} from '../types/notebook';
import {NoteActionsMenu} from './NoteActionsMenu';

interface EditorToolbarProps {
  note: Note;
  notebooks: Notebook[];
  outlineOpen: boolean;
  onBack: () => void;
  onTogglePin: () => void;
  onToggleOutline: () => void;
  onEnterFocus: () => void;
  onImport: () => void;
  onExport: () => void;
  onRestore: () => void;
  onDeleteForever: () => void;
  onCopy: () => void;
  onDuplicate: () => void;
  onMove: (notebookId: string) => void;
  onOpenHistory: () => void;
  onTrash: () => void;
}

export function EditorToolbar({
  note,
  notebooks,
  outlineOpen,
  onBack,
  onTogglePin,
  onToggleOutline,
  onEnterFocus,
  onImport,
  onExport,
  onRestore,
  onDeleteForever,
  onCopy,
  onDuplicate,
  onMove,
  onOpenHistory,
  onTrash,
}: EditorToolbarProps) {
  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-2 px-4 sm:px-8 py-2.5 border-b border-slate-200 dark:border-slate-800">
      <div className="flex items-center gap-2 min-w-0 shrink-0">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to note list"
          className="md:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
      </div>

      <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 ml-auto">
        {note.trashedAt === null && (
          <button
            type="button"
            onClick={onTogglePin}
            aria-label={note.isPinned ? 'Unpin note' : 'Pin note'}
            aria-pressed={Boolean(note.isPinned)}
            title={
              note.isPinned ? 'Unpin from top of list' : 'Pin to top of list'
            }
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              note.isPinned
                ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {note.isPinned ? 'Pinned' : 'Pin'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleOutline}
          aria-label="Note outline"
          aria-pressed={outlineOpen}
          title="Toggle H1 / H2 / H3 note outline"
          className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            outlineOpen
              ? 'border-cyan-300 dark:border-cyan-800 bg-cyan-50 dark:bg-cyan-950/50 text-cyan-800 dark:text-cyan-300'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
          }`}
        >
          <ListTree className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Outline</span>
        </button>

        <button
          type="button"
          onClick={onEnterFocus}
          aria-label="Focus Mode"
          title="Focus Mode (Ctrl+Shift+F / Cmd+Shift+F)"
          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Focus</span>
        </button>

        <button
          type="button"
          onClick={onImport}
          aria-haspopup="dialog"
          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Import</span>
        </button>

        <button
          type="button"
          onClick={onExport}
          aria-haspopup="dialog"
          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
        >
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Export</span>
        </button>

        {note.trashedAt !== null && (
          <>
            <button
              type="button"
              onClick={onRestore}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-medium whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore</span>
            </button>
            <button
              type="button"
              onClick={onDeleteForever}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Forever</span>
            </button>
          </>
        )}

        <NoteActionsMenu
          note={note}
          notebooks={notebooks}
          onCopy={onCopy}
          onDuplicate={onDuplicate}
          onMove={onMove}
          onOpenHistory={onOpenHistory}
          onTrash={onTrash}
        />
      </div>
    </div>
  );
}
