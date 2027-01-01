import type {Dispatch, RefObject, SetStateAction} from 'react';
import {Hash, Pencil, Plus, Search, Trash2, X} from 'lucide-react';
import type {Notebook, SidebarFilter} from '../types/notebook';
import {LocalStorageMeter} from './LocalStorageMeter';
import {NotebookIconGlyph, getNotebookColorMeta} from './NotebookIcons';
import {NOTE_DRAG_MIME, type DraggedNote} from './NoteListItem';

interface SidebarProps {
  notebooks: Notebook[];
  noteCounts: Map<string, number>;
  tagsWithCounts: Array<{tag: string; count: number}>;
  activeNotesCount: number;
  trashNotesCount: number;
  filter: SidebarFilter;
  onSelectFilter: (filter: SidebarFilter) => void;
  onOpenTrash: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onCreateNotebook: () => void;
  onEditNotebook: (notebook: Notebook) => void;
  onDeleteNotebook: (notebook: Notebook) => void;
  draggingNoteRef: RefObject<DraggedNote | null>;
  dragOverNotebookId: string | null;
  setDragOverNotebookId: Dispatch<SetStateAction<string | null>>;
  onDropNote: (noteId: string, notebookId: string) => void;
  storageRefreshToken: number;
}

export function Sidebar({
  notebooks,
  noteCounts,
  tagsWithCounts,
  activeNotesCount,
  trashNotesCount,
  filter,
  onSelectFilter,
  onOpenTrash,
  searchQuery,
  onSearchChange,
  onCreateNotebook,
  onEditNotebook,
  onDeleteNotebook,
  draggingNoteRef,
  dragOverNotebookId,
  setDragOverNotebookId,
  onDropNote,
  storageRefreshToken,
}: SidebarProps) {
  return (
    <aside
      aria-label="Notebooks and Search"
      className="no-print w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/70 flex flex-col min-h-0 max-md:fixed max-md:inset-y-0 max-md:top-14 max-md:left-0 max-md:z-30 max-md:bg-white max-md:dark:bg-slate-900 max-md:shadow-xl"
    >
      <div className="p-3 border-b border-slate-200 dark:border-slate-800">
        <div className="relative">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search notes, H₂O…"
            aria-label="Search notes"
            className="w-full pl-8 pr-7 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto p-2.5 space-y-5">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => onSelectFilter({type: 'all'})}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
              filter.type === 'all'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/60'
            }`}
          >
            <span className="truncate">All Notes</span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {activeNotesCount}
            </span>
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between px-2 mb-1.5">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Notebooks
            </span>
            <button
              type="button"
              onClick={onCreateNotebook}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-cyan-700 dark:text-cyan-400 hover:bg-cyan-50 dark:hover:bg-cyan-950/50"
              aria-label="Create new notebook"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>

          <div className="space-y-1">
            {notebooks.map((nb) => {
              const isSelected =
                filter.type === 'notebook' && filter.notebookId === nb.id;
              const isDropTarget = dragOverNotebookId === nb.id;
              const colorMeta = getNotebookColorMeta(nb.color);
              const count = noteCounts.get(nb.id) ?? 0;

              return (
                <div
                  key={nb.id}
                  data-testid={`sidebar-notebook-${nb.id}`}
                  onDragOver={(e) => {
                    if (
                      !Array.from(e.dataTransfer.types).includes(NOTE_DRAG_MIME)
                    ) {
                      return;
                    }
                    if (draggingNoteRef.current?.notebookId === nb.id) {
                      return;
                    }
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverNotebookId !== nb.id) {
                      setDragOverNotebookId(nb.id);
                    }
                  }}
                  onDragLeave={(e) => {
                    if (
                      !e.currentTarget.contains(e.relatedTarget as Node | null)
                    ) {
                      setDragOverNotebookId((curr) =>
                        curr === nb.id ? null : curr,
                      );
                    }
                  }}
                  onDrop={(e) => {
                    const droppedId = e.dataTransfer.getData(NOTE_DRAG_MIME);
                    if (!droppedId) return;
                    e.preventDefault();
                    setDragOverNotebookId(null);
                    draggingNoteRef.current = null;
                    onDropNote(droppedId, nb.id);
                  }}
                  className={`group flex items-center gap-1 rounded-lg pr-1 transition-all ${
                    isDropTarget
                      ? 'bg-cyan-50 dark:bg-cyan-950/55 ring-2 ring-cyan-500/80'
                      : isSelected
                        ? 'bg-white dark:bg-slate-800 shadow-xs border border-slate-200/80 dark:border-slate-700'
                        : 'hover:bg-white/70 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      onSelectFilter({type: 'notebook', notebookId: nb.id})
                    }
                    className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-2 text-left text-sm font-medium text-slate-800 dark:text-slate-200"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className={`shrink-0 ${colorMeta.textClass}`}>
                        <NotebookIconGlyph icon={nb.icon} className="w-4 h-4" />
                      </span>
                      <span className="truncate">{nb.name}</span>
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {count}
                    </span>
                  </button>

                  <div className="flex items-center opacity-0 group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100 transition-opacity shrink-0">
                    <button
                      type="button"
                      onClick={() => onEditNotebook(nb)}
                      aria-label={`Rename notebook ${nb.name}`}
                      title="Rename or customize notebook"
                      className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteNotebook(nb)}
                      aria-label={`Delete notebook ${nb.name}`}
                      title="Delete notebook"
                      className="p-1 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {tagsWithCounts.length > 0 && (
          <div
            data-testid="sidebar-tags-section"
            className="pt-2 border-t border-slate-200 dark:border-slate-800"
          >
            <div className="px-2 mb-1.5">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Tags
              </span>
            </div>
            <div className="space-y-0.5 max-h-48 overflow-y-auto">
              {tagsWithCounts.map(({tag, count}) => {
                const isSelected = filter.type === 'tag' && filter.tag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onSelectFilter({type: 'tag', tag})}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                      isSelected
                        ? 'bg-white dark:bg-slate-800 text-cyan-800 dark:text-cyan-200 shadow-xs border border-slate-200/80 dark:border-slate-700'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Hash
                        className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">{tag}</span>
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onOpenTrash}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
              filter.type === 'trash'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:bg-white/70 dark:hover:bg-slate-800/60'
            }`}
          >
            <span className="flex items-center gap-2">
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>Trash</span>
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {trashNotesCount}
            </span>
          </button>
        </div>
      </nav>

      <LocalStorageMeter refreshToken={storageRefreshToken} />
    </aside>
  );
}
