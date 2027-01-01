import {useEffect, useState} from 'react';
import {X} from 'lucide-react';
import {useEscapeKey} from '../hooks/useEscapeKey';
import type {Notebook, NotebookColor, NotebookIcon} from '../types/notebook';
import {
  NOTEBOOK_COLORS,
  NOTEBOOK_ICONS,
  NotebookIconGlyph,
  normalizeNotebookIcon,
} from './NotebookIcons';

interface NotebookModalProps {
  open: boolean;
  editingNotebook: Notebook | null;
  onSave: (payload: {
    name: string;
    color: NotebookColor;
    icon: NotebookIcon;
  }) => void;
  onClose: () => void;
}

export function NotebookModal({
  open,
  editingNotebook,
  onSave,
  onClose,
}: NotebookModalProps) {
  const [name, setName] = useState('');
  const [color, setColor] = useState<NotebookColor>('cyan');
  const [icon, setIcon] = useState<NotebookIcon>('flask');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingNotebook) {
      setName(editingNotebook.name);
      setColor(editingNotebook.color);
      setIcon(normalizeNotebookIcon(editingNotebook.icon));
    } else {
      setName('');
      setColor('cyan');
      setIcon('flask');
    }
    setError('');
  }, [open, editingNotebook]);

  useEscapeKey(open, onClose);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a notebook name.');
      return;
    }
    onSave({name: trimmed, color, icon});
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notebook-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h2
            id="notebook-modal-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            {editingNotebook ? 'Rename Notebook' : 'New Notebook'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notebook dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="notebook-name-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Notebook Name
            </label>
            <input
              id="notebook-name-input"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              placeholder="e.g. Organic Synthesis, Daily Ops"
              autoFocus
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
            />
            {error && (
              <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}
          </div>

          <div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Color Badge
            </div>
            <div className="flex items-center gap-2">
              {NOTEBOOK_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColor(c.id)}
                  aria-label={`Color ${c.label}`}
                  aria-pressed={color === c.id}
                  className={`w-7 h-7 rounded-lg ${c.swatchClass} transition-transform ${
                    color === c.id
                      ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900 scale-105'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Icon
            </div>
            <div className="grid grid-cols-3 gap-2">
              {NOTEBOOK_ICONS.map((ic) => (
                <button
                  key={ic.id}
                  type="button"
                  onClick={() => setIcon(ic.id)}
                  aria-pressed={icon === ic.id}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                    icon === ic.id
                      ? 'border-cyan-600 bg-cyan-50 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <NotebookIconGlyph icon={ic.id} className="w-3.5 h-3.5" />
                  <span>{ic.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700"
            >
              {editingNotebook ? 'Save Changes' : 'Create Notebook'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
