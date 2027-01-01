import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {Minimize2} from 'lucide-react';
import {AppHeader} from './components/AppHeader';
import {BackupModal} from './components/BackupModal';
import {ConfirmDialog} from './components/ConfirmDialog';
import {DeleteNotebookModal} from './components/DeleteNotebookModal';
import {EditorStatusBar} from './components/EditorStatusBar';
import {EditorToolbar} from './components/EditorToolbar';
import {EmptyEditor} from './components/EmptyEditor';
import type {ExportRequest} from './components/ExportModal';
import {HistoryModal} from './components/HistoryModal';
import type {
  ExportScope,
  ImportDestination,
  ImportExportTab,
} from './components/ImportExportModal';
import {InstallModal} from './components/InstallModal';
import {NotebookModal} from './components/NotebookModal';
import {NoteList} from './components/NoteList';
import type {DraggedNote} from './components/NoteListItem';
import {NoteOutlinePanel} from './components/NoteOutlinePanel';
import {NoteTagsBar} from './components/NoteTagsBar';
import {RichTextEditor} from './components/RichTextEditor';
import {SecurityModal} from './components/SecurityModal';
import {Sidebar} from './components/Sidebar';
import {TrashRetentionModal} from './components/TrashRetentionModal';
import {UpdateModal} from './components/UpdateModal';
import {UpdateNotice} from './components/UpdateNotice';
import {VaultUnlockScreen} from './components/VaultUnlockScreen';
import {
  deleteNotebookRecord,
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
  saveTrashPreferences,
  unlockVaultWithPassphrase,
} from './db/storage';
import {useActionToast} from './hooks/useActionToast';
import {useAutoLock} from './hooks/useAutoLock';
import {useBulkActions} from './hooks/useBulkActions';
import {useEditorShortcuts} from './hooks/useEditorShortcuts';
import {useLibraryViews} from './hooks/useLibraryViews';
import {useNoteAutosave} from './hooks/useNoteAutosave';
import {useNoteLinks} from './hooks/useNoteLinks';
import {
  announceVaultChange,
  useOtherWindowSync,
} from './hooks/useOtherWindowSync';
import {usePWAInstall} from './hooks/usePWAInstall';
import {useTheme} from './hooks/useTheme';
import {useTrashCleanup} from './hooks/useTrashCleanup';
import {useUpdateNotice} from './hooks/useUpdateNotice';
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
  TrashPreferences,
  TrashRetentionDays,
} from './types/notebook';
import {
  buildDuplicateTitle,
  loadEditorFontSize,
  rewriteImageIdsInHtml,
  saveEditorFontSize,
  type EditorFontSize,
  type OutlineHeading,
} from './utils/convenienceUtils';
import {createId} from './utils/createId';
import {base64ToBytes, deriveAesKey, verifyKey} from './utils/crypto';
import {
  countWordsAndChars,
  htmlToPlainText,
  type HtmlExportSection,
} from './utils/exportUtils';
import type {ImportedNoteDraft} from './utils/fileImporters';
import {
  editorImageUrlRegistry,
  extractImageIdsFromHtml,
} from './utils/imageUtils';
import {copyNoteToClipboard} from './utils/noteClipboard';
import {
  addTagToList,
  loadSortPreference,
  normalizeTags,
  removeTagFromList,
  saveSortPreference,
} from './utils/organizationUtils';
import {
  DEFAULT_TRASH_PREFERENCES,
  formatTrashCountdown,
} from './utils/trashUtils';

const ExportModal = lazy(() =>
  import('./components/ExportModal').then((m) => ({default: m.ExportModal})),
);
const ImportExportModal = lazy(() =>
  import('./components/ImportExportModal').then((m) => ({
    default: m.ImportExportModal,
  })),
);

interface ConfirmState {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  danger: boolean;
  onConfirm: () => Promise<void> | void;
}

function buildNotebook(
  name: string,
  color: NotebookColor = 'slate',
  icon: NotebookIcon = 'folder',
): Notebook {
  const now = Date.now();
  return {
    id: createId('nb'),
    name,
    color,
    icon,
    createdAt: now,
    updatedAt: now,
  };
}

