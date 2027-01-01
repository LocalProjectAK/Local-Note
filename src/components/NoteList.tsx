import {ArrowUpDown, CheckSquare, SquarePen, Trash2} from 'lucide-react';
import type {useBulkActions} from '../hooks/useBulkActions';
import type {
  Note,
  NoteSortOrder,
  Notebook,
  SidebarFilter,
  TrashRetentionDays,
} from '../types/notebook';
import {SORT_OPTIONS, shouldBulkPin} from '../utils/organizationUtils';
import {BulkActionBar} from './BulkActionBar';
import {NoteListItem, type DraggedNote} from './NoteListItem';
import {TrashRetentionSlider} from './TrashRetentionSlider';

interface NoteListProps {
  title: string;
  hiddenOnMobile: boolean;
  visibleNotes: Note[];
  selectedNoteId: string | null;
  notebooks: Notebook[];
  notebooksById: Map<string, Notebook>;
  allTagNames: string[];
  filter: SidebarFilter;
  searchQuery: string;
  sortOrder: NoteSortOrder;
  onSortOrderChange: (order: NoteSortOrder) => void;
  trashNotesCount: number;
  retentionDays: TrashRetentionDays;
  onRetentionDaysChange: (days: TrashRetentionDays) => void;
  onEmptyTrash: () => void;
  onCreateNote: () => void;
  onOpenNote: (noteId: string) => void;
  onTogglePin: (note: Note) => void;
  onTrashNote: (noteId: string) => void;
  onDragStart: (dragged: DraggedNote) => void;
  onDragEnd: () => void;
  bulk: ReturnType<typeof useBulkActions>;
  onBulkExport: () => void;
  onBulkTrash: () => void;
}

export function NoteList({
  title,
  hiddenOnMobile,
  visibleNotes,
  selectedNoteId,
  notebooks,
  notebooksById,
  allTagNames,
  filter,
  searchQuery,
  sortOrder,
  onSortOrderChange,
  trashNotesCount,
  retentionDays,
  onRetentionDaysChange,
  onEmptyTrash,
  onCreateNote,
  onOpenNote,
  onTogglePin,
  onTrashNote,
  onDragStart,
  onDragEnd,
  bulk,
  onBulkExport,
  onBulkTrash,
}: NoteListProps) {
  return (
    <section
      aria-label="Note list"
      className={`no-print w-full md:w-72 lg:w-80 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-0 ${
        hiddenOnMobile ? 'hidden md:flex' : 'flex'
      }`}
    >
      <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {title}
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
            {visibleNotes.length} {visibleNotes.length === 1 ? 'note' : 'notes'}
          </span>
        </div>

        {filter.type === 'trash' ? (
          <div className="space-y-3">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Auto-delete after
                </span>
                <span className="text-[11px] font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                  {retentionDays} days
                </span>
              </div>
              <TrashRetentionSlider
                value={retentionDays}
                onChange={(days) => onRetentionDaysChange(days)}
              />
            </div>

            <button
              type="button"
              onClick={onEmptyTrash}
              disabled={trashNotesCount === 0}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-sm font-medium hover:bg-rose-100/70 dark:hover:bg-rose-950/60 disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              <span>Empty Trash</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <button
              type="button"
              onClick={onCreateNote}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700 text-white text-sm font-medium transition-colors shadow-xs"
            >
              <SquarePen className="w-4 h-4" />
              <span>+ New Note</span>
            </button>

            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <ArrowUpDown
                  className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400"
                  aria-hidden="true"
                />
                <select
                  aria-label="Sort notes"
                  data-testid="note-sort-select"
                  value={sortOrder}
                  onChange={(e) =>
                    onSortOrderChange(e.target.value as NoteSortOrder)
                  }
                  className="w-full h-8 pl-7 pr-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                aria-pressed={bulk.selectMode}
                aria-label="Toggle select mode"
                data-testid="toggle-select-mode"
                disabled={visibleNotes.length === 0 && !bulk.selectMode}
                onClick={() => {
                  if (bulk.selectMode) {
                    bulk.exitSelectMode();
                  } else {
                    bulk.enterSelectMode();
                  }
                }}
                className={`h-8 inline-flex items-center gap-1 px-2.5 rounded-md border text-xs font-medium transition-colors shrink-0 disabled:opacity-45 disabled:pointer-events-none ${
                  bulk.selectMode
                    ? 'border-cyan-600 bg-cyan-50 dark:bg-cyan-950/50 text-cyan-800 dark:text-cyan-200'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{bulk.selectMode ? 'Done' : 'Select'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {bulk.selectMode && filter.type !== 'trash' && (
        <BulkActionBar
          selectedCount={bulk.selectedIds.length}
          totalVisibleCount={visibleNotes.length}
          shouldPin={shouldBulkPin(bulk.selectedNotes)}
          notebooks={notebooks}
          allTags={allTagNames}
          onSelectAll={bulk.selectAllVisible}
          onClearSelection={bulk.exitSelectMode}
          onMove={(nbId) => void bulk.moveSelected(nbId)}
          onTag={(tag, mode) => void bulk.tagSelected(tag, mode)}
          onTogglePin={() => void bulk.togglePinSelected()}
          onExportZip={onBulkExport}
          onTrash={onBulkTrash}
        />
      )}

      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
        {visibleNotes.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {searchQuery.trim()
                ? 'No matching notes'
                : filter.type === 'trash'
                  ? 'Trash is empty'
                  : 'No notes here yet'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {searchQuery.trim()
                ? 'Try another chemical formula, keyword, or notebook name.'
                : filter.type === 'trash'
                  ? `Deleted notes are kept for ${retentionDays} days before permanent erasure.`
                  : 'Click "+ New Note" above to start writing.'}
            </p>
          </div>
        ) : (
          visibleNotes.map((note) => (
            <NoteListItem
              key={note.id}
              note={note}
              notebook={notebooksById.get(note.notebookId)}
              searchQuery={searchQuery}
              retentionDays={retentionDays}
              isSelected={note.id === selectedNoteId}
              isChecked={
                note.trashedAt === null && bulk.selectedIds.includes(note.id)
              }
              selectMode={bulk.selectMode}
              onOpen={() => onOpenNote(note.id)}
              onToggleChecked={() => bulk.toggleSelected(note.id)}
              onTogglePin={() => onTogglePin(note)}
              onTrash={() => onTrashNote(note.id)}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
            />
          ))
        )}
      </div>
    </section>
  );
}
