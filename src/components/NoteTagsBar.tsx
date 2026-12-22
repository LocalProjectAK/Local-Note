import {useEffect, useMemo, useRef, useState} from 'react';
import {Hash, Plus, X} from 'lucide-react';
import {
  MAX_TAGS_PER_NOTE,
  normalizeTag,
  normalizeTags,
} from '../utils/organizationUtils';

interface NoteTagsBarProps {
  tags?: string[];
  allTags: string[];
  readOnly?: boolean;
  onAddTag: (rawTag: string) => void;
  onRemoveTag: (tag: string) => void;
  onFilterByTag: (tag: string) => void;
}

export function NoteTagsBar({
  tags,
  allTags,
  readOnly = false,
  onAddTag,
  onRemoveTag,
  onFilterByTag,
}: NoteTagsBarProps) {
  const normalized = useMemo(() => normalizeTags(tags), [tags]);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (adding) {
      inputRef.current?.focus();
    }
  }, [adding]);

  useEffect(() => {
    if (!adding) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setAdding(false);
        setDraft('');
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [adding]);

  const suggestions = useMemo(() => {
    const q = normalizeTag(draft);
    const assigned = new Set(normalized);
    return allTags
      .filter((t) => !assigned.has(t) && (!q || t.includes(q)))
      .slice(0, 6);
  }, [allTags, draft, normalized]);

  const commitDraft = (raw: string) => {
    const clean = normalizeTag(raw);
    if (!clean) return;
    onAddTag(clean);
    setDraft('');
    inputRef.current?.focus();
  };

  if (readOnly && normalized.length === 0) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      data-testid="note-tags-bar"
      className="no-print mt-2.5 flex flex-wrap items-center gap-1.5"
    >
      {normalized.map((tag) => (
        <span
          key={tag}
          data-testid={`note-tag-chip-${tag}`}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors"
        >
          <button
            type="button"
            onClick={() => onFilterByTag(tag)}
            title={`Filter notes by #${tag}`}
            className="inline-flex items-center gap-0.5 hover:text-cyan-700 dark:hover:text-cyan-400"
          >
            <Hash
              className="w-2.5 h-2.5 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <span>{tag}</span>
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={() => onRemoveTag(tag)}
              aria-label={`Remove tag ${tag}`}
              className="ml-0.5 rounded p-0.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-200/70 dark:hover:bg-slate-700"
            >
              <X className="w-2.5 h-2.5" aria-hidden="true" />
            </button>
          )}
        </span>
      ))}

      {!readOnly && normalized.length < MAX_TAGS_PER_NOTE && (
        <div className="relative">
          {adding ? (
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onFocus={() => setShowSuggestions(true)}
              onChange={(e) => {
                const value = e.target.value;
                if (value.includes(',')) {
                  const parts = value.split(',');
                  const last = parts.pop() ?? '';
                  for (const part of parts) {
                    if (normalizeTag(part)) onAddTag(part);
                  }
                  setDraft(last);
                } else {
                  setDraft(value);
                }
                setShowSuggestions(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitDraft(draft);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  setDraft('');
                  setAdding(false);
                  setShowSuggestions(false);
                } else if (
                  e.key === 'Backspace' &&
                  draft === '' &&
                  normalized.length > 0
                ) {
                  onRemoveTag(normalized[normalized.length - 1]);
                }
              }}
              placeholder="Add tag…"
              aria-label="New tag name"
              data-testid="note-tag-input"
              className="w-28 rounded-md border border-cyan-600 bg-white dark:bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-600/30"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setAdding(true);
                setShowSuggestions(true);
              }}
              data-testid="add-tag-button"
              className="inline-flex items-center gap-1 rounded-md border border-dashed border-slate-300 dark:border-slate-700 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:border-cyan-600 hover:text-cyan-700 dark:hover:border-cyan-500 dark:hover:text-cyan-400 transition-colors"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              <span>Tag</span>
            </button>
          )}

          {adding && showSuggestions && suggestions.length > 0 && (
            <div
              role="listbox"
              aria-label="Existing tag suggestions"
              className="absolute left-0 top-full z-20 mt-1 w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1"
            >
              {suggestions.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  role="option"
                  aria-selected={false}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onAddTag(tag);
                    setDraft('');
                    inputRef.current?.focus();
                  }}
                  className="w-full flex items-center gap-1.5 px-2.5 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Hash className="w-3 h-3 text-slate-400" aria-hidden="true" />
                  <span className="truncate">{tag}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