/** The note to open first: pinned notes win, then the most recently edited. */
function pickInitialNote(notes: Note[]): Note | undefined {
  return notes
    .filter((n) => n.trashedAt === null)
    .sort((a, b) => {
      const pinDiff = (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
      return pinDiff !== 0 ? pinDiff : b.updatedAt - a.updatedAt;
    })[0];
}

export default function App() {
  const {theme, toggleTheme} = useTheme();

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

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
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

  const [sidebarOpen, setSidebarOpen] = useState(() => {
    if (typeof window === 'undefined') return true;
    if (window.innerWidth < 768) return false;
    try {
      const collapsed = localStorage.getItem('localNoteSidebarCollapsed');
      // On an upright tablet an open sidebar leaves almost no room to write
      if (collapsed === null) return window.innerWidth >= 1024;
      return collapsed !== 'true';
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
  const [dragOverNotebookId, setDragOverNotebookId] = useState<string | null>(
    null,
  );
  const draggingNoteRef = useRef<DraggedNote | null>(null);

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

  const {
    message: actionToast,
    fading: actionToastFading,
    showToast,
    clearToast,
  } = useActionToast();
  const updateNotice = useUpdateNotice(
    updateStatus,
    updateMessage,
    dismissUpdateNotice,
  );

  const handleSnapshotsChange = useCallback(
    (noteId: string, snapshots: NoteSnapshot[]) => {
      if (historyOpen && selectedNoteId === noteId) {
        setHistorySnapshots(snapshots);
      }
    },
    [historyOpen, selectedNoteId],
  );
  const {
    saveState,
    setSaveState,
    lastSavedAt,
    setLastSavedAt,
    snapshotCacheRef,
    recordSnapshot,
    flushPendingSaves,
    scheduleNoteSave,
    peekDraft,
    cancelPendingSave,
    takePendingDraft,
    markSavedIfIdle,
  } = useNoteAutosave(vaultKeyRef, handleSnapshotsChange);
  const {permanentlyDeleteNotes, runTrashMaintenance} = useTrashCleanup(
    vaultKeyRef,
    snapshotCacheRef,
    cancelPendingSave,
  );

  useOtherWindowSync({
    active: !loading && !isLocked,
    vaultSalt: security.salt,
    notes,
    notebooks,
    vaultKeyRef,
    flushPendingSaves,
    cancelPendingSave,
    onLibraryChanged: (nextNotebooks, nextNotes) => {
      setNotebooks(nextNotebooks);
      setNotes(nextNotes);
      snapshotCacheRef.current.clear();
      // Reloading the editor moves the cursor, so only do it for the open note
      const before = notes.find((n) => n.id === selectedNoteId)?.contentHtml;
      const after = nextNotes.find((n) => n.id === selectedNoteId)?.contentHtml;
      if (before !== after) setExternalSyncVersion((v) => v + 1);
    },
  });

  // Re-render every 30s so relative times ("2m ago") stay current
  useEffect(() => {
    const id = setInterval(() => {
      setNowTick(Date.now());
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  const handleChangeEditorFontSize = useCallback((next: EditorFontSize) => {
    setEditorFontSize(next);
    saveEditorFontSize(next);
  }, []);

  const handleSelectOutlineHeading = useCallback((pos: number) => {
    scrollSeqRef.current += 1;
    setScrollToHeadingRequest({id: scrollSeqRef.current, pos});
  }, []);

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
          const first = pickInitialNote(cleanedNotes);
          setSelectedNoteId(first?.id ?? null);
          setLastSavedAt(first?.updatedAt ?? Date.now());
          setStorageRefreshToken((t) => t + 1);
        }
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [runTrashMaintenance]);

  // Pending edits must be saved before the key is dropped. Everything decrypted
  // is then cleared from memory.
  const handleLockVault = useCallback(async () => {
    if (!security.enabled) return;
    if (!(await flushPendingSaves())) {
      showToast('Not locked: your latest edits could not be saved yet.');
      return;
    }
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
    setPendingBulkTrashIds(null);
    setPendingDeleteNotebook(null);
    setConfirmState((s) => ({...s, open: false}));
    setFindOpen(false);
    setIsZenMode(false);
    setImportExportOpen(false);
    setExportRequest(null);
    setPendingInsertRequest(null);
    setOutlineOpen(false);
    setOutlineHeadings([]);
    clearToast();
  }, [security.enabled, flushPendingSaves, showToast, clearToast]);

  useAutoLock(
    !isLocked && security.enabled,
    security.autoLockMinutes,
    handleLockVault,
  );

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
    const first = pickInitialNote(cleanedNotes);
    setSelectedNoteId(first?.id ?? null);
    setLastSavedAt(first?.updatedAt ?? Date.now());
    setStorageRefreshToken((t) => t + 1);
  };

  const handleFindShortcut = useCallback((withReplace: boolean) => {
    setFindOpen(true);
    setFindShowReplace(withReplace);
  }, []);

  useEditorShortcuts({
    enabled: !isLocked,
    hasNote: Boolean(selectedNoteId),
    isZenMode,
    dialogOpen: Boolean(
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
      exportRequest ||
      confirmState.open,
    ),
    setIsZenMode,
    onFind: handleFindShortcut,
  });

  const {
    notebooksById,
    activeNotesCount,
    trashNotesCount,
    notebookNoteCounts,
    tagsWithCounts,
    allTagNames,
    visibleNotes,
  } = useLibraryViews({notes, notebooks, filter, searchQuery, sortOrder});

  const bulk = useBulkActions({
    notes,
    setNotes,
    visibleNotes,
    inTrash: filter.type === 'trash',
    vaultKeyRef,
    takePendingDraft,
    markSavedIfIdle,
  });

  // Leave a tag view once no note uses the tag
  useEffect(() => {
    if (
      filter.type === 'tag' &&
      !tagsWithCounts.some((entry) => entry.tag === filter.tag)
    ) {
      setFilter({type: 'all'});
    }
  }, [filter, tagsWithCounts]);

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) ?? null,
    [notes, selectedNoteId],
  );

  // The open note must be one of the visible notes, except when typing in it
  // made it stop matching the search: the next keystrokes belong to that note
  const lastViewRef = useRef({filter, searchQuery});
  useEffect(() => {
    const viewChanged =
      lastViewRef.current.filter !== filter ||
      lastViewRef.current.searchQuery !== searchQuery;
    lastViewRef.current = {filter, searchQuery};
    if (visibleNotes.some((n) => n.id === selectedNoteId)) return;
    if (
      !viewChanged &&
      searchQuery.trim() &&
      filter.type !== 'trash' &&
      selectedNote?.trashedAt === null
    ) {
      return;
    }
    setSelectedNoteId(visibleNotes[0]?.id ?? null);
  }, [visibleNotes, selectedNoteId, selectedNote, filter, searchQuery]);

  useEffect(() => {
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

  const handleTogglePinNote = async (note: Note) => {
    if (note.trashedAt !== null) return;
    const updated: Note = {
      ...takePendingDraft(note),
      isPinned: !note.isPinned,
    };
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    await saveNote(updated, vaultKeyRef.current);
    markSavedIfIdle();
  };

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
    // Keep the current version in the history so a restore can be undone
    await recordSnapshot(selectedNote, true);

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

  const handleCreateNote = async () => {
    let targetNotebookId =
      filter.type === 'notebook' ? filter.notebookId : (notebooks[0]?.id ?? '');

    if (!targetNotebookId || !notebooksById.has(targetNotebookId)) {
      const fallbackNb = buildNotebook('General');
      await saveNotebook(fallbackNb, vaultKeyRef.current);
      setNotebooks([...notebooks, fallbackNb]);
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

    let targetNotebookId =
      destination.notebookId ?? activeImportNotebook?.id ?? '';
    let targetNotebookName =
      notebooksById.get(targetNotebookId)?.name ??
      activeImportNotebook?.name ??
      'General';

    if (destination.newNotebookName) {
      const createdNb = buildNotebook(destination.newNotebookName, 'cyan');
      await saveNotebook(createdNb, vaultKeyRef.current);
      setNotebooks((prev) => [...prev, createdNb]);
      targetNotebookId = createdNb.id;
      targetNotebookName = createdNb.name;
    } else if (!targetNotebookId || !notebooksById.has(targetNotebookId)) {
      const fallbackNb = buildNotebook('General');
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

  const handleTitleChange = (nextTitle: string) => {
    if (!selectedNote || selectedNote.trashedAt !== null) return;
    const updated: Note = {
      ...selectedNote,
      title: nextTitle,
      updatedAt: Date.now(),
    };
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    scheduleNoteSave(updated, selectedNote);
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
        scheduleNoteSave(updated, current);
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
    if (
      !target ||
      target.trashedAt !== null ||
      target.notebookId === nextNotebookId
    ) {
      return;
    }
    const latestDraft = takePendingDraft(target);
    const now = Date.now();
    const updated: Note = {
      ...latestDraft,
      notebookId: nextNotebookId,
      updatedAt: now,
    };
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    await saveNote(updated, vaultKeyRef.current);
    markSavedIfIdle();
    setLastSavedAt(now);
    if (notify) {
      const targetName = notebooksById.get(nextNotebookId)?.name ?? 'notebook';
      showToast(`Moved to ${targetName}`);
    }
  };

  const {backlinks, linkableNotes, getNoteLinkInfo} = useNoteLinks(
    notes,
    selectedNoteId,
  );

  const handleOpenNoteLink = useCallback(
    (targetId: string) => {
      const target = notes.find((n) => n.id === targetId);
      if (!target || target.trashedAt !== null) {
        showToast('Linked note is in Trash or no longer exists.');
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
    [notes, filter, searchQuery, showToast],
  );

  const handleDuplicateNote = async (source: Note) => {
    if (source.trashedAt !== null) return;
    const pendingDraft = peekDraft(source);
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
    showToast('Note duplicated');
  };

  const handleCopyNote = async (source: Note) => {
    const draft = peekDraft(source);
    const copied = await copyNoteToClipboard(
      draft,
      notebooksById.get(draft.notebookId)?.name,
    );
    showToast(copied ? 'Copied to clipboard' : 'Could not copy to clipboard');
  };

  const handleMoveToTrash = async (note: Note) => {
    const pendingDraft = takePendingDraft(note);

    const now = Date.now();
    const updated: Note = {
      ...pendingDraft,
      trashedAt: now,
      updatedAt: now,
    };
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    await saveNote(updated, vaultKeyRef.current);
    markSavedIfIdle();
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
      ...takePendingDraft(note),
      tags: nextTags,
      updatedAt: Date.now(),
    };
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    await saveNote(updated, vaultKeyRef.current);
    markSavedIfIdle();
  };

  const handleRemoveNoteTag = async (note: Note, tag: string) => {
    if (note.trashedAt !== null) return;
    const nextTags = removeTagFromList(note.tags, tag);
    const updated: Note = {
      ...takePendingDraft(note),
      tags: nextTags,
      updatedAt: Date.now(),
    };
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    await saveNote(updated, vaultKeyRef.current);
    markSavedIfIdle();
  };

  const handleBulkExportZip = () => {
    if (bulk.selectedNotes.length === 0) return;
    const count = bulk.selectedNotes.length;
    const sections: HtmlExportSection[] = bulk.selectedNotes.map((note) => {
      const draft = peekDraft(note);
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
    if (bulk.selectedIds.length === 0) return;
    if (!trashPreferences.skipTrashRetentionPrompt) {
      setPendingBulkTrashIds(bulk.selectedIds);
      return;
    }
    void bulk.trashNotes(bulk.selectedIds, notes);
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
      await bulk.trashNotes(bulkTargetIds, cleanedNotes);
      return;
    }

    const target = cleanedNotes.find((n) => n.id === targetId);
    if (target && target.trashedAt === null) {
      const pendingDraft = takePendingDraft(target);

      const now = Date.now();
      const updated: Note = {
        ...pendingDraft,
        trashedAt: now,
        updatedAt: now,
      };
      setNotes(cleanedNotes.map((n) => (n.id === updated.id ? updated : n)));
      await saveNote(updated, vaultKeyRef.current);
      markSavedIfIdle();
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
        const restoredNb = buildNotebook('General');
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

  const handleSaveNotebookModal = async (payload: {
    name: string;
    color: NotebookColor;
    icon: NotebookIcon;
  }) => {
    if (editingNotebook) {
      const updated: Notebook = {
        ...editingNotebook,
        name: payload.name,
        color: payload.color,
        icon: payload.icon,
        updatedAt: Date.now(),
      };
      setNotebooks((prev) =>
        prev.map((nb) => (nb.id === updated.id ? updated : nb)),
      );
      await saveNotebook(updated, vaultKeyRef.current);
    } else {
      const created = buildNotebook(payload.name, payload.color, payload.icon);
      setNotebooks((prev) => [...prev, created]);
      setFilter({type: 'notebook', notebookId: created.id});
      await saveNotebook(created, vaultKeyRef.current);
    }
    setNotebookModalOpen(false);
    setEditingNotebook(null);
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
        const pendingDraft = takePendingDraft(n);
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
    markSavedIfIdle();
  };

  const handleUseSymbol = (char: string) => {
    setRecentSymbols((prev) => {
      const next = [char, ...prev.filter((c) => c !== char)].slice(0, 12);
      void saveRecentSymbols(next);
      return next;
    });
  };

  const verifyCurrentPassphraseIfEnabled = async (
    currentPassphrase: string,
  ) => {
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
    announceVaultChange();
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
    announceVaultChange();
  };

  const handleUpdateAutoLock = async (minutes: AutoLockMinutes) => {
    const next = {...security, autoLockMinutes: minutes};
    setSecurity(next);
    await saveSecurityMeta(next);
  };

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
    // Without this the editor keeps the old text and saves it over the backup
    setExternalSyncVersion((v) => v + 1);
    snapshotCacheRef.current.clear();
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

  const selectFilter = (next: SidebarFilter) => {
    setFilter(next);
    setMobilePane('list');
    if (window.innerWidth < 768) setSidebarOpen(false);
  };

  const openNote = (noteId: string) => {
    setSelectedNoteId(noteId);
    setMobilePane('editor');
  };

  const handleDropNote = (noteId: string, notebookId: string) => {
    const dropped = notes.find((n) => n.id === noteId && n.trashedAt === null);
    if (!dropped || dropped.notebookId === notebookId) return;
    void handleMoveNoteNotebook(notebookId, true, dropped);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 text-sm">
        Opening notes…
      </div>
    );
  }

  if (loadFailed) {
    return (
      <div
        role="alert"
        className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 text-sm"
      >
        <p className="max-w-sm">
          Your notes could not be opened. Nothing was deleted. Close other Local
          Note windows, then try again.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700 text-white font-medium"
        >
          Try Again
        </button>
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
    <div className="h-dvh flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {!isZenMode && (
        <AppHeader
          sidebarOpen={sidebarOpen}
          onToggleSidebar={toggleSidebar}
          isOnline={isOnline}
          offlineReady={offlineReady}
          vaultEnabled={security.enabled}
          onLock={() => void handleLockVault()}
          onOpenBackup={() => setBackupModalOpen(true)}
          onOpenSecurity={() => setSecurityModalOpen(true)}
          runsAsApp={isInstalled || isAppMode}
          updateStatus={updateStatus}
          hasWaitingUpdate={hasWaitingUpdate}
          onCheckForUpdate={() => void checkForUpdate()}
          onInstall={() => void handleInstallClick()}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      )}

      <div className="flex-1 flex min-h-0 relative">
        {!isZenMode && sidebarOpen && (
          <div
            className="no-print md:hidden fixed inset-0 top-14 z-20 bg-slate-950/40"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        {!isZenMode && sidebarOpen && (
          <Sidebar
            notebooks={notebooks}
            noteCounts={notebookNoteCounts}
            tagsWithCounts={tagsWithCounts}
            activeNotesCount={activeNotesCount}
            trashNotesCount={trashNotesCount}
            filter={filter}
            onSelectFilter={selectFilter}
            onOpenTrash={() => void handleOpenTrashView()}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onCreateNotebook={() => {
              setEditingNotebook(null);
              setNotebookModalOpen(true);
            }}
            onEditNotebook={(nb) => {
              setEditingNotebook(nb);
              setNotebookModalOpen(true);
            }}
            onDeleteNotebook={setPendingDeleteNotebook}
            draggingNoteRef={draggingNoteRef}
            dragOverNotebookId={dragOverNotebookId}
            setDragOverNotebookId={setDragOverNotebookId}
            onDropNote={handleDropNote}
            storageRefreshToken={storageRefreshToken}
          />
        )}

        {!isZenMode && (
          <NoteList
            title={activeViewLabel}
            hiddenOnMobile={mobilePane === 'editor'}
            visibleNotes={visibleNotes}
            selectedNoteId={selectedNoteId}
            notebooks={notebooks}
            notebooksById={notebooksById}
            allTagNames={allTagNames}
            filter={filter}
            searchQuery={searchQuery}
            sortOrder={sortOrder}
            onSortOrderChange={handleChangeSortOrder}
            trashNotesCount={trashNotesCount}
            retentionDays={trashPreferences.trashRetentionDays}
            onRetentionDaysChange={(days) =>
              void handleUpdateTrashRetentionDays(days)
            }
            onEmptyTrash={requestEmptyTrash}
            onCreateNote={() => void handleCreateNote()}
            onOpenNote={openNote}
            onTogglePin={(note) => void handleTogglePinNote(note)}
            onTrashNote={requestDeleteNote}
            onDragStart={(dragged) => {
              draggingNoteRef.current = dragged;
            }}
            onDragEnd={() => {
              draggingNoteRef.current = null;
              setDragOverNotebookId(null);
            }}
            bulk={bulk}
            onBulkExport={handleBulkExportZip}
            onBulkTrash={handleBulkTrash}
          />
        )}

        <main
          aria-label="Note editor"
          className={`print-only-root relative flex-1 min-w-0 bg-white dark:bg-slate-950 flex flex-col min-h-0 ${
            mobilePane === 'list' && !isZenMode ? 'hidden md:flex' : 'flex'
          }`}
        >
          {selectedNote ? (
            <>
              {!isZenMode ? (
                <EditorToolbar
                  note={selectedNote}
                  notebooks={notebooks}
                  outlineOpen={outlineOpen}
                  onBack={() => setMobilePane('list')}
                  onTogglePin={() => void handleTogglePinNote(selectedNote)}
                  onToggleOutline={() => setOutlineOpen((prev) => !prev)}
                  onEnterFocus={() => setIsZenMode(true)}
                  onImport={openImportModal}
                  onExport={openExportModal}
                  onRestore={() => void handleRestoreNote(selectedNote)}
                  onDeleteForever={() =>
                    requestPermanentDeleteNote(selectedNote)
                  }
                  onCopy={() => void handleCopyNote(selectedNote)}
                  onDuplicate={() => void handleDuplicateNote(selectedNote)}
                  onMove={(notebookId) =>
                    void handleMoveNoteNotebook(notebookId, true)
                  }
                  onOpenHistory={() => void handleOpenHistory()}
                  onTrash={() => requestDeleteNote(selectedNote.id)}
                />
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

              {/* Stays mounted when focus mode or the outline toggles, or undo history is lost */}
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
                  onNotify={showToast}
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

              <EditorStatusBar
                stats={editorTextStats ?? wordStats}
                saveState={saveState}
                savedAt={lastSavedAt ?? selectedNote.updatedAt}
                now={nowTick}
                vaultEnabled={security.enabled}
                fontSize={editorFontSize}
                onFontSizeChange={handleChangeEditorFontSize}
              />
            </>
          ) : (
            <EmptyEditor
              inTrash={filter.type === 'trash'}
              onCreateNote={() => void handleCreateNote()}
              onImport={openImportModal}
            />
          )}
        </main>
      </div>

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
        onReloadNow={() =>
          void confirmReloadNow(async () => {
            await flushPendingSaves();
          })
        }
      />
      {updateNotice.visible && (
        <UpdateNotice
          upToDate={updateStatus === 'up-to-date'}
          message={updateMessage}
          fading={updateNotice.fading}
          onDismiss={dismissUpdateNotice}
        />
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
