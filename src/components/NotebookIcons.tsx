import {
  BarChart3,
  BookOpen,
  Calendar,
  ClipboardList,
  FlaskConical,
  Folder,
} from 'lucide-react';
import type {NotebookColor, NotebookIcon} from '../types/notebook';

export type CanonicalNotebookIcon =
  | 'flask'
  | 'clipboard'
  | 'folder'
  | 'book'
  | 'calendar'
  | 'chart';

export const NOTEBOOK_COLORS: Array<{
  id: NotebookColor;
  label: string;
  swatchClass: string;
  textClass: string;
  badgeClass: string;
}> = [
  {
    id: 'cyan',
    label: 'Cyan',
    swatchClass: 'bg-cyan-600',
    textClass: 'text-cyan-700 dark:text-cyan-400',
    badgeClass: 'text-cyan-700 dark:text-cyan-300',
  },
  {
    id: 'slate',
    label: 'Slate',
    swatchClass: 'bg-slate-600',
    textClass: 'text-slate-600 dark:text-slate-400',
    badgeClass: 'text-slate-600 dark:text-slate-300',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    swatchClass: 'bg-emerald-600',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    badgeClass: 'text-emerald-700 dark:text-emerald-300',
  },
  {
    id: 'amber',
    label: 'Amber',
    swatchClass: 'bg-amber-600',
    textClass: 'text-amber-700 dark:text-amber-400',
    badgeClass: 'text-amber-700 dark:text-amber-300',
  },
  {
    id: 'indigo',
    label: 'Indigo',
    swatchClass: 'bg-indigo-600',
    textClass: 'text-indigo-700 dark:text-indigo-400',
    badgeClass: 'text-indigo-700 dark:text-indigo-300',
  },
  {
    id: 'rose',
    label: 'Rose',
    swatchClass: 'bg-rose-600',
    textClass: 'text-rose-700 dark:text-rose-400',
    badgeClass: 'text-rose-700 dark:text-rose-300',
  },
];

export const NOTEBOOK_ICONS: Array<{
  id: CanonicalNotebookIcon;
  label: string;
}> = [
  {id: 'flask', label: 'Lab'},
  {id: 'clipboard', label: 'Clipboard'},
  {id: 'folder', label: 'Folder'},
  {id: 'book', label: 'Notebook'},
  {id: 'calendar', label: 'Calendar'},
  {id: 'chart', label: 'Chart'},
];

export function normalizeNotebookIcon(
  icon: NotebookIcon | string | undefined,
): CanonicalNotebookIcon {
  if (icon === 'flask' || icon === 'atom' || icon === 'molecule') {
    return 'flask';
  }
  if (icon === 'clipboard') return 'clipboard';
  if (icon === 'book') return 'book';
  if (icon === 'calendar') return 'calendar';
  if (icon === 'chart') return 'chart';
  return 'folder';
}

export function getNotebookColorMeta(color: NotebookColor) {
  return NOTEBOOK_COLORS.find((c) => c.id === color) ?? NOTEBOOK_COLORS[0];
}

export function NotebookIconGlyph({
  icon,
  className = 'w-4 h-4',
}: {
  icon: NotebookIcon;
  className?: string;
}) {
  switch (normalizeNotebookIcon(icon)) {
    case 'flask':
      return <FlaskConical className={className} aria-hidden="true" />;
    case 'clipboard':
      return <ClipboardList className={className} aria-hidden="true" />;
    case 'book':
      return <BookOpen className={className} aria-hidden="true" />;
    case 'calendar':
      return <Calendar className={className} aria-hidden="true" />;
    case 'chart':
      return <BarChart3 className={className} aria-hidden="true" />;
    case 'folder':
    default:
      return <Folder className={className} aria-hidden="true" />;
  }
}
