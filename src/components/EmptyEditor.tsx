import {Download, FilePlus2} from 'lucide-react';

interface EmptyEditorProps {
  inTrash: boolean;
  onCreateNote: () => void;
  onImport: () => void;
}

export function EmptyEditor({
  inTrash,
  onCreateNote,
  onImport,
}: EmptyEditorProps) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
      <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center mb-4">
        <FilePlus2 className="w-5 h-5 text-slate-500 dark:text-slate-400" />
      </div>
      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
        {inTrash ? 'Select a trashed note' : 'No note open'}
      </h2>
      <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-sm">
        {inTrash
          ? 'Choose a note from Trash to inspect, restore, or permanently erase it.'
          : 'Pick a note from the list or create a new one.'}
      </p>
      {!inTrash && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onCreateNote}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700 text-white text-sm font-medium transition-colors"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>+ New Note</span>
          </button>
          <button
            type="button"
            onClick={onImport}
            aria-haspopup="dialog"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Import</span>
          </button>
        </div>
      )}
    </div>
  );
}
