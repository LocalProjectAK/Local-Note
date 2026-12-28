import {useEffect, useRef, useState} from 'react';
import {
  ChevronDown,
  FileArchive,
  FolderInput,
  Hash,
  Pin,
  PinOff,
  Trash2,
  X,
} from 'lucide-react';
import type {Notebook} from '../types/notebook';
import {normalizeTag} from '../utils/organizationUtils';
import {NotebookIconGlyph, getNotebookColorMeta} from './NotebookIcons';

interface BulkActionBarProps {
  selectedCount: number;
  totalVisibleCount: number;
  shouldPin: boolean;
  notebooks: Notebook[];
  allTags: string[];
  onSelectAll: () => void;
  onClearSelection: () => void;
  onMove: (targetNotebookId: string) => void;
  onTag: (rawTag: string, mode: 'add' | 'remove') => void;
  onTogglePin: () => void;
  onExportZip: () => void;
  onTrash: () => void;
}

export function BulkActionBar({
  selectedCount,
  totalVisibleCount,
  shouldPin,
  notebooks,
  allTags,
  onSelectAll,
  onClearSelection,
  onMove,
  onTag,
  onTogglePin,
  onExportZip,
  onTrash,
}: BulkActionBarProps) {
  const [openMenu, setOpenMenu] = useState<'move' | 'tag' | null>(null);
  const [tagDraft, setTagDraft] = useState('');
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  useEffect(() => {
    if (selectedCount === 0) {
      setOpenMenu(null);
    }
  }, [selectedCount]);

  const allSelected =
    totalVisibleCount > 0 && selectedCount >= totalVisibleCount;
  const disabled = selectedCount === 0;
  const cleanDraft = normalizeTag(tagDraft);

  return (
    <div
      ref={barRef}
      data-testid="bulk-action-bar"
      className="relative px-3 py-2.5 border-b border-cyan-200 dark:border-cyan-900/70 bg-cyan-50/75 dark:bg-cyan-950/40 space-y-2 shrink-0"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            data-testid="bulk-selected-count"
            className="text-xs font-semibold text-cyan-900 dark:text-cyan-100 tabular-nums"
          >
            {selectedCount} selected
          </span>
          <button
            type="button"
            onClick={allSelected ? onClearSelection : onSelectAll}
            className="text-[11px] font-medium text-cyan-700 dark:text-cyan-300 hover:underline"
          >
            {allSelected ? 'Clear' : `Select all (${totalVisibleCount})`}
          </button>
        </div>
        <button
          type="button"
          onClick={onClearSelection}
          aria-label="Exit selection mode"
          className="p-1 rounded-md text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-white/70 dark:hover:bg-slate-800"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {/* Move dropdown */}
        <button
          type="button"
          disabled={disabled}
          onClick={() =>
            setOpenMenu((prev) => (prev === 'move' ? null : 'move'))
          }
          aria-expanded={openMenu === 'move'}
          className="flex-auto inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-45 disabled:pointer-events-none"
          title="Move selected notes to notebook"
        >
          <FolderInput className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Move</span>
          <ChevronDown className="w-2.5 h-2.5 shrink-0 opacity-70" />
        </button>

        {/* Tag popover */}
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpenMenu((prev) => (prev === 'tag' ? null : 'tag'))}
          aria-expanded={openMenu === 'tag'}
          className="flex-auto inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-45 disabled:pointer-events-none"
          title="Add or remove tags on selected notes"
        >
          <Hash className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Tag</span>
        </button>

        {/* Pin / Unpin */}
        <button
          type="button"
          disabled={disabled}
          onClick={onTogglePin}
          className="flex-auto inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-45 disabled:pointer-events-none"
          title={shouldPin ? 'Pin selected notes' : 'Unpin selected notes'}
        >
          {shouldPin ? (
            <Pin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <PinOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{shouldPin ? 'Pin' : 'Unpin'}</span>
        </button>

        {/* Export selected as ZIP */}
        <button
          type="button"
          disabled={disabled}
          onClick={onExportZip}
          data-testid="bulk-export-zip-btn"
          className="flex-auto inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-45 disabled:pointer-events-none"
          title="Export selected notes as a .zip archive"
        >
          <FileArchive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Export (.zip)</span>
        </button>

        {/* Trash */}
        <button
          type="button"
          disabled={disabled}
          onClick={onTrash}
          className="flex-auto inline-flex items-center justify-center gap-1 rounded-md border border-rose-200 dark:border-rose-900/70 bg-rose-50/90 dark:bg-rose-950/50 px-1.5 py-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/80 whitespace-nowrap disabled:opacity-45 disabled:pointer-events-none"
          title="Move selected notes to Trash"
        >
          <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Trash</span>
        </button>
      </div>

      {/* Inline Move Notebook Menu */}
      {openMenu === 'move' && (
        <div
          role="menu"
          aria-label="Move to notebook"
          className="absolute left-3 right-3 top-full z-20 mt-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 max-h-56 overflow-y-auto"
        >
          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Move to notebook
          </div>
          {notebooks.map((nb) => {
            const colorMeta = getNotebookColorMeta(nb.color);
            return (
              <button
                key={nb.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  onMove(nb.id);
                  setOpenMenu(null);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <span className={`shrink-0 ${colorMeta.textClass}`}>
                  <NotebookIconGlyph icon={nb.icon} className="w-3.5 h-3.5" />
                </span>
                <span className="truncate">{nb.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Inline Bulk Tag Menu */}
      {openMenu === 'tag' && (
        <div
          role="dialog"
          aria-label="Bulk add or remove tag"
          className="absolute left-3 right-3 top-full z-20 mt-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-2.5 space-y-2"
        >
          <input
            type="text"
            autoFocus
            value={tagDraft}
            onChange={(e) => setTagDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && cleanDraft) {
                e.preventDefault();
                onTag(cleanDraft, 'add');
                setTagDraft('');
              }
            }}
            placeholder="Tag name (e.g. exam)"
            aria-label="Bulk tag name"
            className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
          />

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!cleanDraft}
              onClick={() => {
                if (!cleanDraft) return;
                onTag(cleanDraft, 'add');
                setTagDraft('');
              }}
              className="flex-1 rounded-md bg-slate-900 dark:bg-cyan-600 hover:bg-slate-800 dark:hover:bg-cyan-700 text-white py-1.5 text-xs font-medium disabled:opacity-40"
            >
              Add tag
            </button>
            <button
              type="button"
              disabled={!cleanDraft}
              onClick={() => {
                if (!cleanDraft) return;
                onTag(cleanDraft, 'remove');
                setTagDraft('');
              }}
              className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 py-1.5 text-xs font-medium disabled:opacity-40"
            >
              Remove tag
            </button>
          </div>

          {allTags.length > 0 && (
            <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="text-[10px] font-medium text-slate-400 mb-1">
                Existing tags (click to fill)
              </div>
              <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                {allTags.slice(0, 12).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setTagDraft(tag)}
                    className="inline-flex items-center gap-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-700 dark:text-slate-200 hover:border-cyan-600 hover:text-cyan-700 dark:hover:text-cyan-400"
                  >
                    <Hash className="w-2.5 h-2.5 opacity-60" />
                    <span>{tag}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
