import {CheckSquare, Clock, Pin, Square, Trash2} from 'lucide-react';
import type {Note, Notebook, TrashRetentionDays} from '../types/notebook';
import {normalizeTags} from '../utils/organizationUtils';
import {formatRelativeTime, getSnippet} from '../utils/searchUtils';
import {formatTrashCountdown} from '../utils/trashUtils';
import {NotebookIconGlyph, getNotebookColorMeta} from './NotebookIcons';

export const NOTE_DRAG_MIME = 'application/x-local-note-id';

export interface DraggedNote {
  id: string;
  notebookId: string;
}

interface NoteListItemProps {
  note: Note;
  notebook: Notebook | undefined;
  searchQuery: string;
  retentionDays: TrashRetentionDays;
  isSelected: boolean;
  isChecked: boolean;
  selectMode: boolean;
  onOpen: () => void;
  onToggleChecked: () => void;
  onTogglePin: () => void;
  onTrash: () => void;
  onDragStart: (dragged: DraggedNote) => void;
  onDragEnd: () => void;
}

export function NoteListItem({
  note,
  notebook,
  searchQuery,
  retentionDays,
  isSelected,
  isChecked,
  selectMode,
  onOpen,
  onToggleChecked,
  onTogglePin,
  onTrash,
  onDragStart,
  onDragEnd,
}: NoteListItemProps) {
  const colorMeta = notebook ? getNotebookColorMeta(notebook.color) : null;
  const snippet = getSnippet(note.plainText, searchQuery);
  const isPinned = Boolean(note.isPinned);
  const displayTitle = note.title.trim() || 'Untitled Note';
  const trashCountdown =
    note.trashedAt !== null
      ? formatTrashCountdown(note.trashedAt, retentionDays)
      : null;
  const noteTags = normalizeTags(note.tags);

  return (
    <div
      data-testid={`note-card-${note.id}`}
      draggable={note.trashedAt === null && !selectMode}
      onDragStart={(e) => {
        if (note.trashedAt !== null || selectMode) return;
        e.dataTransfer.setData(NOTE_DRAG_MIME, note.id);
        e.dataTransfer.effectAllowed = 'move';
        onDragStart({id: note.id, notebookId: note.notebookId});
      }}
      onDragEnd={onDragEnd}
      className={`group relative flex items-stretch transition-colors ${
        note.trashedAt === null && !selectMode
          ? 'cursor-grab active:cursor-grabbing'
          : ''
      } ${
        isChecked
          ? 'bg-cyan-50/90 dark:bg-cyan-950/45'
          : isSelected
            ? 'bg-cyan-50/70 dark:bg-cyan-950/30'
            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
      }`}
    >
      {note.trashedAt === null && (
        <button
          type="button"
          role="checkbox"
          aria-checked={isChecked}
          aria-label={`Select "${displayTitle}"`}
          data-testid={`select-note-${note.id}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleChecked();
          }}
          className={`flex items-start pt-4 pl-2.5 pr-0.5 transition-opacity shrink-0 ${
            selectMode || isChecked
              ? 'opacity-100'
              : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100'
          }`}
        >
          {isChecked ? (
            <CheckSquare
              className="w-4 h-4 text-cyan-700 dark:text-cyan-400"
              aria-hidden="true"
            />
          ) : (
            <Square
              className="w-4 h-4 text-slate-400 hover:text-cyan-700 dark:hover:text-cyan-400"
              aria-hidden="true"
            />
          )}
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          if (selectMode && note.trashedAt === null) {
            onToggleChecked();
            return;
          }
          onOpen();
        }}
        className={`flex-1 min-w-0 text-left py-3.5 pr-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-600/50 ${
          note.trashedAt === null ? 'pl-2' : 'pl-4'
        }`}
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {displayTitle}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
            {formatRelativeTime(note.updatedAt)}
          </span>
        </div>

        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
          {snippet}
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          {isPinned && note.trashedAt === null && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100/80 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-medium shrink-0">
              <Pin className="w-2.5 h-2.5" aria-hidden="true" />
              <span>Pinned</span>
            </span>
          )}
          {trashCountdown && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-100/80 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-medium shrink-0">
              <Clock className="w-2.5 h-2.5" aria-hidden="true" />
              <span>{trashCountdown}</span>
            </span>
          )}
          {notebook && (
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span className={colorMeta?.badgeClass}>
                <NotebookIconGlyph icon={notebook.icon} className="w-3 h-3" />
              </span>
              <span className="truncate">{notebook.name}</span>
            </span>
          )}
          {noteTags.slice(0, 2).map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium shrink-0"
            >
              #{tag}
            </span>
          ))}
          {noteTags.length > 2 && (
            <span className="text-[10px] font-mono text-slate-400 shrink-0">
              +{noteTags.length - 2}
            </span>
          )}
        </div>
      </button>

      {note.trashedAt === null && !selectMode && (
        <div className="flex items-start gap-0.5 pt-3 pr-2 shrink-0">
          <button
            type="button"
            onClick={onTogglePin}
            aria-label={
              isPinned ? `Unpin "${displayTitle}"` : `Pin "${displayTitle}"`
            }
            aria-pressed={isPinned}
            title={isPinned ? 'Unpin note' : 'Pin note to top'}
            className={`p-1.5 rounded-md transition-all ${
              isPinned
                ? 'opacity-100 text-amber-600 dark:text-amber-400 hover:bg-amber-100/70 dark:hover:bg-amber-950/50'
                : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60'
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTrash();
            }}
            aria-label={`Move "${displayTitle}" to Trash`}
            title="Move note to Trash"
            className="p-1.5 rounded-md opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 text-rose-500 hover:text-rose-600 dark:text-rose-400 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-all"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
