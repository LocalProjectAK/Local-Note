export type NotebookColor =
  | 'slate'
  | 'cyan'
  | 'emerald'
  | 'amber'
  | 'indigo'
  | 'rose';

export type NotebookIcon =
  | 'flask'
  | 'clipboard'
  | 'folder'
  | 'book'
  | 'calendar'
  | 'chart'
  | 'atom'
  | 'molecule';

export interface Notebook {
  id: string;
  name: string;
  color: NotebookColor;
  icon: NotebookIcon;
  createdAt: number;
  updatedAt: number;
}

export interface Note {
  id: string;
  notebookId: string;
  title: string;
  contentHtml: string;
  plainText: string;
  createdAt: number;
  updatedAt: number;
  trashedAt: number | null;
  isPinned?: boolean;
  tags?: string[];
}

export interface StoredImage {
  id: string;
  mimeType: string;
  dataBase64: string;
  width: number;
  height: number;
  createdAt: number;
  updatedAt: number;
}

export interface NoteSnapshot {
  id: string;
  noteId: string;
  title: string;
  contentHtml: string;
  createdAt: number;
  updatedAt: number;
}

export type AutoLockMinutes = 0 | 1 | 5 | 15 | 30;

export interface SecurityMeta {
  enabled: boolean;
  salt: string;
  iterations: number;
  verifierIv: string;
  verifierCiphertext: string;
  autoLockMinutes: AutoLockMinutes;
}

export interface BackupData {
  notebooks: Notebook[];
  notes: Note[];
  images?: StoredImage[];
}

export interface BackupEnvelope {
  app: 'Local Note';
  formatVersion: 1;
  exportedAt: string;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  cipher: 'AES-GCM-256';
  iv: string;
  ciphertext: string;
}

export type SidebarFilter =
  | { type: 'all' }
  | { type: 'notebook'; notebookId: string }
  | { type: 'tag'; tag: string }
  | { type: 'trash' };

export type NoteSortOrder =
  | 'updated_desc'
  | 'updated_asc'
  | 'created_desc'
  | 'created_asc'
  | 'title_asc'
  | 'title_desc';

export type ThemeMode = 'light' | 'dark';

export type TrashRetentionDays = 3 | 7 | 14 | 30;

export interface TrashPreferences {
  trashRetentionDays: TrashRetentionDays;
  skipTrashRetentionPrompt: boolean;
}

