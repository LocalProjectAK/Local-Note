import {lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Check,
  CheckCircle2,
  CheckSquare,
  ClipboardCopy,
  Clock,
  Copy,
  Download,
  FileJson,
  FilePlus2,
  FolderInput,
  HardDrive,
  Hash,
  ListTree,
  Lock,
  Maximize2,
  Minimize2,
  Moon,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Square,
  SquarePen,
  Sun,
  Trash2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import {BackupModal} from './components/BackupModal';
import {BulkActionBar} from './components/BulkActionBar';
import {ConfirmDialog} from './components/ConfirmDialog';
import {DeleteNotebookModal} from './components/DeleteNotebookModal';
import type {ExportRequest} from './components/ExportModal';
import {HistoryModal} from './components/HistoryModal';
import type {
  ExportScope,
  ImportDestination,
  ImportExportTab,
  ImportNotification,
} from './components/ImportExportModal';
import {InstallModal} from './components/InstallModal';

const ExportModal = lazy(() =>
  import('./components/ExportModal').then((m) => ({default: m.ExportModal})),
);
const ImportExportModal = lazy(() =>
  import('./components/ImportExportModal').then((m) => ({
    default: m.ImportExportModal,
  })),
);
import {LocalStorageMeter} from './components/LocalStorageMeter';
import {
  NotebookIconGlyph,
  getNotebookColorMeta,
} from './components/NotebookIcons';
import {NotebookModal} from './components/NotebookModal';
import {NoteOutlinePanel} from './components/NoteOutlinePanel';
import {NoteTagsBar} from './components/NoteTagsBar';
import {RichTextEditor} from './components/RichTextEditor';
import {SecurityModal} from './components/SecurityModal';
import {TrashRetentionModal} from './components/TrashRetentionModal';
import {TrashRetentionSlider} from './components/TrashRetentionSlider';
import {UpdateModal} from './components/UpdateModal';
import {VaultUnlockScreen} from './components/VaultUnlockScreen';
import {
  deleteImageRecord,
  deleteNoteRecord,
  deleteNotebookRecord,
  deleteSnapshotsForNote,
  disableVaultPassphrase,
  enableOrChangeVaultPassphrase,
  getAllImageRecords,
  getImageRecord,
  getSecurityMeta,
  getSnapshotsForNote,
  initializeAndLoadUnencrypted,
  mergeBackupData,
  replaceAllData,
  saveImageRecord,
  saveManyNotes,
  saveNote,
  saveNotebook,
  saveRecentSymbols,
  saveSecurityMeta,
  saveSnapshotWithCap,
  saveTrashPreferences,
  unlockVaultWithPassphrase,
} from './db/storage';
import {usePWAInstall} from './hooks/usePWAInstall';
import {computeBacklinks} from './utils/backlinksUtils';
import {
  buildDuplicateTitle,
  EDITOR_FONT_SIZE_PRESETS,
  formatSavedAgo,
  loadEditorFontSize,
  rewriteImageIdsInHtml,
  saveEditorFontSize,
  type EditorFontSize,
  type OutlineHeading,
} from './utils/convenienceUtils';
import type {
  AutoLockMinutes,
  BackupData,
  Note,
  NoteSnapshot,
  NoteSortOrder,
  Notebook,
  NotebookColor,
  NotebookIcon,
  SecurityMeta,
  SidebarFilter,
  StoredImage,
  ThemeMode,
  TrashPreferences,
  TrashRetentionDays,
} from './types/notebook';
import {base64ToBytes, deriveAesKey, verifyKey} from './utils/crypto';
import {
  buildPlainTextExport,
  countWordsAndChars,
  escapeHtml,
  htmlToPlainText,
  sanitizeHtmlForPreview,
  type HtmlExportSection,
} from './utils/exportUtils';
import type {ImportedNoteDraft} from './utils/fileImporters';
import {
  editorImageUrlRegistry,
  extractImageIdsFromHtml,
} from './utils/imageUtils';
import {
  SORT_OPTIONS,
  addTagToList,
  applyBulkTagOperation,
  collectTagsWithCounts,
  loadSortPreference,
  normalizeTags,
  removeTagFromList,
  saveSortPreference,
  shouldBulkPin,
} from './utils/organizationUtils';
import {
  filterAndSortNotes,
  formatRelativeTime,
  getSnippet,
} from './utils/searchUtils';
import {shouldCreateSnapshot} from './utils/snapshotUtils';
import {
  DEFAULT_TRASH_PREFERENCES,
  formatTrashCountdown,
  normalizeTrashedNotes,
  partitionExpiredTrashedNotes,
} from './utils/trashUtils';

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

const NOTE_DRAG_MIME = 'application/x-local-note-id';

interface ConfirmState {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  danger: boolean;
  onConfirm: () => Promise<void> | void;
}

export default function App() {
  // Theme state
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('localnote.theme');
      if (saved === 'dark' || saved === 'light') return saved;
      if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // ignore
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('localnote.theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = () =>
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  // PWA & Offline state
  const {
    canPromptInstall,
    isInstalled,
    isAppMode,
    isIOS,
    offlineReady,
    isOnline,
    updateStatus,
    updateMessage,
    downloadProgress,
    hasWaitingUpdate,
    triggerInstall,
    checkForUpdate,
    applyUpdate,
    cancelDownload,
    confirmReloadNow,
    ignoreUpdate,
    dismissUpdateNotice,
  } = usePWAInstall();
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  // Vault & Data state
  const [loading, setLoading] = useState(true);
  const [isLocked, setIsLocked] = useState(false);
  const [security, setSecurity] = useState<SecurityMeta>({
    enabled: false,
    salt: '',
    iterations: 310_000,
    verifierIv: '',
    verifierCiphertext: '',
    autoLockMinutes: 5,
  });
  const vaultKeyRef = useRef<CryptoKey | null>(null);

  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [recentSymbols, setRecentSymbols] = useState<string[]>([]);

  // Navigation & UI state
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    if (typeof window === 'undefined') return true;
    if (window.innerWidth < 768) return false;
    try {
      return localStorage.getItem('localNoteSidebarCollapsed') !== 'true';
    } catch {
      return true;
    }
  });
  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('localNoteSidebarCollapsed', String(!next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  const [mobilePane, setMobilePane] = useState<'list' | 'editor'>('list');
  const [filter, setFilter] = useState<SidebarFilter>({type: 'all'});
  const [sortOrder, setSortOrder] = useState<NoteSortOrder>(loadSortPreference);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [storageRefreshToken, setStorageRefreshToken] = useState(0);
  const [editorFontSize, setEditorFontSize] =
    useState<EditorFontSize>(loadEditorFontSize);
  const [editorTextStats, setEditorTextStats] = useState<{
    words: number;
    chars: number;
  } | null>(null);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [outlineHeadings, setOutlineHeadings] = useState<OutlineHeading[]>([]);
  const [scrollToHeadingRequest, setScrollToHeadingRequest] = useState<{
    id: number;
    pos: number;
  } | null>(null);
  const scrollSeqRef = useRef(0);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [moveSubmenuOpen, setMoveSubmenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [actionToastFading, setActionToastFading] = useState(false);
  const actionToastFadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const actionToastClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const [updateNoticeFading, setUpdateNoticeFading] = useState(false);
  const updateNoticeFadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const updateNoticeClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const [selectMode, setSelectMode] = useState(false);
  const [selectedBulkIds, setSelectedBulkIds] = useState<string[]>([]);
  const [dragOverNotebookId, setDragOverNotebookId] = useState<string | null>(
    null,
  );
  const draggingNoteRef = useRef<{id: string; notebookId: string} | null>(null);

  // Modals & Feature States
  const [notebookModalOpen, setNotebookModalOpen] = useState(false);
  const [editingNotebook, setEditingNotebook] = useState<Notebook | null>(null);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [isZenMode, setIsZenMode] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findShowReplace, setFindShowReplace] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySnapshots, setHistorySnapshots] = useState<NoteSnapshot[]>([]);
  const [externalSyncVersion, setExternalSyncVersion] = useState(0);
  const [trashPreferences, setTrashPreferences] = useState<TrashPreferences>(
    DEFAULT_TRASH_PREFERENCES,
  );
  const [pendingTrashNoteId, setPendingTrashNoteId] = useState<string | null>(
    null,
  );
  const [pendingBulkTrashIds, setPendingBulkTrashIds] = useState<
    string[] | null
  >(null);
  const [pendingDeleteNotebook, setPendingDeleteNotebook] =
    useState<Notebook | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState>({
    open: false,
    title: '',
    description: '',
    confirmLabel: 'Confirm',
    danger: false,
    onConfirm: () => {},
  });
  const [importNotice, setImportNotice] = useState<ImportNotification | null>(
    null,
  );
  const [importExportOpen, setImportExportOpen] = useState(false);
  const [importExportTab, setImportExportTab] =
    useState<ImportExportTab>('import');
  const [importExportScope, setImportExportScope] =
    useState<ExportScope>('note');
  const [exportRequest, setExportRequest] = useState<ExportRequest | null>(
    null,
  );
  const [pendingInsertRequest, setPendingInsertRequest] = useState<{
    id: number;
    noteId: string;
    html: string;
  } | null>(null);
  const insertSeqRef = useRef(0);

  // Pending autosave timer, latest edits ref, & snapshot cache
  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const pendingNotesRef = useRef<Map<string, Note>>(new Map());
  const snapshotCacheRef = useRef<Map<string, NoteSnapshot[]>>(new Map());

  const maybeRecordNoteSnapshot = useCallback(
    async (note: Note, force = false): Promise<NoteSnapshot[]> => {
      if (note.trashedAt !== null) return [];
      let existing = snapshotCacheRef.current.get(note.id);
      if (!existing) {
        existing = await getSnapshotsForNote(note.id, vaultKeyRef.current);
        snapshotCacheRef.current.set(note.id, existing);
      }
      const now = Date.now();
      if (!shouldCreateSnapshot(note, existing, now, {force})) {
        return existing;
      }
      const snap: NoteSnapshot = {
        id: createId('snap'),
        noteId: note.id,
        title: note.title,
        contentHtml: note.contentHtml,
        createdAt: now,
        updatedAt: now,
      };
      const kept = await saveSnapshotWithCap(snap, vaultKeyRef.current);
      snapshotCacheRef.current.set(note.id, kept);
      setHistorySnapshots((prev) =>
        historyOpen && selectedNoteId === note.id ? kept : prev,
      );
      return kept;
    },
    [historyOpen, selectedNoteId],
  );

  const flushPendingSaves = useCallback(async () => {
    for (const timer of saveTimersRef.current.values()) {
      clearTimeout(timer);
    }
    saveTimersRef.current.clear();
    const pending = Array.from(pendingNotesRef.current.values());
    pendingNotesRef.current.clear();
    if (pending.length > 0) {
      await saveManyNotes(pending, vaultKeyRef.current);
      for (const n of pending) {
        await maybeRecordNoteSnapshot(n);
      }
      setSaveState('saved');
      setLastSavedAt(Date.now());
    }
  }, [maybeRecordNoteSnapshot]);

  const clearActionToastTimers = useCallback(() => {
    if (actionToastFadeTimerRef.current) {
      clearTimeout(actionToastFadeTimerRef.current);
      actionToastFadeTimerRef.current = null;
    }
    if (actionToastClearTimerRef.current) {
      clearTimeout(actionToastClearTimerRef.current);
      actionToastClearTimerRef.current = null;
    }
  }, []);

  const clearUpdateNoticeTimers = useCallback(() => {
    if (updateNoticeFadeTimerRef.current) {
      clearTimeout(updateNoticeFadeTimerRef.current);
      updateNoticeFadeTimerRef.current = null;
    }
    if (updateNoticeClearTimerRef.current) {
      clearTimeout(updateNoticeClearTimerRef.current);
      updateNoticeClearTimerRef.current = null;
    }
  }, []);

  const showActionToast = useCallback(
    (message: string) => {
      clearActionToastTimers();
      setActionToastFading(false);
      setActionToast(message);
      actionToastFadeTimerRef.current = setTimeout(() => {
        actionToastFadeTimerRef.current = null;
        setActionToastFading(true);
        actionToastClearTimerRef.current = setTimeout(() => {
          actionToastClearTimerRef.current = null;
          setActionToast(null);
          setActionToastFading(false);
        }, 250);
      }, 3500);
    },
    [clearActionToastTimers],
  );

  const showUpdateNotice =
    Boolean(updateMessage) &&
    (updateStatus === 'offline' ||
      updateStatus === 'up-to-date' ||
      updateStatus === 'error');

  const handleDismissUpdateNotice = useCallback(() => {
    clearUpdateNoticeTimers();
    setUpdateNoticeFading(false);
    dismissUpdateNotice();
  }, [clearUpdateNoticeTimers, dismissUpdateNotice]);

  useEffect(() => {
    clearUpdateNoticeTimers();
    setUpdateNoticeFading(false);
    if (!showUpdateNotice) {
      return;
    }
    updateNoticeFadeTimerRef.current = setTimeout(() => {
      updateNoticeFadeTimerRef.current = null;
      setUpdateNoticeFading(true);
      updateNoticeClearTimerRef.current = setTimeout(() => {
        updateNoticeClearTimerRef.current = null;
        setUpdateNoticeFading(false);
        dismissUpdateNotice();
      }, 250);
    }, 3500);
    return () => {
      clearUpdateNoticeTimers();
    };
  }, [
    showUpdateNotice,
    updateMessage,
    updateStatus,
    clearUpdateNoticeTimers,
    dismissUpdateNotice,
  ]);

  useEffect(() => {
    return () => {
      clearActionToastTimers();
      clearUpdateNoticeTimers();
    };
  }, [clearActionToastTimers, clearUpdateNoticeTimers]);

  // Periodic tick to keep "Saved locally • just now / Xm ago" current
  useEffect(() => {
    const id = setInterval(() => {
      setNowTick(Date.now());
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  // Close ••• Note Actions dropdown on outside click or Escape
  useEffect(() => {
    if (!moreMenuOpen) {
      setMoveSubmenuOpen(false);
      return;
    }
    const handleOutside = (e: MouseEvent) => {
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(e.target as Node)
      ) {
        setMoreMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [moreMenuOpen]);

  const handleChangeEditorFontSize = useCallback((next: EditorFontSize) => {
    setEditorFontSize(next);
    saveEditorFontSize(next);
  }, []);

  const handleSelectOutlineHeading = useCallback((pos: number) => {
    scrollSeqRef.current += 1;
    setScrollToHeadingRequest({id: scrollSeqRef.current, pos});
  }, []);

  const permanentlyDeleteNotes = useCallback(
    async (notesToDelete: Note[], currentNotes: Note[]) => {
      if (notesToDelete.length === 0) return;
      const deleteIds = new Set(notesToDelete.map((n) => n.id));
      const remainingImageIds = new Set<string>();
      for (const note of currentNotes) {
        if (deleteIds.has(note.id)) continue;
        for (const id of extractImageIdsFromHtml(note.contentHtml)) {
          remainingImageIds.add(id);
        }
      }

      const candidateImageIds = new Set<string>();
      for (const note of notesToDelete) {
        for (const id of extractImageIdsFromHtml(note.contentHtml)) {
          if (!remainingImageIds.has(id)) {
            candidateImageIds.add(id);
          }
        }
        snapshotCacheRef.current.delete(note.id);
        const timer = saveTimersRef.current.get(note.id);
        if (timer) {
          clearTimeout(timer);
          saveTimersRef.current.delete(note.id);
        }
        pendingNotesRef.current.delete(note.id);
        await deleteNoteRecord(note.id);
        await deleteSnapshotsForNote(note.id);
      }

      for (const imageId of candidateImageIds) {
        await deleteImageRecord(imageId);
      }
    },
    [],
  );

  const runTrashMaintenance = useCallback(
    async (
      sourceNotes: Note[],
      retentionDays: TrashRetentionDays,
    ): Promise<Note[]> => {
      const now = Date.now();
      const {notes: normalizedNotes, backfilledNotes} = normalizeTrashedNotes(
        sourceNotes,
        now,
      );
      if (backfilledNotes.length > 0) {
        await saveManyNotes(backfilledNotes, vaultKeyRef.current);
      }
      const {remainingNotes, expiredNotes} = partitionExpiredTrashedNotes(
        normalizedNotes,
        retentionDays,
        now,
      );
      if (expiredNotes.length > 0) {
        await permanentlyDeleteNotes(expiredNotes, normalizedNotes);
      }
      return remainingNotes;
    },
    [permanentlyDeleteNotes],
  );

  // Load initial data from IndexedDB
  useEffect(() => {
    let active = true;
    initializeAndLoadUnencrypted()
      .then(async (res) => {
        if (!active) return;
        setSecurity(res.security);
        setRecentSymbols(res.recentSymbols);
        setTrashPreferences(res.trashPreferences);
        if (res.locked) {
          setIsLocked(true);
          setNotebooks([]);
          setNotes([]);
          setSelectedNoteId(null);
        } else {
          const cleanedNotes = await runTrashMaintenance(
            res.notes,
            res.trashPreferences.trashRetentionDays,
          );
          if (!active) return;
          setIsLocked(false);
          setNotebooks(res.notebooks);
          setNotes(cleanedNotes);
          const sorted = [...cleanedNotes]
            .filter((n) => n.trashedAt === null)
            .sort((a, b) => {
              const pinDiff = (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
              if (pinDiff !== 0) return pinDiff;
              return b.updatedAt - a.updatedAt;
            });
          setSelectedNoteId(sorted[0]?.id ?? null);
          setLastSavedAt(sorted[0]?.updatedAt ?? Date.now());
          setStorageRefreshToken((t) => t + 1);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [runTrashMaintenance]);

  // Lock vault immediately: flush pending writes first, then wipe key, decrypted notes, snapshots & Object URLs from memory
  const handleLockVault = useCallback(async () => {
    if (!security.enabled) return;
    await flushPendingSaves();
    vaultKeyRef.current = null;
    snapshotCacheRef.current.clear();
    editorImageUrlRegistry.revokeAll();
    setIsLocked(true);
    setNotebooks([]);
    setNotes([]);
    setSelectedNoteId(null);
    setSecurityModalOpen(false);
    setBackupModalOpen(false);
    setNotebookModalOpen(false);
    setHistoryOpen(false);
    setHistorySnapshots([]);
    setPendingTrashNoteId(null);
    setPendingDeleteNotebook(null);
    setFindOpen(false);
    setIsZenMode(false);
    setImportNotice(null);
    setImportExportOpen(false);
    setExportRequest(null);
    setPendingInsertRequest(null);
    setMoreMenuOpen(false);
    setMoveSubmenuOpen(false);
    setOutlineOpen(false);
    setOutlineHeadings([]);
    clearActionToastTimers();
    setActionToastFading(false);
    setActionToast(null);
  }, [security.enabled, flushPendingSaves, clearActionToastTimers]);

  // Auto-lock inactivity timer
  useEffect(() => {
    if (isLocked || !security.enabled || security.autoLockMinutes <= 0) {
      return;
    }
    const timeoutMs = security.autoLockMinutes * 60 * 1000;
    let timer: ReturnType<typeof setTimeout>;

    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void handleLockVault();
      }, timeoutMs);
    };

    resetTimer();
    const events = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ] as const;
    for (const ev of events) {
      window.addEventListener(ev, resetTimer, {passive: true});
    }
    return () => {
      clearTimeout(timer);
      for (const ev of events) {
        window.removeEventListener(ev, resetTimer);
      }
    };
  }, [isLocked, security.enabled, security.autoLockMinutes, handleLockVault]);

  const handleUnlockVault = async (passphrase: string) => {
    const res = await unlockVaultWithPassphrase(passphrase);
    vaultKeyRef.current = res.key;
    const cleanedNotes = await runTrashMaintenance(
      res.notes,
      trashPreferences.trashRetentionDays,
    );
    setSecurity(res.security);
    setNotebooks(res.notebooks);
    setNotes(cleanedNotes);
    setIsLocked(false);
    const active = [...cleanedNotes]
      .filter((n) => n.trashedAt === null)
      .sort((a, b) => {
        const pinDiff = (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
        if (pinDiff !== 0) return pinDiff;
        return b.updatedAt - a.updatedAt;
      });
    setSelectedNoteId(active[0]?.id ?? null);
    setLastSavedAt(active[0]?.updatedAt ?? Date.now());
    setStorageRefreshToken((t) => t + 1);
  };

  // Global keyboard shortcuts: Focus Mode (Ctrl/Cmd+Shift+F, Esc) & In-Note Find/Replace (Ctrl/Cmd+F, Ctrl/Cmd+H)
  useEffect(() => {
    if (isLocked) return;
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const lower = e.key.toLowerCase();

      if (mod && e.shiftKey && lower === 'f') {
        if (!selectedNoteId) return;
        e.preventDefault();
        setIsZenMode((prev) => !prev);
        return;
      }

      if (mod && !e.shiftKey && lower === 'f') {
        if (!selectedNoteId) return;
        e.preventDefault();
        setFindOpen(true);
        setFindShowReplace(false);
        return;
      }

      if (mod && lower === 'h') {
        if (!selectedNoteId) return;
        e.preventDefault();
        setFindOpen(true);
        setFindShowReplace(true);
        return;
      }

      if (e.key === 'Escape' && isZenMode) {
        const hasBlockingOverlay = Boolean(
          findOpen ||
            historyOpen ||
            notebookModalOpen ||
            securityModalOpen ||
            backupModalOpen ||
            installGuideOpen ||
            pendingTrashNoteId ||
            pendingBulkTrashIds ||
            pendingDeleteNotebook ||
            importExportOpen ||
            Boolean(exportRequest) ||
            confirmState.open ||
            document.querySelector('[role="dialog"], [role="menu"]'),
        );
        if (!hasBlockingOverlay) {
          e.preventDefault();
          setIsZenMode(false);
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    isLocked,
    selectedNoteId,
    isZenMode,
    findOpen,
    historyOpen,
    notebookModalOpen,
    securityModalOpen,
    backupModalOpen,
    installGuideOpen,
    pendingTrashNoteId,
    pendingBulkTrashIds,
    pendingDeleteNotebook,
    importExportOpen,
    exportRequest,
    confirmState.open,
  ]);

  // Derived maps & filtered lists
  const notebooksById = useMemo(
    () => new Map(notebooks.map((nb) => [nb.id, nb])),
    [notebooks],
  );

  const activeNotesCount = useMemo(
    () => notes.filter((n) => n.trashedAt === null).length,
    [notes],
  );

  const trashNotesCount = useMemo(
    () => notes.filter((n) => n.trashedAt !== null).length,
    [notes],
  );

  const notebookNoteCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notes) {
      if (n.trashedAt === null) {
        counts.set(n.notebookId, (counts.get(n.notebookId) ?? 0) + 1);
      }
    }
    return counts;
  }, [notes]);

  const tagsWithCounts = useMemo(() => collectTagsWithCounts(notes), [notes]);
  const allTagNames = useMemo(
    () => tagsWithCounts.map((entry) => entry.tag),
    [tagsWithCounts],
  );

  const visibleNotes = useMemo(
    () =>
      filterAndSortNotes(notes, notebooksById, {
        filter,
        searchQuery,
        sortOrder,
      }),
    [notes, notebooksById, filter, searchQuery, sortOrder],
  );

  // Prune invalid tag filter if its last note is untagged or trashed
  useEffect(() => {
    if (
      filter.type === 'tag' &&
      !tagsWithCounts.some((entry) => entry.tag === filter.tag)
    ) {
      setFilter({type: 'all'});
    }
  }, [filter, tagsWithCounts]);

  // Clear multi-select mode when entering Trash
  useEffect(() => {
    if (filter.type === 'trash') {
      setSelectMode(false);
      setSelectedBulkIds([]);
    }
  }, [filter.type]);

  const validSelectedBulkIds = useMemo(() => {
    if (selectedBulkIds.length === 0) return [];
    const activeVisible = new Set(
      visibleNotes.filter((n) => n.trashedAt === null).map((n) => n.id),
    );
    return selectedBulkIds.filter((id) => activeVisible.has(id));
  }, [selectedBulkIds, visibleNotes]);

  const selectedBulkNotes = useMemo(() => {
    if (validSelectedBulkIds.length === 0) return [];
    const idSet = new Set(validSelectedBulkIds);
    return notes.filter((n) => idSet.has(n.id) && n.trashedAt === null);
  }, [notes, validSelectedBulkIds]);

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) ?? null,
    [notes, selectedNoteId],
  );

  // Keep selectedNoteId valid when filtering changes
  useEffect(() => {
    if (visibleNotes.length === 0) {
      if (
        selectedNoteId !== null &&
        !visibleNotes.some((n) => n.id === selectedNoteId)
      ) {
        setSelectedNoteId(null);
      }
      return;
    }
    if (!selectedNoteId || !visibleNotes.some((n) => n.id === selectedNoteId)) {
      setSelectedNoteId(visibleNotes[0].id);
    }
  }, [visibleNotes, selectedNoteId]);

  useEffect(() => {
    setMoreMenuOpen(false);
    setMoveSubmenuOpen(false);
    setEditorTextStats(null);
    if (!selectedNote) {
      setIsZenMode(false);
      setFindOpen(false);
      setHistoryOpen(false);
      setOutlineHeadings([]);
    } else if (selectedNote.trashedAt !== null) {
      setFindShowReplace(false);
    }
  }, [selectedNote?.id, selectedNote?.trashedAt]);

  // Schedule debounced IndexedDB save (~300ms) + throttled snapshot check
  const scheduleNoteSave = useCallback(
    (updatedNote: Note) => {
      setSaveState('saving');
      pendingNotesRef.current.set(updatedNote.id, updatedNote);
      const existingTimer = saveTimersRef.current.get(updatedNote.id);
      if (existingTimer) clearTimeout(existingTimer);

      const timer = setTimeout(async () => {
        saveTimersRef.current.delete(updatedNote.id);
        const latest = pendingNotesRef.current.get(updatedNote.id);
        pendingNotesRef.current.delete(updatedNote.id);
        if (latest) {
          await saveNote(latest, vaultKeyRef.current);
          await maybeRecordNoteSnapshot(latest);
        }
        if (pendingNotesRef.current.size === 0) {
          setSaveState('saved');
          setLastSavedAt(Date.now());
        }
      }, 300);

      saveTimersRef.current.set(updatedNote.id, timer);
    },
    [maybeRecordNoteSnapshot],
  );

  // Image storage helpers (reusing existing IndexedDB + AES-GCM helpers)
  const getImageById = useCallback(
    (imageId: string) => getImageRecord(imageId, vaultKeyRef.current),
    [],
  );

  const handleSaveImage = useCallback(
    async (payload: {
      mimeType: string;
      dataBase64: string;
      width: number;
      height: number;
    }) => {
      const now = Date.now();
      const image: StoredImage = {
        id: createId('img'),
        mimeType: payload.mimeType,
        dataBase64: payload.dataBase64,
        width: payload.width,
        height: payload.height,
        createdAt: now,
        updatedAt: now,
      };
      await saveImageRecord(image, vaultKeyRef.current);
      setStorageRefreshToken((t) => t + 1);
      return image;
    },
    [],
  );

  const getAllImagesForBackup = useCallback(
    () => getAllImageRecords(vaultKeyRef.current),
    [],
  );

  // Pin / Unpin Note
  const handleTogglePinNote = async (note: Note) => {
    if (note.trashedAt !== null) return;
    const updated: Note = {
      ...note,
      isPinned: !note.isPinned,
    };
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    await saveNote(updated, vaultKeyRef.current);
  };

  // Version History Modal Handlers
  const handleOpenHistory = async () => {
    if (!selectedNote) return;
    await flushPendingSaves();
    setHistoryOpen(true);
    setHistoryLoading(true);
    try {
      const list = await getSnapshotsForNote(
        selectedNote.id,
        vaultKeyRef.current,
      );
      snapshotCacheRef.current.set(selectedNote.id, list);
      setHistorySnapshots(list);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleRestoreSnapshot = async (snapshot: NoteSnapshot) => {
    if (!selectedNote || selectedNote.trashedAt !== null) return;
    await flushPendingSaves();
    // Save safety snapshot of current version before overwriting
    await maybeRecordNoteSnapshot(selectedNote, true);

    const restored: Note = {
      ...selectedNote,
      title: snapshot.title,
      contentHtml: snapshot.contentHtml,
      plainText: htmlToPlainText(snapshot.contentHtml),
      updatedAt: Date.now(),
    };
    setNotes((prev) => prev.map((n) => (n.id === restored.id ? restored : n)));
    setExternalSyncVersion((v) => v + 1);
    await saveNote(restored, vaultKeyRef.current);

    const refreshed = await getSnapshotsForNote(
      restored.id,
      vaultKeyRef.current,
    );
    snapshotCacheRef.current.set(restored.id, refreshed);
    setHistorySnapshots(refreshed);
    setSaveState('saved');
  };

  // Create Note
  const handleCreateNote = async () => {
    let targetNotebookId =
      filter.type === 'notebook'
        ? filter.notebookId
        : notebooks[0]?.id ?? '';

    let nextNotebooks = notebooks;
    if (!targetNotebookId || !notebooksById.has(targetNotebookId)) {
      const now = Date.now();
      const fallbackNb: Notebook = {
        id: createId('nb'),
        name: 'General',
        color: 'slate',
        icon: 'folder',
        createdAt: now,
        updatedAt: now,
      };
      await saveNotebook(fallbackNb, vaultKeyRef.current);
      nextNotebooks = [...notebooks, fallbackNb];
      setNotebooks(nextNotebooks);
      targetNotebookId = fallbackNb.id;
    }

    const now = Date.now();
    const newNote: Note = {
      id: createId('note'),
      notebookId: targetNotebookId,
      title: '',
      contentHtml: '<p></p>',
      plainText: '',
      createdAt: now,
      updatedAt: now,
      trashedAt: null,
      ...(filter.type === 'tag' ? {tags: [filter.tag]} : {}),
    };

    if (filter.type === 'trash') {
      setFilter({type: 'all'});
    }
    setSearchQuery('');
    setNotes((prev) => [newNote, ...prev]);
    setSelectedNoteId(newNote.id);
    setMobilePane('editor');
    await saveNote(newNote, vaultKeyRef.current);
    setSaveState('saved');
    setLastSavedAt(now);
    setStorageRefreshToken((t) => t + 1);
  };

  // Import Drafts into Active Notebook via existing IndexedDB + AES-GCM helpers
  const activeImportNotebook = useMemo(() => {
    if (filter.type === 'notebook') {
      const nb = notebooksById.get(filter.notebookId);
      if (nb) return nb;
    }
    if (selectedNote && selectedNote.trashedAt === null) {
      const nb = notebooksById.get(selectedNote.notebookId);
      if (nb) return nb;
    }
    return notebooks[0];
  }, [filter, notebooksById, selectedNote, notebooks]);

  const handleImportComplete = async (
    drafts: ImportedNoteDraft[],
    destination: ImportDestination,
  ): Promise<string> => {
    if (drafts.length === 0) return '';

    if (destination.mode === 'insert') {
      if (!selectedNote || selectedNote.trashedAt !== null) {
        throw new Error('No editable note is currently open.');
      }
      insertSeqRef.current += 1;
      setPendingInsertRequest({
        id: insertSeqRef.current,
        noteId: selectedNote.id,
        html: destination.html,
      });
      setSaveState('saving');
      return selectedNote.title.trim() || 'Untitled Note';
    }

    await flushPendingSaves();

    let targetNotebookId = destination.notebookId ?? activeImportNotebook?.id ?? '';
    let targetNotebookName =
      notebooksById.get(targetNotebookId)?.name ??
      activeImportNotebook?.name ??
      'General';

    if (destination.newNotebookName) {
      const now = Date.now();
      const createdNb: Notebook = {
        id: createId('nb'),
        name: destination.newNotebookName,
        color: 'cyan',
        icon: 'folder',
        createdAt: now,
        updatedAt: now,
      };
      await saveNotebook(createdNb, vaultKeyRef.current);
      setNotebooks((prev) => [...prev, createdNb]);
      targetNotebookId = createdNb.id;
      targetNotebookName = createdNb.name;
    } else if (!targetNotebookId || !notebooksById.has(targetNotebookId)) {
      const now = Date.now();
      const fallbackNb: Notebook = {
        id: createId('nb'),
        name: 'General',
        color: 'slate',
        icon: 'folder',
        createdAt: now,
        updatedAt: now,
      };
      await saveNotebook(fallbackNb, vaultKeyRef.current);
      setNotebooks((prev) => [...prev, fallbackNb]);
      targetNotebookId = fallbackNb.id;
      targetNotebookName = fallbackNb.name;
    }

    const baseTime = Date.now();
    const createdNotes: Note[] = drafts.map((draft, idx) => {
      const stamp = baseTime + (drafts.length - idx);
      return {
        id: createId('note'),
        notebookId: targetNotebookId,
        title: draft.title,
        contentHtml: draft.contentHtml || '<p></p>',
        plainText: draft.plainText || htmlToPlainText(draft.contentHtml || ''),
        createdAt: stamp,
        updatedAt: stamp,
        trashedAt: null,
      };
    });

    await saveManyNotes(createdNotes, vaultKeyRef.current);

    if (destination.newNotebookName) {
      setFilter({type: 'notebook', notebookId: targetNotebookId});
    } else if (filter.type === 'trash') {
      setFilter({type: 'all'});
    }
    setSearchQuery('');
    setNotes((prev) => [...createdNotes, ...prev]);
    setSelectedNoteId(createdNotes[0].id);
    setExternalSyncVersion((v) => v + 1);
    setMobilePane('editor');
    setSaveState('saved');
    setLastSavedAt(baseTime);
    setStorageRefreshToken((t) => t + 1);
    return targetNotebookName;
  };

  const openImportModal = () => {
    setExportRequest(null);
    setImportExportTab('import');
    setImportExportOpen(true);
  };

  const openExportModal = () => {
    setExportRequest(null);
    setImportExportTab('export');
    setImportExportScope(selectedNote ? 'note' : 'notebook');
    setImportExportOpen(true);
  };

  const handleInsertConsumed = useCallback((id: number) => {
    setPendingInsertRequest((prev) => (prev && prev.id === id ? null : prev));
  }, []);

  // Update active note fields
  const handleTitleChange = (nextTitle: string) => {
    if (!selectedNote || selectedNote.trashedAt !== null) return;
    const updated: Note = {
      ...selectedNote,
      title: nextTitle,
      updatedAt: Date.now(),
    };
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    scheduleNoteSave(updated);
  };

  const handleContentChange = useCallback(
    (nextHtml: string) => {
      setNotes((prev) => {
        const current = prev.find((n) => n.id === selectedNoteId);
        if (!current || current.trashedAt !== null) return prev;
        if (current.contentHtml === nextHtml) return prev;
        const updated: Note = {
          ...current,
          contentHtml: nextHtml,
          plainText: htmlToPlainText(nextHtml),
          updatedAt: Date.now(),
        };
        scheduleNoteSave(updated);
        return prev.map((n) => (n.id === updated.id ? updated : n));
      });
    },
    [selectedNoteId, scheduleNoteSave],
  );

  const handleMoveNoteNotebook = async (
    nextNotebookId: string,
    notify = false,
    noteOverride?: Note,
  ) => {
    const target = noteOverride ?? selectedNote;
    if (!target || target.trashedAt !== null || target.notebookId === nextNotebookId) {
      return;
    }
    const existingTimer = saveTimersRef.current.get(target.id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      saveTimersRef.current.delete(target.id);
    }
    const latestDraft = pendingNotesRef.current.get(target.id) ?? target;
    pendingNotesRef.current.delete(target.id);
    const now = Date.now();
    const updated: Note = {
      ...latestDraft,
      notebookId: nextNotebookId,
      updatedAt: now,
    };
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    await saveNote(updated, vaultKeyRef.current);
    if (pendingNotesRef.current.size === 0) {
      setSaveState('saved');
    }
    setLastSavedAt(now);
    if (notify) {
      const targetName =
        notebooksById.get(nextNotebookId)?.name ?? 'notebook';
      showActionToast(`Moved to ${targetName}`);
    }
  };

  const backlinks = useMemo(
    () => computeBacklinks(notes, selectedNoteId),
    [notes, selectedNoteId],
  );

  const linkableNotes = useMemo(
    () =>
      notes
        .filter((n) => n.trashedAt === null)
        .map((n) => ({
          id: n.id,
          title: n.title,
          notebookId: n.notebookId,
        })),
    [notes],
  );

  const getNoteLinkInfo = useCallback(
    (targetId: string) => {
      const found = notes.find((n) => n.id === targetId);
      if (!found) {
        return {title: '', exists: false, trashed: false};
      }
      return {
        title: found.title.trim() || 'Untitled Note',
        exists: true,
        trashed: found.trashedAt !== null,
      };
    },
    [notes],
  );

  const handleOpenNoteLink = useCallback(
    (targetId: string) => {
      const target = notes.find((n) => n.id === targetId);
      if (!target || target.trashedAt !== null) {
        showActionToast('Linked note is in Trash or no longer exists.');
        return;
      }
      if (filter.type === 'trash') {
        setFilter({type: 'notebook', notebookId: target.notebookId});
      } else if (
        filter.type === 'notebook' &&
        filter.notebookId !== target.notebookId
      ) {
        setFilter({type: 'notebook', notebookId: target.notebookId});
      } else if (
        filter.type === 'tag' &&
        !normalizeTags(target.tags).includes(filter.tag)
      ) {
        setFilter({type: 'all'});
      }
      if (searchQuery.trim()) {
        setSearchQuery('');
      }
      setSelectedNoteId(target.id);
      setMobilePane('editor');
    },
    [notes, filter, searchQuery, showActionToast],
  );

  const handleDuplicateNote = async (source: Note) => {
    if (source.trashedAt !== null) return;
    const pendingDraft = pendingNotesRef.current.get(source.id) ?? source;
    const imageIds = extractImageIdsFromHtml(pendingDraft.contentHtml);
    const idMap = new Map<string, string>();
    const now = Date.now();

    for (const oldId of imageIds) {
      const existing = await getImageRecord(oldId, vaultKeyRef.current);
      if (!existing) continue;
      const newImageId = createId('img');
      const cloned: StoredImage = {
        ...existing,
        id: newImageId,
        createdAt: now,
        updatedAt: now,
      };
      await saveImageRecord(cloned, vaultKeyRef.current);
      idMap.set(oldId, newImageId);
    }

    const clonedHtml = rewriteImageIdsInHtml(pendingDraft.contentHtml, idMap);
    const duplicate: Note = {
      id: createId('note'),
      notebookId: pendingDraft.notebookId,
      title: buildDuplicateTitle(pendingDraft.title),
      contentHtml: clonedHtml,
      plainText: pendingDraft.plainText || htmlToPlainText(clonedHtml),
      createdAt: now,
      updatedAt: now,
      trashedAt: null,
      isPinned: false,
      ...(pendingDraft.tags && pendingDraft.tags.length > 0
        ? {tags: [...pendingDraft.tags]}
        : {}),
    };

    await saveNote(duplicate, vaultKeyRef.current);
    setNotes((prev) => [duplicate, ...prev]);
    setSelectedNoteId(duplicate.id);
    setMobilePane('editor');
    setSaveState('saved');
    setLastSavedAt(now);
    setStorageRefreshToken((t) => t + 1);
    showActionToast('Note duplicated');
  };

  const handleCopyNote = async (source: Note) => {
    const draft = pendingNotesRef.current.get(source.id) ?? source;
    const title = draft.title.trim() || 'Untitled Note';
    const notebookName = notebooksById.get(draft.notebookId)?.name;
    const safeBodyHtml = sanitizeHtmlForPreview(draft.contentHtml || '');
    const htmlPayload = `<h1>${escapeHtml(title)}</h1>${safeBodyHtml}`;
    const plainPayload = buildPlainTextExport(
      [
        {
          title,
          notebookName,
          updatedAt: draft.updatedAt,
          contentHtml: draft.contentHtml || '',
        },
      ],
      {
        includeDivider: false,
        includeMeta: false,
        pageBreakBetweenNotes: false,
      },
    ).trim();

    try {
      if (
        typeof ClipboardItem !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === 'function'
      ) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([htmlPayload], {type: 'text/html'}),
            'text/plain': new Blob([plainPayload], {type: 'text/plain'}),
          }),
        ]);
        showActionToast('Copied to clipboard');
        return;
      }
    } catch {
      // Fall through to plain-text clipboard write
    }

    try {
      await navigator.clipboard.writeText(plainPayload);
      showActionToast('Copied to clipboard');
    } catch {
      showActionToast('Could not copy to clipboard');
    }
  };

  // Trash / Restore / Permanent Delete Note
  const handleMoveToTrash = async (note: Note) => {
    const existingTimer = saveTimersRef.current.get(note.id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      saveTimersRef.current.delete(note.id);
    }
    const pendingDraft = pendingNotesRef.current.get(note.id) ?? note;
    pendingNotesRef.current.delete(note.id);

    const now = Date.now();
    const updated: Note = {
      ...pendingDraft,
      trashedAt: now,
      updatedAt: now,
    };
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    await saveNote(updated, vaultKeyRef.current);
    if (pendingNotesRef.current.size === 0) {
      setSaveState('saved');
    }
  };

  const requestDeleteNote = (noteId: string) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target || target.trashedAt !== null) return;
    if (!trashPreferences.skipTrashRetentionPrompt) {
      setPendingTrashNoteId(noteId);
      return;
    }
    void handleMoveToTrash(target);
  };

  const handleChangeSortOrder = (nextOrder: NoteSortOrder) => {
    setSortOrder(nextOrder);
    saveSortPreference(nextOrder);
  };

  const handleAddNoteTag = async (note: Note, rawTag: string) => {
    if (note.trashedAt !== null) return;
    const nextTags = addTagToList(note.tags, rawTag);
    const currentTags = normalizeTags(note.tags);
    if (
      nextTags.length === currentTags.length &&
      nextTags.every((t, i) => t === currentTags[i])
    ) {
      return;
    }
    const updated: Note = {
      ...note,
      tags: nextTags,
      updatedAt: Date.now(),
    };
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    await saveNote(updated, vaultKeyRef.current);
  };

  const handleRemoveNoteTag = async (note: Note, tag: string) => {
    if (note.trashedAt !== null) return;
    const nextTags = removeTagFromList(note.tags, tag);
    const updated: Note = {
      ...note,
      tags: nextTags,
      updatedAt: Date.now(),
    };
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    await saveNote(updated, vaultKeyRef.current);
  };

  const toggleBulkSelectId = (noteId: string) => {
    setSelectMode(true);
    setSelectedBulkIds((prev) =>
      prev.includes(noteId)
        ? prev.filter((id) => id !== noteId)
        : [...prev, noteId],
    );
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedBulkIds([]);
  };

  const handleSelectAllVisible = () => {
    setSelectMode(true);
    setSelectedBulkIds(
      visibleNotes.filter((n) => n.trashedAt === null).map((n) => n.id),
    );
  };

  const flushPendingDrafts = (targetIds: Set<string>, sourceNotes: Note[]) => {
    const resolved = new Map<string, Note>();
    for (const note of sourceNotes) {
      if (!targetIds.has(note.id)) continue;
      const existingTimer = saveTimersRef.current.get(note.id);
      if (existingTimer) {
        clearTimeout(existingTimer);
        saveTimersRef.current.delete(note.id);
      }
      const pendingDraft = pendingNotesRef.current.get(note.id) ?? note;
      pendingNotesRef.current.delete(note.id);
      resolved.set(note.id, pendingDraft);
    }
    return resolved;
  };

  const handleBulkMove = async (targetNotebookId: string) => {
    if (validSelectedBulkIds.length === 0) return;
    const idSet = new Set(validSelectedBulkIds);
    const drafts = flushPendingDrafts(idSet, notes);
    const now = Date.now();
    const updatedList: Note[] = [];
    for (const note of drafts.values()) {
      if (note.notebookId === targetNotebookId) continue;
      updatedList.push({...note, notebookId: targetNotebookId, updatedAt: now});
    }
    if (updatedList.length > 0) {
      const byId = new Map(updatedList.map((n) => [n.id, n]));
      setNotes((prev) => prev.map((n) => byId.get(n.id) ?? n));
      await saveManyNotes(updatedList, vaultKeyRef.current);
      if (pendingNotesRef.current.size === 0) setSaveState('saved');
    }
    exitSelectMode();
  };

  const handleBulkTag = async (rawTag: string, mode: 'add' | 'remove') => {
    if (validSelectedBulkIds.length === 0) return;
    const idSet = new Set(validSelectedBulkIds);
    const drafts = flushPendingDrafts(idSet, notes);
    const now = Date.now();
    const updatedList: Note[] = [];
    for (const note of drafts.values()) {
      const prevTags = normalizeTags(note.tags);
      const nextTags = applyBulkTagOperation(prevTags, rawTag, mode);
      const changed =
        nextTags.length !== prevTags.length ||
        nextTags.some((t, i) => t !== prevTags[i]);
      if (!changed) continue;
      updatedList.push({...note, tags: nextTags, updatedAt: now});
    }
    if (updatedList.length > 0) {
      const byId = new Map(updatedList.map((n) => [n.id, n]));
      setNotes((prev) => prev.map((n) => byId.get(n.id) ?? n));
      await saveManyNotes(updatedList, vaultKeyRef.current);
      if (pendingNotesRef.current.size === 0) setSaveState('saved');
    }
  };

  const handleBulkPin = async () => {
    if (selectedBulkNotes.length === 0) return;
    const nextPin = shouldBulkPin(selectedBulkNotes);
    const idSet = new Set(selectedBulkNotes.map((n) => n.id));
    const drafts = flushPendingDrafts(idSet, notes);
    const now = Date.now();
    const updatedList: Note[] = [];
    for (const note of drafts.values()) {
      if (Boolean(note.isPinned) === nextPin) continue;
      updatedList.push({...note, isPinned: nextPin, updatedAt: now});
    }
    if (updatedList.length > 0) {
      const byId = new Map(updatedList.map((n) => [n.id, n]));
      setNotes((prev) => prev.map((n) => byId.get(n.id) ?? n));
      await saveManyNotes(updatedList, vaultKeyRef.current);
      if (pendingNotesRef.current.size === 0) setSaveState('saved');
    }
  };

  const executeBulkMoveToTrash = async (
    targetIds: string[],
    sourceNotes: Note[],
  ) => {
    const idSet = new Set(targetIds);
    const drafts = flushPendingDrafts(idSet, sourceNotes);
    const now = Date.now();
    const updatedList: Note[] = [];
    for (const note of drafts.values()) {
      if (note.trashedAt !== null) continue;
      updatedList.push({...note, trashedAt: now, updatedAt: now});
    }
    if (updatedList.length > 0) {
      const byId = new Map(updatedList.map((n) => [n.id, n]));
      setNotes(sourceNotes.map((n) => byId.get(n.id) ?? n));
      await saveManyNotes(updatedList, vaultKeyRef.current);
      if (pendingNotesRef.current.size === 0) setSaveState('saved');
    } else if (sourceNotes.length !== notes.length) {
      setNotes(sourceNotes);
    }
    exitSelectMode();
  };

  const handleBulkExportZip = () => {
    if (selectedBulkNotes.length === 0) return;
    const count = selectedBulkNotes.length;
    const sections: HtmlExportSection[] = selectedBulkNotes.map((note) => {
      const draft = pendingNotesRef.current.get(note.id) ?? note;
      return {
        title: draft.title || 'Untitled Note',
        notebookName: notebooksById.get(draft.notebookId)?.name,
        updatedAt: draft.updatedAt,
        contentHtml: draft.contentHtml,
      };
    });
    const scopeLabel = `Selected Notes (${count})`;
    setImportExportOpen(false);
    setExportRequest({
      format: 'zip',
      filename: `Selected_Notes_${count}.zip`,
      documentTitle: scopeLabel,
      sections,
      isNotebook: true,
      notebookName: scopeLabel,
      scopeLabel,
    });
  };

  const handleBulkTrash = () => {
    if (validSelectedBulkIds.length === 0) return;
    if (!trashPreferences.skipTrashRetentionPrompt) {
      setPendingBulkTrashIds(validSelectedBulkIds);
      return;
    }
    void executeBulkMoveToTrash(validSelectedBulkIds, notes);
  };

  const handleConfirmTrashRetention = async (
    days: TrashRetentionDays,
    skipFuturePrompts: boolean,
  ) => {
    const targetId = pendingTrashNoteId;
    const bulkTargetIds = pendingBulkTrashIds;
    setPendingTrashNoteId(null);
    setPendingBulkTrashIds(null);

    const nextPrefs: TrashPreferences = {
      trashRetentionDays: days,
      skipTrashRetentionPrompt: skipFuturePrompts,
    };
    setTrashPreferences(nextPrefs);
    await saveTrashPreferences(nextPrefs);

    const cleanedNotes = await runTrashMaintenance(notes, days);
    if (bulkTargetIds && bulkTargetIds.length > 0) {
      await executeBulkMoveToTrash(bulkTargetIds, cleanedNotes);
      return;
    }

    const target = cleanedNotes.find((n) => n.id === targetId);
    if (target && target.trashedAt === null) {
      const existingTimer = saveTimersRef.current.get(target.id);
      if (existingTimer) {
        clearTimeout(existingTimer);
        saveTimersRef.current.delete(target.id);
      }
      const pendingDraft = pendingNotesRef.current.get(target.id) ?? target;
      pendingNotesRef.current.delete(target.id);

      const now = Date.now();
      const updated: Note = {
        ...pendingDraft,
        trashedAt: now,
        updatedAt: now,
      };
      setNotes(cleanedNotes.map((n) => (n.id === updated.id ? updated : n)));
      await saveNote(updated, vaultKeyRef.current);
      if (pendingNotesRef.current.size === 0) {
        setSaveState('saved');
      }
    } else if (cleanedNotes.length !== notes.length) {
      setNotes(cleanedNotes);
    }
  };

  const handleUpdateTrashRetentionDays = async (days: TrashRetentionDays) => {
    const nextPrefs: TrashPreferences = {
      ...trashPreferences,
      trashRetentionDays: days,
    };
    setTrashPreferences(nextPrefs);
    await saveTrashPreferences(nextPrefs);

    const cleanedNotes = await runTrashMaintenance(notes, days);
    if (cleanedNotes.length !== notes.length) {
      setNotes(cleanedNotes);
    }
  };

  const handleOpenTrashView = async () => {
    setFilter({type: 'trash'});
    setMobilePane('list');
    if (window.innerWidth < 768) setSidebarOpen(false);
    const cleanedNotes = await runTrashMaintenance(
      notes,
      trashPreferences.trashRetentionDays,
    );
    if (cleanedNotes.length !== notes.length) {
      setNotes(cleanedNotes);
    }
  };

  const handleRestoreNote = async (note: Note) => {
    let targetNotebookId = note.notebookId;
    if (!notebooksById.has(targetNotebookId)) {
      if (notebooks[0]) {
        targetNotebookId = notebooks[0].id;
      } else {
        const now = Date.now();
        const restoredNb: Notebook = {
          id: createId('nb'),
          name: 'General',
          color: 'slate',
          icon: 'folder',
          createdAt: now,
          updatedAt: now,
        };
        await saveNotebook(restoredNb, vaultKeyRef.current);
        setNotebooks((prev) => [...prev, restoredNb]);
        targetNotebookId = restoredNb.id;
      }
    }
    const updated: Note = {
      ...note,
      notebookId: targetNotebookId,
      trashedAt: null,
      updatedAt: Date.now(),
    };
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    await saveNote(updated, vaultKeyRef.current);
  };

  const requestPermanentDeleteNote = (note: Note) => {
    const displayTitle = note.title.trim() || 'Untitled Note';
    setConfirmState({
      open: true,
      title: 'Delete Note Permanently?',
      description: `"${displayTitle}" will be permanently erased from local storage. This cannot be undone.`,
      confirmLabel: 'Delete Forever',
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({...s, open: false}));
        setNotes((prev) => prev.filter((n) => n.id !== note.id));
        await permanentlyDeleteNotes([note], notes);
        setStorageRefreshToken((t) => t + 1);
      },
    });
  };

  const requestEmptyTrash = () => {
    const trashed = notes.filter((n) => n.trashedAt !== null);
    if (trashed.length === 0) return;
    setConfirmState({
      open: true,
      title: 'Empty Trash?',
      description: `Permanently erase all ${trashed.length} trashed note${trashed.length === 1 ? '' : 's'} from local storage? This cannot be undone.`,
      confirmLabel: 'Empty Trash',
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({...s, open: false}));
        setNotes((prev) => prev.filter((n) => n.trashedAt === null));
        await permanentlyDeleteNotes(trashed, notes);
        setStorageRefreshToken((t) => t + 1);
      },
    });
  };

  // Notebook CRUD
  const handleSaveNotebookModal = async (payload: {
    name: string;
    color: NotebookColor;
    icon: NotebookIcon;
  }) => {
    const now = Date.now();
    if (editingNotebook) {
      const updated: Notebook = {
        ...editingNotebook,
        name: payload.name,
        color: payload.color,
        icon: payload.icon,
        updatedAt: now,
      };
      setNotebooks((prev) =>
        prev.map((nb) => (nb.id === updated.id ? updated : nb)),
      );
      await saveNotebook(updated, vaultKeyRef.current);
    } else {
      const created: Notebook = {
        id: createId('nb'),
        name: payload.name,
        color: payload.color,
        icon: payload.icon,
        createdAt: now,
        updatedAt: now,
      };
      setNotebooks((prev) => [...prev, created]);
      setFilter({type: 'notebook', notebookId: created.id});
      await saveNotebook(created, vaultKeyRef.current);
    }
    setNotebookModalOpen(false);
    setEditingNotebook(null);
  };

  const requestDeleteNotebook = (nb: Notebook) => {
    setPendingDeleteNotebook(nb);
  };

  const handleConfirmDeleteNotebook = async (
    days: TrashRetentionDays,
    skipFuturePrompts: boolean,
  ) => {
    const targetNb = pendingDeleteNotebook;
    setPendingDeleteNotebook(null);
    if (!targetNb) return;

    const hasAffectedActiveNotes = notes.some(
      (n) => n.notebookId === targetNb.id && n.trashedAt === null,
    );

    let effectiveNotes = notes;
    if (hasAffectedActiveNotes && !trashPreferences.skipTrashRetentionPrompt) {
      const nextPrefs: TrashPreferences = {
        trashRetentionDays: days,
        skipTrashRetentionPrompt: skipFuturePrompts,
      };
      if (
        nextPrefs.trashRetentionDays !== trashPreferences.trashRetentionDays ||
        nextPrefs.skipTrashRetentionPrompt !==
          trashPreferences.skipTrashRetentionPrompt
      ) {
        setTrashPreferences(nextPrefs);
        await saveTrashPreferences(nextPrefs);
      }
      if (days !== trashPreferences.trashRetentionDays) {
        effectiveNotes = await runTrashMaintenance(notes, days);
      }
    }

    const now = Date.now();
    const trashedAffected: Note[] = [];
    const updatedNotes = effectiveNotes.map((n) => {
      if (n.notebookId === targetNb.id && n.trashedAt === null) {
        const existingTimer = saveTimersRef.current.get(n.id);
        if (existingTimer) {
          clearTimeout(existingTimer);
          saveTimersRef.current.delete(n.id);
        }
        const pendingDraft = pendingNotesRef.current.get(n.id) ?? n;
        pendingNotesRef.current.delete(n.id);
        const trashed: Note = {
          ...pendingDraft,
          trashedAt: now,
          updatedAt: now,
        };
        trashedAffected.push(trashed);
        return trashed;
      }
      return n;
    });

    setNotebooks((prev) => prev.filter((item) => item.id !== targetNb.id));
    setNotes(updatedNotes);
    if (filter.type === 'notebook' && filter.notebookId === targetNb.id) {
      setFilter({type: 'all'});
    }
    await deleteNotebookRecord(targetNb.id);
    if (trashedAffected.length > 0) {
      await saveManyNotes(trashedAffected, vaultKeyRef.current);
    }
    if (pendingNotesRef.current.size === 0) {
      setSaveState('saved');
    }
  };

  // Symbol recents tracking
  const handleUseSymbol = (char: string) => {
    setRecentSymbols((prev) => {
      const next = [char, ...prev.filter((c) => c !== char)].slice(0, 12);
      void saveRecentSymbols(next);
      return next;
    });
  };

  // Security modal handlers
  const verifyCurrentPassphraseIfEnabled = async (currentPassphrase: string) => {
    if (!security.enabled) return;
    const latestMeta = await getSecurityMeta();
    const saltBytes = base64ToBytes(latestMeta.salt);
    const derived = await deriveAesKey(
      currentPassphrase,
      saltBytes,
      latestMeta.iterations,
    );
    const ok = await verifyKey(
      derived,
      latestMeta.verifierIv,
      latestMeta.verifierCiphertext,
    );
    if (!ok) {
      throw new Error('Current passphrase or PIN is incorrect.');
    }
  };

  const handleEnableOrChangePassphrase = async (
    currentPassphrase: string,
    newPassphrase: string,
    autoLockMinutes: AutoLockMinutes,
  ) => {
    await flushPendingSaves();
    await verifyCurrentPassphraseIfEnabled(currentPassphrase);
    const res = await enableOrChangeVaultPassphrase({
      currentVaultKey: vaultKeyRef.current,
      newPassphrase,
      autoLockMinutes,
      notebooks,
      notes,
    });
    vaultKeyRef.current = res.key;
    setSecurity(res.security);
  };

  const handleRemovePassphrase = async (currentPassphrase: string) => {
    await flushPendingSaves();
    await verifyCurrentPassphraseIfEnabled(currentPassphrase);
    const nextSecurity = await disableVaultPassphrase({
      currentVaultKey: vaultKeyRef.current,
      notebooks,
      notes,
    });
    vaultKeyRef.current = null;
    setSecurity(nextSecurity);
  };

  const handleUpdateAutoLock = async (minutes: AutoLockMinutes) => {
    const next = {...security, autoLockMinutes: minutes};
    setSecurity(next);
    await saveSecurityMeta(next);
  };

  // Backup restore handlers
  const handleRestoreBackup = async (
    data: BackupData,
    strategy: 'merge' | 'replace',
  ) => {
    await flushPendingSaves();
    if (strategy === 'replace') {
      await replaceAllData(data, vaultKeyRef.current);
      setNotebooks(data.notebooks);
      setNotes(data.notes);
      setFilter({type: 'all'});
      const firstActive = [...data.notes]
        .filter((n) => n.trashedAt === null)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0];
      setSelectedNoteId(firstActive?.id ?? null);
    } else {
      const merged = await mergeBackupData(
        {notebooks, notes},
        data,
        vaultKeyRef.current,
      );
      setNotebooks(merged.notebooks);
      setNotes(merged.notes);
    }
    setStorageRefreshToken((t) => t + 1);
    setLastSavedAt(Date.now());
  };

  const handleRequestReplaceConfirm = (
    data: BackupData,
    proceed: () => Promise<void>,
  ) => {
    setConfirmState({
      open: true,
      title: 'Replace All Local Notes?',
      description: `This will permanently overwrite all existing notebooks and notes with the ${data.notebooks.length} notebooks and ${data.notes.length} notes from this backup file.`,
      confirmLabel: 'Replace All',
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({...s, open: false}));
        await proceed();
      },
    });
  };

  // Install button click
  const handleInstallClick = async () => {
    if (canPromptInstall) {
      const result = await triggerInstall();
      if (result === 'fallback') {
        setInstallGuideOpen(true);
      }
    } else {
      setInstallGuideOpen(true);
    }
  };

  // Active header label for Note List
  const activeViewLabel = useMemo(() => {
    if (searchQuery.trim()) {
      return `Search: "${searchQuery.trim()}"`;
    }
    if (filter.type === 'all') return 'All Notes';
    if (filter.type === 'trash') return 'Trash';
    if (filter.type === 'tag') return `#${filter.tag}`;
    return notebooksById.get(filter.notebookId)?.name ?? 'Notebook';
  }, [filter, searchQuery, notebooksById]);

  const selectedNotebook = selectedNote
    ? notebooksById.get(selectedNote.notebookId)
    : undefined;

  const exportTargetNotebook = selectedNotebook ?? activeImportNotebook;

  const selectedNotebookNotes = useMemo(() => {
    if (!exportTargetNotebook) return [];
    return notes.filter(
      (n) => n.notebookId === exportTargetNotebook.id && n.trashedAt === null,
    );
  }, [notes, exportTargetNotebook]);

  const wordStats = useMemo(
    () => countWordsAndChars(selectedNote?.plainText ?? ''),
    [selectedNote?.plainText],
  );

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 text-sm">
        Opening local workspace…
      </div>
    );
  }

  if (isLocked) {
    return (
      <VaultUnlockScreen
        theme={theme}
        onToggleTheme={toggleTheme}
        onUnlock={handleUnlockVault}
      />
    );
  }

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Application Header */}
      {!isZenMode && (
        <header className="no-print h-14 shrink-0 flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={
                sidebarOpen
                  ? 'Collapse notebooks sidebar'
                  : 'Expand notebooks sidebar'
              }
              title={
                sidebarOpen
                  ? 'Collapse notebooks sidebar'
                  : 'Expand notebooks sidebar'
              }
              aria-expanded={sidebarOpen}
              data-testid="sidebar-toggle-btn"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <img
                src={`${import.meta.env.BASE_URL}icon.svg`}
                alt="Local Note"
                className="w-7 h-7 rounded-md shrink-0"
              />
              <span className="text-sm sm:text-base font-bold tracking-tight whitespace-nowrap truncate">
                Local Note
              </span>
            </div>

            <span className="hidden md:inline-block text-slate-300 dark:text-slate-700">
              ·
            </span>

            {/* Live Offline Ready status badge */}
            <div
              className="hidden md:flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
              data-testid="offline-status-badge"
            >
              {!isOnline ? (
                <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                  <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Offline Mode</span>
                </span>
              ) : offlineReady ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Offline Ready</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Local Storage</span>
                </span>
              )}
            </div>
          </div>

          {/* Header Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {security.enabled && (
              <button
                type="button"
                onClick={() => void handleLockVault()}
                aria-label="Lock Vault Now"
                title="Lock Vault Now"
                data-testid="instant-lock-btn"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors"
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setBackupModalOpen(true)}
              aria-label="Backup"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              title="Encrypted .json Backup & Restore"
            >
              <FileJson className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Backup</span>
            </button>

            <button
              type="button"
              onClick={() => setSecurityModalOpen(true)}
              aria-label="Security"
              className={`inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                security.enabled
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/70'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
              title="Vault Encryption & Lock Settings"
            >
              {security.enabled ? (
                <ShieldCheck className="w-3.5 h-3.5" />
              ) : (
                <Shield className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">Security</span>
            </button>

            {isInstalled || isAppMode ? (
              <button
                type="button"
                onClick={() => void checkForUpdate()}
                disabled={
                  updateStatus === 'checking' ||
                  updateStatus === 'downloading' ||
                  updateStatus === 'ready-to-reload' ||
                  updateStatus === 'applying'
                }
                aria-label={
                  hasWaitingUpdate ? 'Update available — check update' : 'Update'
                }
                data-testid="app-update-btn"
                className="relative inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
                title={
                  hasWaitingUpdate
                    ? 'A new update is waiting — click to review'
                    : 'Check for app updates'
                }
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-cyan-700 dark:text-cyan-400 ${
                    updateStatus === 'checking' ||
                    updateStatus === 'downloading' ||
                    updateStatus === 'applying'
                      ? 'animate-spin'
                      : ''
                  }`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">
                  {updateStatus === 'checking' ? 'Checking…' : 'Update'}
                </span>
                {hasWaitingUpdate && (
                  <span
                    data-testid="update-waiting-dot"
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-900"
                  />
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleInstallClick}
                aria-label="Install App"
                className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
                title="Install Local Note as an Offline Desktop/Mobile App"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Install App</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
              }
              title={
                theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
              }
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </header>
      )}

      {/* 3-Zone Workspace Body */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Mobile Backdrop when sidebar open */}
        {!isZenMode && sidebarOpen && (
          <div
            className="no-print md:hidden fixed inset-0 top-14 z-20 bg-slate-950/40"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Zone 1: Left Sidebar (Notebooks & Search) */}
        {!isZenMode && sidebarOpen && (
          <aside
            aria-label="Notebooks and Search"
            className="no-print w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/70 flex flex-col min-h-0 max-md:fixed max-md:inset-y-0 max-md:top-14 max-md:left-0 max-md:z-30 max-md:bg-white max-md:dark:bg-slate-900 max-md:shadow-xl"
          >
            {/* Instant Local Search */}
            <div className="p-3 border-b border-slate-200 dark:border-slate-800">
              <div className="relative">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search notes, H₂O…"
                  aria-label="Search notes"
                  className="w-full pl-8 pr-7 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <nav className="flex-1 overflow-y-auto p-2.5 space-y-5">
              {/* Primary Views */}
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setFilter({type: 'all'});
                    setMobilePane('list');
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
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

              {/* Notebooks Section */}
              <div>
                <div className="flex items-center justify-between px-2 mb-1.5">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Notebooks
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingNotebook(null);
                      setNotebookModalOpen(true);
                    }}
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
                    const count = notebookNoteCounts.get(nb.id) ?? 0;

                    return (
                      <div
                        key={nb.id}
                        data-testid={`sidebar-notebook-${nb.id}`}
                        onDragOver={(e) => {
                          if (!Array.from(e.dataTransfer.types).includes(NOTE_DRAG_MIME)) {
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
                            !e.currentTarget.contains(
                              e.relatedTarget as Node | null,
                            )
                          ) {
                            setDragOverNotebookId((curr) =>
                              curr === nb.id ? null : curr,
                            );
                          }
                        }}
                        onDrop={(e) => {
                          const droppedId =
                            e.dataTransfer.getData(NOTE_DRAG_MIME);
                          if (!droppedId) return;
                          e.preventDefault();
                          setDragOverNotebookId(null);
                          draggingNoteRef.current = null;
                          const droppedNote = notes.find(
                            (n) => n.id === droppedId && n.trashedAt === null,
                          );
                          if (!droppedNote || droppedNote.notebookId === nb.id) {
                            return;
                          }
                          void handleMoveNoteNotebook(nb.id, true, droppedNote);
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
                          onClick={() => {
                            setFilter({type: 'notebook', notebookId: nb.id});
                            setMobilePane('list');
                            if (window.innerWidth < 768) setSidebarOpen(false);
                          }}
                          className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-2 text-left text-sm font-medium text-slate-800 dark:text-slate-200"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className={`shrink-0 ${colorMeta.textClass}`}>
                              <NotebookIconGlyph
                                icon={nb.icon}
                                className="w-4 h-4"
                              />
                            </span>
                            <span className="truncate">{nb.name}</span>
                          </span>
                          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                            {count}
                          </span>
                        </button>

                        <div className="flex items-center opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNotebook(nb);
                              setNotebookModalOpen(true);
                            }}
                            aria-label={`Rename notebook ${nb.name}`}
                            title="Rename or customize notebook"
                            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => requestDeleteNotebook(nb)}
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

              {/* Tags Section */}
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
                      const isSelected =
                        filter.type === 'tag' && filter.tag === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => {
                            setFilter({type: 'tag', tag});
                            setMobilePane('list');
                            if (window.innerWidth < 768) setSidebarOpen(false);
                          }}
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

              {/* Trash */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => void handleOpenTrashView()}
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
        )}

        {/* Zone 2: Middle Column (Note List) */}
        {!isZenMode && (
          <section
            aria-label="Note list"
            className={`no-print w-full md:w-72 lg:w-80 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-0 ${
              mobilePane === 'editor' ? 'hidden md:flex' : 'flex'
            }`}
          >
            <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {activeViewLabel}
                </h2>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                  {visibleNotes.length}{' '}
                  {visibleNotes.length === 1 ? 'note' : 'notes'}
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
                        {trashPreferences.trashRetentionDays} days
                      </span>
                    </div>
                    <TrashRetentionSlider
                      value={trashPreferences.trashRetentionDays}
                      onChange={(days) =>
                        void handleUpdateTrashRetentionDays(days)
                      }
                    />
                  </div>

                  <button
                    type="button"
                    onClick={requestEmptyTrash}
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
                    onClick={() => void handleCreateNote()}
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
                          handleChangeSortOrder(e.target.value as NoteSortOrder)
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
                      aria-pressed={selectMode}
                      aria-label="Toggle select mode"
                      data-testid="toggle-select-mode"
                      disabled={visibleNotes.length === 0 && !selectMode}
                      onClick={() => {
                        if (selectMode) {
                          exitSelectMode();
                        } else {
                          setSelectMode(true);
                        }
                      }}
                      className={`h-8 inline-flex items-center gap-1 px-2.5 rounded-md border text-xs font-medium transition-colors shrink-0 disabled:opacity-45 disabled:pointer-events-none ${
                        selectMode
                          ? 'border-cyan-600 bg-cyan-50 dark:bg-cyan-950/50 text-cyan-800 dark:text-cyan-200'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      <CheckSquare className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{selectMode ? 'Done' : 'Select'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {selectMode && filter.type !== 'trash' && (
              <BulkActionBar
                selectedCount={validSelectedBulkIds.length}
                totalVisibleCount={
                  visibleNotes.filter((n) => n.trashedAt === null).length
                }
                shouldPin={shouldBulkPin(selectedBulkNotes)}
                notebooks={notebooks}
                allTags={allTagNames}
                onSelectAll={handleSelectAllVisible}
                onClearSelection={exitSelectMode}
                onMove={(nbId) => void handleBulkMove(nbId)}
                onTag={(tag, mode) => void handleBulkTag(tag, mode)}
                onTogglePin={() => void handleBulkPin()}
                onExportZip={handleBulkExportZip}
                onTrash={handleBulkTrash}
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
                        ? `Deleted notes are kept for ${trashPreferences.trashRetentionDays} days before permanent erasure.`
                        : 'Click "+ New Note" above to start writing.'}
                  </p>
                </div>
              ) : (
                visibleNotes.map((note) => {
                  const isSelected = note.id === selectedNoteId;
                  const nb = notebooksById.get(note.notebookId);
                  const colorMeta = nb ? getNotebookColorMeta(nb.color) : null;
                  const snippet = getSnippet(note.plainText, searchQuery);
                  const isPinned = Boolean(note.isPinned);
                  const displayTitle = note.title.trim() || 'Untitled Note';
                  const trashCountdown =
                    note.trashedAt !== null
                      ? formatTrashCountdown(
                          note.trashedAt,
                          trashPreferences.trashRetentionDays,
                        )
                      : null;
                  const noteTags = normalizeTags(note.tags);
                  const isBulkChecked =
                    note.trashedAt === null &&
                    validSelectedBulkIds.includes(note.id);

                  return (
                    <div
                      key={note.id}
                      data-testid={`note-card-${note.id}`}
                      draggable={note.trashedAt === null && !selectMode}
                      onDragStart={(e) => {
                        if (note.trashedAt !== null || selectMode) return;
                        e.dataTransfer.setData(NOTE_DRAG_MIME, note.id);
                        e.dataTransfer.effectAllowed = 'move';
                        draggingNoteRef.current = {
                          id: note.id,
                          notebookId: note.notebookId,
                        };
                      }}
                      onDragEnd={() => {
                        draggingNoteRef.current = null;
                        setDragOverNotebookId(null);
                      }}
                      className={`group relative flex items-stretch transition-colors ${
                        note.trashedAt === null && !selectMode
                          ? 'cursor-grab active:cursor-grabbing'
                          : ''
                      } ${
                        isBulkChecked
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
                          aria-checked={isBulkChecked}
                          aria-label={`Select "${displayTitle}"`}
                          data-testid={`select-note-${note.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleBulkSelectId(note.id);
                          }}
                          className={`flex items-start pt-4 pl-2.5 pr-0.5 transition-opacity shrink-0 ${
                            selectMode || isBulkChecked
                              ? 'opacity-100'
                              : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                          }`}
                        >
                          {isBulkChecked ? (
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
                            toggleBulkSelectId(note.id);
                            return;
                          }
                          setSelectedNoteId(note.id);
                          setMobilePane('editor');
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
                          {nb && (
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              <span className={colorMeta?.badgeClass}>
                                <NotebookIconGlyph
                                  icon={nb.icon}
                                  className="w-3 h-3"
                                />
                              </span>
                              <span className="truncate">{nb.name}</span>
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
                            onClick={() => void handleTogglePinNote(note)}
                            aria-label={
                              isPinned
                                ? `Unpin "${displayTitle}"`
                                : `Pin "${displayTitle}"`
                            }
                            aria-pressed={isPinned}
                            title={isPinned ? 'Unpin note' : 'Pin note to top'}
                            className={`p-1.5 rounded-md transition-all ${
                              isPinned
                                ? 'opacity-100 text-amber-600 dark:text-amber-400 hover:bg-amber-100/70 dark:hover:bg-amber-950/50'
                                : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60'
                            }`}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              requestDeleteNote(note.id);
                            }}
                            aria-label={`Move "${displayTitle}" to Trash`}
                            title="Move note to Trash"
                            className="p-1.5 rounded-md opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-rose-500 hover:text-rose-600 dark:text-rose-400 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-all"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        )}

        {/* Zone 3: Right Main Area (Distraction-Free Editor) */}
        <main
          aria-label="Note editor"
          className={`print-only-root relative flex-1 min-w-0 bg-white dark:bg-slate-950 flex flex-col min-h-0 ${
            mobilePane === 'list' && !isZenMode ? 'hidden md:flex' : 'flex'
          }`}
        >
          {selectedNote ? (
            <>
              {/* Editor Top Meta Bar (or Floating Exit Focus Button in Zen Mode) */}
              {!isZenMode ? (
                <div className="no-print flex flex-wrap items-center justify-between gap-2 px-4 sm:px-8 py-2.5 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2 min-w-0 shrink-0">
                    <button
                      type="button"
                      onClick={() => setMobilePane('list')}
                      aria-label="Back to note list"
                      className="md:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 ml-auto">
                    {selectedNote.trashedAt === null && (
                      <button
                        type="button"
                        onClick={() => void handleTogglePinNote(selectedNote)}
                        aria-label={
                          selectedNote.isPinned ? 'Unpin note' : 'Pin note'
                        }
                        aria-pressed={Boolean(selectedNote.isPinned)}
                        title={
                          selectedNote.isPinned
                            ? 'Unpin from top of list'
                            : 'Pin to top of list'
                        }
                        className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                          selectedNote.isPinned
                            ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">
                          {selectedNote.isPinned ? 'Pinned' : 'Pin'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setOutlineOpen((prev) => !prev)}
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
                      onClick={() => setIsZenMode(true)}
                      aria-label="Focus Mode"
                      title="Focus Mode (Ctrl+Shift+F / Cmd+Shift+F)"
                      className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Focus</span>
                    </button>

                    <button
                      type="button"
                      onClick={openImportModal}
                      aria-haspopup="dialog"
                      className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Import</span>
                    </button>

                    <button
                      type="button"
                      onClick={openExportModal}
                      aria-haspopup="dialog"
                      className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Export</span>
                    </button>

                    {selectedNote.trashedAt !== null && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleRestoreNote(selectedNote)}
                          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-medium whitespace-nowrap shrink-0"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Restore</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            requestPermanentDeleteNote(selectedNote)
                          }
                          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete Forever</span>
                        </button>
                      </>
                    )}

                    <div ref={moreMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setMoreMenuOpen((prev) => !prev)}
                        aria-haspopup="menu"
                        aria-expanded={moreMenuOpen}
                        aria-label="More note actions"
                        title="More note actions"
                        data-testid="note-more-menu-btn"
                        className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                          moreMenuOpen
                            ? 'border-cyan-300 dark:border-cyan-800 bg-cyan-50 dark:bg-cyan-950/50 text-cyan-800 dark:text-cyan-300'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        <MoreHorizontal
                          className="w-4 h-4"
                          aria-hidden="true"
                        />
                      </button>

                      {moreMenuOpen && (
                        <div
                          role="menu"
                          aria-label="Note actions"
                          data-testid="note-more-menu"
                          className="absolute right-0 mt-1.5 w-52 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-30"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMoreMenuOpen(false);
                              void handleCopyNote(selectedNote);
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <ClipboardCopy
                              className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400"
                              aria-hidden="true"
                            />
                            <span>Copy Note</span>
                          </button>

                          {selectedNote.trashedAt === null && (
                            <>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMoreMenuOpen(false);
                                  void handleDuplicateNote(selectedNote);
                                }}
                                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                              >
                                <Copy
                                  className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400"
                                  aria-hidden="true"
                                />
                                <span>Duplicate</span>
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                aria-expanded={moveSubmenuOpen}
                                onClick={() =>
                                  setMoveSubmenuOpen((prev) => !prev)
                                }
                                className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                              >
                                <span className="flex items-center gap-2.5 min-w-0">
                                  <FolderInput
                                    className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400"
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">
                                    Move to Notebook
                                  </span>
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  {moveSubmenuOpen ? '▾' : '▸'}
                                </span>
                              </button>

                              {moveSubmenuOpen && (
                                <div className="mx-1.5 my-1 rounded-md border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 py-1 max-h-44 overflow-y-auto">
                                  {notebooks.filter(
                                    (nb) => nb.id !== selectedNote.notebookId,
                                  ).length === 0 ? (
                                    <p className="px-2.5 py-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                      No other notebooks yet.
                                    </p>
                                  ) : (
                                    notebooks
                                      .filter(
                                        (nb) =>
                                          nb.id !== selectedNote.notebookId,
                                      )
                                      .map((nb) => {
                                        const colorMeta = getNotebookColorMeta(
                                          nb.color,
                                        );
                                        return (
                                          <button
                                            key={nb.id}
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              setMoreMenuOpen(false);
                                              setMoveSubmenuOpen(false);
                                              void handleMoveNoteNotebook(
                                                nb.id,
                                                true,
                                              );
                                            }}
                                            className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors"
                                          >
                                            <span
                                              className={`shrink-0 ${colorMeta.textClass}`}
                                            >
                                              <NotebookIconGlyph
                                                icon={nb.icon}
                                                className="w-3.5 h-3.5"
                                              />
                                            </span>
                                            <span className="truncate">
                                              {nb.name}
                                            </span>
                                          </button>
                                        );
                                      })
                                  )}
                                </div>
                              )}
                            </>
                          )}

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMoreMenuOpen(false);
                              void handleOpenHistory();
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <Clock
                              className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400"
                              aria-hidden="true"
                            />
                            <span>History</span>
                          </button>

                          {selectedNote.trashedAt === null && (
                            <>
                              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMoreMenuOpen(false);
                                  requestDeleteNote(selectedNote.id);
                                }}
                                aria-label={`Move "${selectedNote.title || 'Untitled Note'}" to Trash`}
                                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                              >
                                <Trash2
                                  className="w-3.5 h-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>Trash</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="no-print fixed top-3 right-4 z-30">
                  <button
                    type="button"
                    onClick={() => setIsZenMode(false)}
                    aria-label="Exit Focus"
                    title="Exit Focus Mode (Esc or Ctrl+Shift+F)"
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 shadow-sm text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>Exit Focus</span>
                  </button>
                </div>
              )}

              {importNotice && (
                <div
                  role="status"
                  data-testid="import-notice"
                  className={`no-print px-4 sm:px-8 py-2 border-b text-xs flex items-center justify-between gap-3 ${
                    importNotice.type === 'error'
                      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200'
                      : importNotice.type === 'warning'
                        ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-200'
                        : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-200'
                  }`}
                >
                  <span>{importNotice.message}</span>
                  <button
                    type="button"
                    aria-label="Dismiss import notice"
                    onClick={() => setImportNotice(null)}
                    className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {selectedNote.trashedAt !== null && (
                <div className="no-print px-6 py-2 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-3">
                  <span>
                    This note is in Trash (
                    {formatTrashCountdown(
                      selectedNote.trashedAt,
                      trashPreferences.trashRetentionDays,
                    )}
                    ) and read-only. Restore it to continue editing.
                  </span>
                </div>
              )}

              {/* Note Title */}
              <div className="px-6 sm:px-10 pt-5 pb-2">
                <div
                  className={
                    isZenMode ? 'max-w-4xl mx-auto' : 'max-w-3xl mx-auto'
                  }
                >
                  <input
                    type="text"
                    value={selectedNote.title}
                    disabled={selectedNote.trashedAt !== null}
                    onChange={(e) => handleTitleChange(e.target.value)}
                    placeholder="Untitled Note"
                    aria-label="Note title"
                    className="w-full text-2xl sm:text-3xl font-bold tracking-tight bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-300 dark:placeholder:text-slate-700 focus:outline-none"
                  />
                  {!isZenMode && (
                    <NoteTagsBar
                      tags={selectedNote.tags}
                      allTags={allTagNames}
                      readOnly={selectedNote.trashedAt !== null}
                      onAddTag={(rawTag) =>
                        void handleAddNoteTag(selectedNote, rawTag)
                      }
                      onRemoveTag={(tag) =>
                        void handleRemoveNoteTag(selectedNote, tag)
                      }
                      onFilterByTag={(tag) => {
                        setFilter({type: 'tag', tag});
                        setMobilePane('list');
                      }}
                    />
                  )}
                  <div className="hidden print:block mt-1 text-xs text-slate-500">
                    {selectedNotebook?.name ?? 'Notebook'} · Updated{' '}
                    {new Date(selectedNote.updatedAt).toLocaleString()}
                  </div>
                </div>
              </div>

              {/* Rich-Text Editor + optional collapsible Outline (exact same editor instance mounted across Focus Mode & Outline toggles) */}
              <div className="flex min-h-0 flex-1 overflow-hidden">
                <RichTextEditor
                  noteId={selectedNote.id}
                  initialHtml={selectedNote.contentHtml}
                  externalSyncVersion={externalSyncVersion}
                  readOnly={selectedNote.trashedAt !== null}
                  isZenMode={isZenMode}
                  recentSymbols={recentSymbols}
                  findOpen={findOpen}
                  findShowReplace={findShowReplace}
                  onOpenFind={(withReplace) => {
                    setFindOpen(true);
                    setFindShowReplace(
                      withReplace && selectedNote.trashedAt === null,
                    );
                  }}
                  onToggleFindShowReplace={() =>
                    setFindShowReplace((prev) => !prev)
                  }
                  onCloseFind={() => setFindOpen(false)}
                  onUseSymbol={handleUseSymbol}
                  onChangeHtml={handleContentChange}
                  getImage={getImageById}
                  onSaveImage={handleSaveImage}
                  pendingInsertRequest={pendingInsertRequest}
                  onInsertConsumed={handleInsertConsumed}
                  editorFontSizePx={editorFontSize}
                  onDebouncedTextStats={setEditorTextStats}
                  onOutlineChange={setOutlineHeadings}
                  scrollToHeadingRequest={scrollToHeadingRequest}
                  linkableNotes={linkableNotes}
                  notebooksById={notebooksById}
                  getNoteLinkInfo={getNoteLinkInfo}
                  onOpenNoteLink={handleOpenNoteLink}
                  onNotify={showActionToast}
                />
                {!isZenMode && outlineOpen && (
                  <NoteOutlinePanel
                    headings={outlineHeadings}
                    backlinks={backlinks}
                    notebooksById={notebooksById}
                    onSelectHeading={handleSelectOutlineHeading}
                    onSelectBacklink={handleOpenNoteLink}
                    onClose={() => setOutlineOpen(false)}
                  />
                )}
              </div>

              {/* Brief action toast (Duplicate / Move to Notebook) */}
              {actionToast && (
                <div
                  role="status"
                  aria-live="polite"
                  data-testid="action-toast"
                  className={`no-print pointer-events-none fixed bottom-16 right-4 z-40 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 px-3 py-1.5 text-xs font-medium shadow-md transition-all duration-200 ease-out ${
                    actionToastFading
                      ? 'opacity-0 translate-y-1'
                      : 'opacity-100 translate-y-0'
                  }`}
                >
                  {actionToast}
                </div>
              )}

              {/* Slim Live Editor Status Footer */}
              <footer className="no-print px-4 sm:px-6 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                  {(() => {
                    const activeStats = editorTextStats ?? wordStats;
                    return (
                      <span className="font-mono">
                        {activeStats.words}{' '}
                        {activeStats.words === 1 ? 'word' : 'words'}
                        <span aria-hidden="true" className="mx-1.5">
                          ·
                        </span>
                        {activeStats.chars}{' '}
                        {activeStats.chars === 1 ? 'char' : 'chars'}
                      </span>
                    );
                  })()}
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    |
                  </span>
                  <span data-testid="save-status">
                    {saveState === 'saving'
                      ? 'Saving…'
                      : `Saved locally • ${formatSavedAgo(lastSavedAt ?? selectedNote.updatedAt, nowTick)}`}
                  </span>
                  {security.enabled && (
                    <>
                      <span
                        aria-hidden="true"
                        className="text-slate-300 dark:text-slate-700"
                      >
                        |
                      </span>
                      <span
                        title="Local AES-GCM vault encryption is active"
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-900/60"
                      >
                        <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                        <span>Encrypted</span>
                      </span>
                    </>
                  )}
                </div>

                <div
                  role="group"
                  aria-label="Editor reading font size"
                  className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-0.5 shrink-0"
                >
                  {EDITOR_FONT_SIZE_PRESETS.map((preset) => {
                    const active = editorFontSize === preset.value;
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => handleChangeEditorFontSize(preset.value)}
                        aria-pressed={active}
                        title={preset.title}
                        className={`px-2 py-0.5 rounded text-[11px] font-medium leading-tight transition-colors ${
                          active
                            ? 'bg-cyan-700 text-white dark:bg-cyan-600'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </footer>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center mb-4">
                <FilePlus2 className="w-5 h-5 text-slate-500 dark:text-slate-400" />
              </div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {filter.type === 'trash'
                  ? 'Select a trashed note'
                  : 'Ready when you are'}
              </h2>
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-sm">
                {filter.type === 'trash'
                  ? 'Choose a note from Trash to inspect, restore, or permanently erase it.'
                  : 'Select an existing note or create a new local note with full chemistry & Unicode support.'}
              </p>
              {filter.type !== 'trash' && (
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleCreateNote()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700 text-white text-sm font-medium transition-colors"
                  >
                    <FilePlus2 className="w-4 h-4" />
                    <span>+ New Note</span>
                  </button>
                  <button
                    type="button"
                    onClick={openImportModal}
                    aria-haspopup="dialog"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Import</span>
                  </button>
                </div>
              )}
              {importNotice && (
                <div
                  role="status"
                  data-testid="import-notice"
                  className="mt-4 max-w-md rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2"
                >
                  <span>{importNotice.message}</span>
                  <button
                    type="button"
                    aria-label="Dismiss import notice"
                    onClick={() => setImportNotice(null)}
                    className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Modals & Confirmation Dialog */}
      <NotebookModal
        open={notebookModalOpen}
        editingNotebook={editingNotebook}
        onSave={(payload) => void handleSaveNotebookModal(payload)}
        onClose={() => {
          setNotebookModalOpen(false);
          setEditingNotebook(null);
        }}
      />

      <SecurityModal
        open={securityModalOpen}
        security={security}
        onEnableOrChangePassphrase={handleEnableOrChangePassphrase}
        onRemovePassphrase={handleRemovePassphrase}
        onUpdateAutoLock={handleUpdateAutoLock}
        onLockNow={() => void handleLockVault()}
        onOpenBackup={() => setBackupModalOpen(true)}
        onClose={() => setSecurityModalOpen(false)}
      />

      <BackupModal
        open={backupModalOpen}
        notebooks={notebooks}
        notes={notes}
        getAllImagesForBackup={getAllImagesForBackup}
        onRestoreBackup={handleRestoreBackup}
        onRequestReplaceConfirm={handleRequestReplaceConfirm}
        onClose={() => setBackupModalOpen(false)}
      />

      <HistoryModal
        open={historyOpen}
        noteTitle={selectedNote?.title ?? 'Untitled Note'}
        snapshots={historySnapshots}
        loading={historyLoading}
        readOnly={selectedNote?.trashedAt !== null}
        getImage={getImageById}
        onRestoreSnapshot={handleRestoreSnapshot}
        onClose={() => setHistoryOpen(false)}
      />

      <InstallModal
        open={installGuideOpen}
        isIOS={isIOS}
        onClose={() => setInstallGuideOpen(false)}
      />

      <UpdateModal
        open={
          updateStatus === 'update-available' ||
          updateStatus === 'downloading' ||
          updateStatus === 'download-error' ||
          updateStatus === 'ready-to-reload' ||
          updateStatus === 'applying'
        }
        phase={
          updateStatus === 'downloading'
            ? 'downloading'
            : updateStatus === 'download-error'
              ? 'error'
              : updateStatus === 'ready-to-reload'
                ? 'ready'
                : updateStatus === 'applying'
                  ? 'applying'
                  : 'available'
        }
        progress={downloadProgress}
        errorMessage={updateStatus === 'download-error' ? updateMessage : null}
        onAgree={() => void applyUpdate()}
        onCancel={cancelDownload}
        onIgnore={ignoreUpdate}
        onReloadNow={() => void confirmReloadNow(flushPendingSaves)}
      />

      {showUpdateNotice && (
        <div
          role="status"
          data-testid="app-update-notice"
          className={`no-print fixed bottom-16 right-4 z-50 max-w-sm flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium shadow-lg transition-all duration-200 ease-out ${
            updateNoticeFading
              ? 'opacity-0 translate-y-1 pointer-events-none'
              : 'opacity-100 translate-y-0'
          } ${
            updateStatus === 'up-to-date'
              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/90 text-emerald-800 dark:text-emerald-200'
              : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/90 text-amber-900 dark:text-amber-200'
          }`}
        >
          {updateStatus === 'up-to-date' ? (
            <Check className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <WifiOff className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          )}
          <span>{updateMessage}</span>
          <button
            type="button"
            onClick={handleDismissUpdateNotice}
            aria-label="Dismiss update message"
            className="ml-1 p-0.5 rounded opacity-70 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <TrashRetentionModal
        open={pendingTrashNoteId !== null || pendingBulkTrashIds !== null}
        noteTitle={
          pendingBulkTrashIds !== null
            ? `${pendingBulkTrashIds.length} selected ${pendingBulkTrashIds.length === 1 ? 'note' : 'notes'}`
            : (notes.find((n) => n.id === pendingTrashNoteId)?.title ??
              'Untitled Note')
        }
        initialDays={trashPreferences.trashRetentionDays}
        onConfirm={(days, skipFuture) =>
          void handleConfirmTrashRetention(days, skipFuture)
        }
        onCancel={() => {
          setPendingTrashNoteId(null);
          setPendingBulkTrashIds(null);
        }}
      />

      <DeleteNotebookModal
        open={pendingDeleteNotebook !== null}
        notebook={pendingDeleteNotebook}
        noteCount={
          pendingDeleteNotebook
            ? (notebookNoteCounts.get(pendingDeleteNotebook.id) ?? 0)
            : 0
        }
        initialDays={trashPreferences.trashRetentionDays}
        skipPrompt={trashPreferences.skipTrashRetentionPrompt}
        onConfirm={(days, skipFuture) =>
          void handleConfirmDeleteNotebook(days, skipFuture)
        }
        onCancel={() => setPendingDeleteNotebook(null)}
      />

      {importExportOpen && (
        <Suspense fallback={null}>
          <ImportExportModal
            open={importExportOpen}
            initialTab={importExportTab}
            initialExportScope={importExportScope}
            notebooks={notebooks}
            activeNotebook={activeImportNotebook}
            currentNote={selectedNote}
            exportNotebook={exportTargetNotebook}
            exportNotebookNotes={selectedNotebookNotes}
            saveImage={handleSaveImage}
            getImage={getImageById}
            onImportComplete={handleImportComplete}
            onSelectExportRequest={(request, scope) => {
              setImportExportScope(scope);
              setImportExportOpen(false);
              setExportRequest(request);
            }}
            onClose={() => setImportExportOpen(false)}
          />
        </Suspense>
      )}

      {exportRequest && (
        <Suspense fallback={null}>
          <ExportModal
            request={exportRequest}
            getImage={getImageById}
            onBackToFormats={
              exportRequest.scopeLabel
                ? undefined
                : () => {
                    setExportRequest(null);
                    setImportExportTab('export');
                    setImportExportOpen(true);
                  }
            }
            onClose={() => setExportRequest(null)}
          />
        </Suspense>
      )}

      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.title}
        description={confirmState.description}
        confirmLabel={confirmState.confirmLabel}
        danger={confirmState.danger}
        onConfirm={() => void confirmState.onConfirm()}
        onCancel={() => setConfirmState((s) => ({...s, open: false}))}
      />
    </div>
  );
}
