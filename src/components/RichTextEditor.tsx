import {useCallback, useEffect, useRef, useState} from 'react';
import {
  EditorContent,
  ReactNodeViewRenderer,
  useEditor,
} from '@tiptap/react';
import {BubbleMenu} from '@tiptap/react/menus';
import {
  EditorState,
  NodeSelection,
  Selection,
  TextSelection,
} from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Image, {type ImageOptions} from '@tiptap/extension-image';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import {Table, TableCell, TableHeader, TableRow} from '@tiptap/extension-table';
import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
import {
  BarChart3,
  Bold,
  Calendar as CalendarIcon,
  CheckSquare,
  ChevronDown,
  ChevronRightSquare,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Plus,
  Quote,
  Redo2,
  RemoveFormatting,
  Ruler,
  Search,
  Sigma,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Table as TableIcon,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  X,
} from 'lucide-react';
import type {Notebook, StoredImage} from '../types/notebook';
import type {CalendarInsertMode} from '../utils/calendarUtils';
import {
  renderChartSpecToPngPayload,
  serializeChartSpec,
  type ChartSpec,
} from '../utils/chartUtils';
import {
  FindReplaceExtension,
  clearFindHighlights,
  getFindReplaceState,
  replaceAllMatches,
  replaceCurrentMatch,
  updateFindSearch,
} from '../utils/findReplaceExtension';
import {
  buildLocalImageSrc,
  compressImageFile,
  editorImageUrlRegistry,
  extractImageIdsFromHtml,
  isSupportedImageType,
  parseLocalImageId,
} from '../utils/imageUtils';
import {
  MathEquation,
  type MathEquationEditPayload,
} from '../utils/mathEquationExtension';
import type {MathEquationDisplay} from '../utils/mathEquationUtils';
import {
  countPlainTextStats,
  type EditorFontSize,
  type OutlineHeading,
} from '../utils/convenienceUtils';
import {
  DetailsBlock,
  DetailsContent,
  DetailsSummary,
} from '../utils/collapsibleSectionExtension';
import {
  NoteLink,
  type NoteLinkTargetInfo,
} from '../utils/noteLinkExtension';
import {HIGHLIGHT_SWATCHES} from '../utils/unitConverterUtils';
import {CalendarPopover} from './CalendarPopover';
import {ChartBuilderModal} from './ChartBuilderModal';
import {EquationBuilderModal} from './EquationBuilderModal';
import {FindReplaceBar} from './FindReplaceBar';
import {LocalImageNodeView} from './LocalImageNodeView';
import {
  NoteLinkPicker,
  type LinkableNoteOption,
} from './NoteLinkPicker';
import {UnitConverterModal} from './UnitConverterModal';

const ChemSubscript = Subscript.extend({
  excludes: 'superscript',
  addKeyboardShortcuts() {
    return {
      'Mod-,': () => this.editor.commands.toggleSubscript(),
    };
  },
});

const ChemSuperscript = Superscript.extend({
  excludes: 'subscript',
  addKeyboardShortcuts() {
    return {
      'Mod-.': () => this.editor.commands.toggleSuperscript(),
    };
  },
});

const BUBBLE_MENU_OPTIONS = {
  placement: 'top' as const,
  offset: 8,
  flip: true,
  shift: {padding: 8},
};

interface LocalImageOptions extends ImageOptions {
  getImage?: (imageId: string) => Promise<StoredImage | null>;
  onEditChart?: (pos: number, spec: ChartSpec) => void;
}

const LocalImage = Image.extend<LocalImageOptions>({
  addOptions() {
    return {
      inline: false,
      allowBase64: false,
      HTMLAttributes: {},
      resize: false,
      ...this.parent?.(),
      getImage: undefined,
      onEditChart: undefined,
    };
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      imageId: {
        default: null,
        parseHTML: (element) =>
          element.getAttribute('data-image-id') ||
          parseLocalImageId(element.getAttribute('src')),
        renderHTML: (attributes) => {
          const id =
            (attributes.imageId as string | null) ||
            parseLocalImageId(attributes.src as string | null);
          if (!id) return {};
          return {
            'data-image-id': id,
            src: buildLocalImageSrc(id),
          };
        },
      },
      chartSpec: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-chart-spec') || null,
        renderHTML: (attributes) => {
          const spec = attributes.chartSpec as string | null;
          if (!spec) return {};
          return {
            'data-chart-spec': spec,
          };
        },
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(LocalImageNodeView);
  },
});

interface RichTextEditorProps {
  noteId: string;
  initialHtml: string;
  externalSyncVersion: number;
  readOnly?: boolean;
  isZenMode?: boolean;
  recentSymbols: string[];
  findOpen: boolean;
  findShowReplace: boolean;
  onOpenFind: (showReplace: boolean) => void;
  onToggleFindShowReplace: () => void;
  onCloseFind: () => void;
  onUseSymbol: (char: string) => void;
  onChangeHtml: (html: string) => void;
  getImage: (imageId: string) => Promise<StoredImage | null>;
  onSaveImage: (payload: {
    mimeType: string;
    dataBase64: string;
    width: number;
    height: number;
  }) => Promise<StoredImage>;
  pendingInsertRequest?: {id: number; noteId: string; html: string} | null;
  onInsertConsumed?: (id: number) => void;
  editorFontSizePx?: EditorFontSize;
  onDebouncedTextStats?: (stats: {words: number; chars: number}) => void;
  onOutlineChange?: (headings: OutlineHeading[]) => void;
  scrollToHeadingRequest?: {id: number; pos: number} | null;
  linkableNotes?: LinkableNoteOption[];
  notebooksById?: Map<string, Notebook>;
  getNoteLinkInfo?: (noteId: string) => NoteLinkTargetInfo | null;
  onOpenNoteLink?: (noteId: string) => void;
  onNotify?: (message: string) => void;
}

export function RichTextEditor({
  noteId,
  initialHtml,
  externalSyncVersion,
  readOnly = false,
  isZenMode = false,
  recentSymbols,
  findOpen,
  findShowReplace,
  onOpenFind,
  onToggleFindShowReplace,
  onCloseFind,
  onUseSymbol,
  onChangeHtml,
  getImage,
  onSaveImage,
  pendingInsertRequest = null,
  onInsertConsumed,
  editorFontSizePx = 16,
  onDebouncedTextStats,
  onOutlineChange,
  scrollToHeadingRequest = null,
  linkableNotes = [],
  notebooksById,
  getNoteLinkInfo,
  onOpenNoteLink,
  onNotify,
}: RichTextEditorProps) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [tableMenuOpen, setTableMenuOpen] = useState(false);
  const [rowsColsMenuOpen, setRowsColsMenuOpen] = useState(false);
  const [highlightMenuOpen, setHighlightMenuOpen] = useState(false);
  const [bubbleHighlightOpen, setBubbleHighlightOpen] = useState(false);
  const [noteLinkPickerOpen, setNoteLinkPickerOpen] = useState(false);
  const [unitConverterOpen, setUnitConverterOpen] = useState(false);
  const [chartModalOpen, setChartModalOpen] = useState(false);
  const [editingChart, setEditingChart] = useState<{
    pos: number;
    spec: ChartSpec;
  } | null>(null);
  const [equationModalOpen, setEquationModalOpen] = useState(false);
  const [editingEquation, setEditingEquation] =
    useState<MathEquationEditPayload | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [, forceToolbarUpdate] = useState(0);
  const lastNoteIdRef = useRef<string>(noteId);
  const lastSyncVersionRef = useRef<number>(externalSyncVersion);
  const onChangeRef = useRef(onChangeHtml);
  onChangeRef.current = onChangeHtml;
  const getImageRef = useRef(getImage);
  getImageRef.current = getImage;
  const onSaveImageRef = useRef(onSaveImage);
  onSaveImageRef.current = onSaveImage;
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const onDebouncedStatsRef = useRef(onDebouncedTextStats);
  onDebouncedStatsRef.current = onDebouncedTextStats;
  const onOutlineChangeRef = useRef(onOutlineChange);
  onOutlineChangeRef.current = onOutlineChange;
  const statsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const outlineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emitEditorMetaNowRef = useRef<(() => void) | null>(null);
  const scheduleEditorMetaEmitRef = useRef<(() => void) | null>(null);
  const openEditChartRef = useRef<(pos: number, spec: ChartSpec) => void>(
    () => {},
  );
  openEditChartRef.current = (pos: number, spec: ChartSpec) => {
    if (readOnlyRef.current) return;
    setCalendarOpen(false);
    setTableMenuOpen(false);
    setRowsColsMenuOpen(false);
    setEditingChart({pos, spec});
    setChartModalOpen(true);
  };
  const openEditEquationRef = useRef<
    (payload: MathEquationEditPayload) => void
  >(() => {});
  openEditEquationRef.current = (payload: MathEquationEditPayload) => {
    if (readOnlyRef.current) return;
    setCalendarOpen(false);
    setTableMenuOpen(false);
    setRowsColsMenuOpen(false);
    setEditingEquation(payload);
    setEquationModalOpen(true);
  };
  const onOpenNoteLinkRef = useRef(onOpenNoteLink);
  onOpenNoteLinkRef.current = onOpenNoteLink;
  const getNoteLinkInfoRef = useRef(getNoteLinkInfo);
  getNoteLinkInfoRef.current = getNoteLinkInfo;
  const emptyNotebooksMapRef = useRef(new Map<string, Notebook>());
  const savedSelectionRef = useRef<{from: number; to: number} | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const editorContainerRef = useRef<HTMLDivElement>(null);
  const tableMenuRef = useRef<HTMLDivElement>(null);
  const rowsColsMenuRef = useRef<HTMLDivElement>(null);
  const highlightMenuRef = useRef<HTMLDivElement>(null);

  const shouldShowBubbleMenu = useCallback(
    ({
      editor: ed,
      state,
      from,
      to,
    }: {
      editor: {isEditable: boolean; isFocused: boolean; isActive: (name: string) => boolean};
      state: {
        selection: {empty: boolean};
        doc: {
          textBetween: (from: number, to: number, blockSeparator?: string) => string;
          nodesBetween: (
            from: number,
            to: number,
            cb: (node: {type: {name: string}; isText: boolean; text?: string}) => boolean | void,
          ) => void;
        };
      };
      from: number;
      to: number;
    }) => {
      if (readOnlyRef.current) return false;
      if (!ed.isEditable || !ed.isFocused) return false;
      const {selection} = state;
      if (selection.empty || from === to) return false;
      if (selection instanceof NodeSelection) return false;
      if (ed.isActive('mathEquation') || ed.isActive('noteLink')) return false;
      if (state.doc.textBetween(from, to, '').trim().length === 0) {
        return false;
      }
      let hasRegularText = false;
      state.doc.nodesBetween(from, to, (node) => {
        if (
          node.type.name === 'image' ||
          node.type.name === 'mathEquation' ||
          node.type.name === 'noteLink'
        ) {
          return false;
        }
        if (node.isText && node.text && node.text.trim().length > 0) {
          hasRegularText = true;
        }
        return true;
      });
      return hasRegularText;
    },
    [],
  );

  const insertImageFilesRef = useRef<(files: File[], dropPos?: number) => Promise<void>>(
    async () => {},
  );

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {levels: [1, 2, 3]},
      }),
      ChemSubscript,
      ChemSuperscript,
      Highlight.configure({multicolor: true}),
      TaskList,
      TaskItem.configure({nested: true}),
      Table.configure({
        resizable: false,
      }),
      TableRow,
      TableHeader,
      TableCell,
      LocalImage.configure({
        inline: false,
        allowBase64: false,
        getImage: (id: string) => getImageRef.current(id),
        onEditChart: (pos: number, spec: ChartSpec) =>
          openEditChartRef.current(pos, spec),
      }),
      MathEquation.configure({
        onEditEquation: (payload: MathEquationEditPayload) =>
          openEditEquationRef.current(payload),
      }),
      NoteLink.configure({
        onOpenNoteLink: (targetId: string) =>
          onOpenNoteLinkRef.current?.(targetId),
        getNoteInfo: (targetId: string) =>
          getNoteLinkInfoRef.current?.(targetId) ?? null,
      }),
      DetailsBlock,
      DetailsSummary,
      DetailsContent,
      FindReplaceExtension,
      Placeholder.configure({
        placeholder:
          'Write lab observations, meeting notes, or chemical formulas (e.g. H₂O, SO₄²⁻)…',
      }),
    ],
    content: initialHtml,
    editable: !readOnly,
    editorProps: {
      handlePaste(_view, event) {
        if (readOnlyRef.current) return false;
        const files = Array.from(event.clipboardData?.files ?? []).filter((f) =>
          isSupportedImageType(f.type),
        );
        if (files.length === 0) return false;
        // Word and Excel copy a picture of the text next to the text itself
        const html = event.clipboardData?.getData('text/html') ?? '';
        const copied = new DOMParser().parseFromString(html, 'text/html').body;
        if (copied.textContent?.trim()) return false;
        event.preventDefault();
        void insertImageFilesRef.current(files);
        return true;
      },
      handleDrop(view, event) {
        if (readOnlyRef.current) return false;
        const files = Array.from(event.dataTransfer?.files ?? []).filter((f) =>
          isSupportedImageType(f.type),
        );
        if (files.length === 0) return false;
        event.preventDefault();
        const coords = view.posAtCoords({
          left: event.clientX,
          top: event.clientY,
        });
        void insertImageFilesRef.current(files, coords?.pos);
        return true;
      },
    },
    onUpdate({editor: ed, transaction}) {
      // Opening a note can add an empty last line, which is not an edit
      if (!transaction.docChanged) return;
      onChangeRef.current(ed.getHTML());
      scheduleEditorMetaEmitRef.current?.();
    },
    onSelectionUpdate() {
      setBubbleHighlightOpen(false);
      forceToolbarUpdate((v) => v + 1);
    },
    onTransaction() {
      forceToolbarUpdate((v) => v + 1);
    },
  });

  const insertImageNodes = (attrsList: object[], dropPos?: number) => {
    if (!editor) return;
    const chain = editor.chain().focus();
    if (typeof dropPos === 'number') {
      chain.setTextSelection(Math.min(dropPos, editor.state.doc.content.size));
    }
    // One insert for all: an inserted image stays selected, so a second insert would replace it
    chain
      .insertContent(attrsList.map((attrs) => ({type: 'image', attrs})))
      .run();
    // For the same reason the cursor moves on, or the next typed letter replaces the image
    const {doc, selection, tr} = editor.state;
    const after = Selection.findFrom(doc.resolve(selection.to), 1, true);
    if (after) editor.view.dispatch(tr.setSelection(after));
  };

  insertImageFilesRef.current = async (files: File[], dropPos?: number) => {
    if (!editor || readOnlyRef.current) return;
    setImageError(null);
    const startedInNoteId = lastNoteIdRef.current;
    const attrsList: object[] = [];
    let error: string | null = null;
    for (const file of files) {
      try {
        const compressed = await compressImageFile(file);
        if (editor.isDestroyed || lastNoteIdRef.current !== startedInNoteId) {
          onNotify?.('Image not added: you switched notes before it was ready.');
          return;
        }
        const saved = await onSaveImageRef.current(compressed);
        editorImageUrlRegistry.acquire(saved);
        attrsList.push({
          src: buildLocalImageSrc(saved.id),
          alt: file.name ? file.name.replace(/\.[^.]+$/, '') : 'Pasted image',
          width: saved.width,
          height: saved.height,
        });
      } catch (err) {
        error = err instanceof Error ? err.message : 'Could not insert image.';
      }
    }
    if (editor.isDestroyed || lastNoteIdRef.current !== startedInNoteId) {
      onNotify?.('Image not added: you switched notes before it was ready.');
      return;
    }
    if (attrsList.length > 0) insertImageNodes(attrsList, dropPos);
    setImageError(error);
  };

  // Sync editor content only when switching to a different note or restoring a version snapshot
  useEffect(() => {
    if (!editor) return;
    const noteChanged = lastNoteIdRef.current !== noteId;
    const syncedChanged = lastSyncVersionRef.current !== externalSyncVersion;
    if (noteChanged || syncedChanged) {
      lastNoteIdRef.current = noteId;
      lastSyncVersionRef.current = externalSyncVersion;
      const keepIds = new Set(extractImageIdsFromHtml(initialHtml));
      editorImageUrlRegistry.releaseUnused(keepIds);
      editor.commands.setContent(initialHtml || '<p></p>', {emitUpdate: false});
      if (noteChanged) {
        setCalendarOpen(false);
        setTableMenuOpen(false);
        setRowsColsMenuOpen(false);
        setHighlightMenuOpen(false);
        setBubbleHighlightOpen(false);
        setNoteLinkPickerOpen(false);
        setUnitConverterOpen(false);
        setChartModalOpen(false);
        setEditingChart(null);
        setEquationModalOpen(false);
        setEditingEquation(null);
        savedSelectionRef.current = null;
        setImageError(null);
        clearFindHighlights(editor);
        // Fresh undo history, or Undo brings the previous note's text into this one
        editor.view.updateState(
          EditorState.create({
            doc: editor.state.doc,
            plugins: editor.state.plugins,
          }),
        );
        editorContainerRef.current?.scrollTo(0, 0);
      }
      emitEditorMetaNowRef.current?.();
    }
  }, [editor, noteId, initialHtml, externalSyncVersion]);

  useEffect(() => {
    if (!editor) return;
    const extractAndEmit = () => {
      if (onDebouncedStatsRef.current) {
        const plain = editor.getText({blockSeparator: '\n'});
        onDebouncedStatsRef.current(countPlainTextStats(plain));
      }
      if (onOutlineChangeRef.current) {
        const headings: OutlineHeading[] = [];
        editor.state.doc.descendants((node, pos) => {
          if (node.type.name === 'heading') {
            const level = Number(node.attrs.level);
            if (level === 1 || level === 2 || level === 3) {
              headings.push({
                id: `h-${pos}-${level}`,
                pos,
                level,
                text: node.textContent.trim(),
              });
            }
          }
        });
        onOutlineChangeRef.current(headings);
      }
    };

    emitEditorMetaNowRef.current = extractAndEmit;
    scheduleEditorMetaEmitRef.current = () => {
      if (statsTimerRef.current) clearTimeout(statsTimerRef.current);
      if (outlineTimerRef.current) clearTimeout(outlineTimerRef.current);
      statsTimerRef.current = setTimeout(() => {
        if (onDebouncedStatsRef.current) {
          const plain = editor.getText({blockSeparator: '\n'});
          onDebouncedStatsRef.current(countPlainTextStats(plain));
        }
      }, 300);
      outlineTimerRef.current = setTimeout(() => {
        if (onOutlineChangeRef.current) {
          const headings: OutlineHeading[] = [];
          editor.state.doc.descendants((node, pos) => {
            if (node.type.name === 'heading') {
              const level = Number(node.attrs.level);
              if (level === 1 || level === 2 || level === 3) {
                headings.push({
                  id: `h-${pos}-${level}`,
                  pos,
                  level,
                  text: node.textContent.trim(),
                });
              }
            }
          });
          onOutlineChangeRef.current(headings);
        }
      }, 220);
    };

    extractAndEmit();
    return () => {
      if (statsTimerRef.current) clearTimeout(statsTimerRef.current);
      if (outlineTimerRef.current) clearTimeout(outlineTimerRef.current);
    };
  }, [editor]);

  const lastScrollRequestIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!editor || !scrollToHeadingRequest) return;
    if (lastScrollRequestIdRef.current === scrollToHeadingRequest.id) return;
    lastScrollRequestIdRef.current = scrollToHeadingRequest.id;
    const clampedPos = Math.max(
      0,
      Math.min(scrollToHeadingRequest.pos, editor.state.doc.content.size),
    );
    let targetEl: HTMLElement | null = null;
    try {
      const nodeDom = editor.view.nodeDOM(clampedPos);
      if (nodeDom instanceof HTMLElement) {
        targetEl = nodeDom;
      } else if (nodeDom?.parentElement) {
        targetEl = nodeDom.parentElement;
      }
    } catch {
      targetEl = null;
    }
    if (!targetEl) {
      try {
        const domAt = editor.view.domAtPos(
          Math.min(clampedPos + 1, editor.state.doc.content.size),
        );
        targetEl =
          domAt.node instanceof HTMLElement
            ? domAt.node
            : domAt.node.parentElement;
      } catch {
        targetEl = null;
      }
    }
    if (targetEl) {
      targetEl.scrollIntoView({behavior: 'smooth', block: 'start'});
    }
  }, [editor, scrollToHeadingRequest]);

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!readOnly);
  }, [editor, readOnly]);

  const lastInsertedIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!editor || !pendingInsertRequest || readOnly) return;
    if (pendingInsertRequest.noteId !== noteId) return;
    if (lastInsertedIdRef.current === pendingInsertRequest.id) return;
    lastInsertedIdRef.current = pendingInsertRequest.id;
    const html = pendingInsertRequest.html;
    if (html) {
      const endPos = editor.state.doc.content.size;
      if (editor.isEmpty) {
        editor.chain().focus('end').insertContent(html).run();
      } else {
        editor.chain().focus().insertContentAt(endPos, html).run();
      }
      onChangeRef.current(editor.getHTML());
      scheduleEditorMetaEmitRef.current?.();
    }
    onInsertConsumed?.(pendingInsertRequest.id);
  }, [editor, pendingInsertRequest, noteId, readOnly, onInsertConsumed]);

  useEffect(() => {
    return () => {
      editorImageUrlRegistry.revokeAll();
    };
  }, []);

  // Clear highlights when find bar closes
  useEffect(() => {
    if (!editor) return;
    if (!findOpen) {
      clearFindHighlights(editor);
    }
  }, [editor, findOpen]);

  const scrollActiveMatchIntoView = useCallback(() => {
    requestAnimationFrame(() => {
      const container = editorContainerRef.current;
      const activeEl = container?.querySelector('.bn-find-match-active');
      if (activeEl instanceof HTMLElement) {
        activeEl.scrollIntoView({block: 'nearest', behavior: 'smooth'});
      }
    });
  }, []);

  const inTable = editor ? editor.isActive('table') : false;

  useEffect(() => {
    if (!tableMenuOpen && !rowsColsMenuOpen && !highlightMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        tableMenuOpen &&
        tableMenuRef.current &&
        !tableMenuRef.current.contains(target)
      ) {
        setTableMenuOpen(false);
      }
      if (
        rowsColsMenuOpen &&
        rowsColsMenuRef.current &&
        !rowsColsMenuRef.current.contains(target)
      ) {
        setRowsColsMenuOpen(false);
      }
      if (
        highlightMenuOpen &&
        highlightMenuRef.current &&
        !highlightMenuRef.current.contains(target)
      ) {
        setHighlightMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setTableMenuOpen(false);
        setRowsColsMenuOpen(false);
        setHighlightMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [tableMenuOpen, rowsColsMenuOpen, highlightMenuOpen]);

  useEffect(() => {
    if (!inTable && rowsColsMenuOpen) {
      setRowsColsMenuOpen(false);
    }
  }, [inTable, rowsColsMenuOpen]);

  useEffect(() => {
    if (readOnly) {
      setTableMenuOpen(false);
      setRowsColsMenuOpen(false);
      setHighlightMenuOpen(false);
      setBubbleHighlightOpen(false);
      setNoteLinkPickerOpen(false);
      setUnitConverterOpen(false);
    }
  }, [readOnly]);

  if (!editor) {
    return (
      <div className="p-6 text-sm text-slate-400">Loading editor…</div>
    );
  }

  const findState = getFindReplaceState(editor);
  const contentWidthClass = isZenMode ? 'max-w-4xl mx-auto' : 'max-w-3xl mx-auto';

  const btnClass = (active: boolean) =>
    `inline-flex items-center justify-center h-8 min-w-[32px] px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600/50 ${
      active
        ? 'bg-slate-900 text-white dark:bg-cyan-600 dark:text-white'
        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
    } disabled:opacity-40 disabled:pointer-events-none`;

  const handleInsertSymbol = (char: string) => {
    const saved = savedSelectionRef.current;
    const docMax = editor.state.doc.content.size;
    if (saved) {
      const from = Math.max(0, Math.min(saved.from, docMax));
      const to = Math.max(from, Math.min(saved.to, docMax));
      editor
        .chain()
        .setTextSelection({from, to})
        .insertContent(char)
        .run();
      const nextPos = editor.state.selection.to;
      savedSelectionRef.current = {from: nextPos, to: nextPos};
    } else {
      editor.chain().insertContent(char).run();
      const nextPos = editor.state.selection.to;
      savedSelectionRef.current = {from: nextPos, to: nextPos};
    }
    onUseSymbol(char);
  };

  const handleInsertTextAtSavedSelection = (text: string) => {
    const saved = savedSelectionRef.current;
    savedSelectionRef.current = null;
    const docMax = editor.state.doc.content.size;
    if (saved) {
      const from = Math.max(0, Math.min(saved.from, docMax));
      const to = Math.max(from, Math.min(saved.to, docMax));
      editor
        .chain()
        .focus()
        .setTextSelection({from, to})
        .insertContent(text)
        .run();
      return;
    }
    editor.chain().focus().insertContent(text).run();
  };

  const handleInsertNoteLink = (target: {id: string; title: string}) => {
    setNoteLinkPickerOpen(false);
    const saved = savedSelectionRef.current;
    savedSelectionRef.current = null;
    const docMax = editor.state.doc.content.size;
    const chain = editor.chain().focus();
    if (saved) {
      const from = Math.max(0, Math.min(saved.from, docMax));
      const to = Math.max(from, Math.min(saved.to, docMax));
      chain.setTextSelection({from, to});
    }
    chain
      .insertContent([
        {
          type: 'noteLink',
          attrs: {noteId: target.id, label: target.title},
        },
        {type: 'text', text: ' '},
      ])
      .run();
  };

  const handleImageFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length > 0) {
      void insertImageFilesRef.current(files);
    }
  };

  const handleSaveChart = async (spec: ChartSpec) => {
    setImageError(null);
    const payload = await renderChartSpecToPngPayload(spec);
    const saved = await onSaveImageRef.current(payload);
    editorImageUrlRegistry.acquire(saved);
    const specJson = serializeChartSpec(spec);
    const altText = spec.title.trim()
      ? `${spec.title.trim()} (${spec.type} chart)`
      : `${spec.type.charAt(0).toUpperCase()}${spec.type.slice(1)} chart`;
    const attrs = {
      src: buildLocalImageSrc(saved.id),
      imageId: saved.id,
      alt: altText,
      width: saved.width,
      height: saved.height,
      chartSpec: specJson,
    };

    if (editingChart !== null) {
      const targetNode = editor.state.doc.nodeAt(editingChart.pos);
      if (targetNode && targetNode.type.name === 'image') {
        const tr = editor.state.tr.setNodeMarkup(editingChart.pos, undefined, {
          ...targetNode.attrs,
          ...attrs,
        });
        editor.view.dispatch(tr);
        editor.commands.focus();
        setEditingChart(null);
        return;
      }
    }

    insertImageNodes([attrs]);
    setEditingChart(null);
  };

  const handleSaveEquation = (payload: {
    latex: string;
    display: MathEquationDisplay;
    fallback: string;
  }) => {
    if (editingEquation !== null) {
      const targetNode = editor.state.doc.nodeAt(editingEquation.pos);
      if (targetNode && targetNode.type.name === 'mathEquation') {
        const tr = editor.state.tr.setNodeMarkup(
          editingEquation.pos,
          undefined,
          {
            ...targetNode.attrs,
            ...payload,
          },
        );
        editor.view.dispatch(tr);
        editor.commands.focus();
        setEquationModalOpen(false);
        setEditingEquation(null);
        return;
      }
    }

    const eqNode = {type: 'mathEquation', attrs: payload};
    const saved = savedSelectionRef.current;
    const docMax = editor.state.doc.content.size;
    const chain = editor.chain().focus();
    if (saved) {
      const from = Math.max(0, Math.min(saved.from, docMax));
      const to = Math.max(from, Math.min(saved.to, docMax));
      chain.setTextSelection({from, to});
    }

    if (payload.display === 'block') {
      const targetPos = saved
        ? Math.max(0, Math.min(saved.from, docMax))
        : editor.state.selection.from;
      const $pos = editor.state.doc.resolve(targetPos);
      if ($pos.parent.isTextblock && $pos.parent.textContent.trim().length > 0) {
        chain.insertContent({type: 'paragraph', content: [eqNode]}).run();
      } else {
        chain.insertContent(eqNode).run();
      }
    } else {
      chain.insertContent(eqNode).run();
    }
    setEquationModalOpen(false);
    setEditingEquation(null);
    savedSelectionRef.current = null;
  };

  const handleSelectCalendarDate = ({
    formatted,
    mode,
  }: {
    date: Date;
    formatted: string;
    mode: CalendarInsertMode;
  }) => {
    setCalendarOpen(false);
    const labelText = mode === 'date' ? `${formatted} ` : `${formatted} — `;

    if (mode === 'date') {
      if (!editor.state.selection.$from.parent.isTextblock) {
        editor
          .chain()
          .focus()
          .insertContentAt(editor.state.selection.to, {
            type: 'paragraph',
            content: [{type: 'text', text: labelText}],
          })
          .run();
        return;
      }
      editor.chain().focus().insertContent(labelText).run();
      return;
    }

    if (editor.isActive('taskList')) {
      const {$from} = editor.state.selection;
      if ($from.parent.textContent.trim().length === 0) {
        editor.chain().focus().insertContent(labelText).run();
      } else {
        editor
          .chain()
          .focus()
          .splitListItem('taskItem')
          .insertContent(labelText)
          .run();
      }
      return;
    }

    const {$from} = editor.state.selection;
    if (!$from.parent.isTextblock) {
      const insertPos = editor.state.selection.to;
      editor
        .chain()
        .focus()
        .insertContentAt(insertPos, {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: {checked: false},
              content: [
                {
                  type: 'paragraph',
                  content: [{type: 'text', text: labelText}],
                },
              ],
            },
          ],
        })
        .setTextSelection(insertPos + 3 + labelText.length)
        .run();
      return;
    }

    const hasTextInBlock = $from.parent.textContent.trim().length > 0;
    const chain = editor.chain().focus();
    if (hasTextInBlock) {
      chain.splitBlock();
    }
    chain.toggleTaskList().insertContent(labelText).run();
  };

  return (
    <div className="relative flex flex-col flex-1 min-w-0 min-h-0">
      {!readOnly && (
        <div
          className="no-print relative border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 px-6 sm:px-10 py-2"
          role="toolbar"
          aria-label="Formatting toolbar"
        >
          <div className={`${contentWidthClass} flex flex-wrap items-center gap-1`}>
            <div className="flex flex-wrap items-center gap-0.5 pr-1.5 mr-1 border-r border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleSubscript().run()}
                className={btnClass(editor.isActive('subscript'))}
                title="Subscript (Ctrl+, / Cmd+,), e.g. H₂O"
                aria-label="Subscript"
                aria-pressed={editor.isActive('subscript')}
              >
                <SubscriptIcon className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleSuperscript().run()}
                className={btnClass(editor.isActive('superscript'))}
                title="Superscript (Ctrl+. / Cmd+.), e.g. Fe³⁺, 10⁻⁵"
                aria-label="Superscript"
                aria-pressed={editor.isActive('superscript')}
              >
                <SuperscriptIcon className="w-4 h-4" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  savedSelectionRef.current = {
                    from: editor.state.selection.from,
                    to: editor.state.selection.to,
                  };
                }}
                onClick={() => {
                  savedSelectionRef.current = {
                    from: editor.state.selection.from,
                    to: editor.state.selection.to,
                  };
                  setCalendarOpen(false);
                  setTableMenuOpen(false);
                  setRowsColsMenuOpen(false);
                  setEditingEquation(null);
                  setEquationModalOpen(true);
                }}
                className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600/50 ${
                  equationModalOpen
                    ? 'border-cyan-600 bg-cyan-50 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-200'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:border-cyan-600'
                }`}
                aria-label="Symbols / Equation"
                title="Insert Scientific Symbols or Build Offline KaTeX Equations"
              >
                <Sigma className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Symbols / Equation</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-0.5 pr-1.5 mr-1 border-r border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBold().run()}
                className={btnClass(editor.isActive('bold'))}
                title="Bold (Ctrl+B)"
                aria-label="Bold"
                aria-pressed={editor.isActive('bold')}
              >
                <Bold className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleItalic().run()}
                className={btnClass(editor.isActive('italic'))}
                title="Italic (Ctrl+I)"
                aria-label="Italic"
                aria-pressed={editor.isActive('italic')}
              >
                <Italic className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleUnderline().run()}
                className={btnClass(editor.isActive('underline'))}
                title="Underline (Ctrl+U)"
                aria-label="Underline"
                aria-pressed={editor.isActive('underline')}
              >
                <UnderlineIcon className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleStrike().run()}
                className={btnClass(editor.isActive('strike'))}
                title="Strikethrough (Ctrl+Shift+S)"
                aria-label="Strikethrough"
                aria-pressed={editor.isActive('strike')}
                data-testid="toolbar-strike-btn"
              >
                <Strikethrough className="w-4 h-4" aria-hidden="true" />
              </button>
              <div ref={highlightMenuRef} className="relative">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setCalendarOpen(false);
                    setTableMenuOpen(false);
                    setRowsColsMenuOpen(false);
                    setNoteLinkPickerOpen(false);
                    setHighlightMenuOpen((o) => !o);
                  }}
                  className={btnClass(
                    editor.isActive('highlight') || highlightMenuOpen,
                  )}
                  title="Text Highlighter"
                  aria-label="Text Highlighter"
                  aria-expanded={highlightMenuOpen}
                  data-testid="toolbar-highlight-btn"
                >
                  <Highlighter className="w-4 h-4" aria-hidden="true" />
                </button>
                {highlightMenuOpen && (
                  <div
                    role="group"
                    aria-label="Highlight colors"
                    data-testid="highlight-popover"
                    className="absolute left-0 top-full z-40 mt-1.5 inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg px-2 py-1.5"
                  >
                    {HIGHLIGHT_SWATCHES.map((swatch) => {
                      const active = editor.isActive('highlight', {
                        color: swatch.color,
                      });
                      return (
                        <button
                          key={swatch.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            editor
                              .chain()
                              .focus()
                              .setHighlight({color: swatch.color})
                              .run();
                            setHighlightMenuOpen(false);
                          }}
                          title={swatch.label}
                          aria-label={swatch.label}
                          aria-pressed={active}
                          style={{backgroundColor: swatch.color}}
                          className={`w-5 h-5 rounded-full border transition-transform hover:scale-110 ${
                            active
                              ? 'border-slate-900 ring-2 ring-cyan-600/50'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        />
                      );
                    })}
                    <span
                      aria-hidden="true"
                      className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-slate-700"
                    />
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        editor.chain().focus().unsetHighlight().run();
                        setHighlightMenuOpen(false);
                      }}
                      title="Remove highlight"
                      aria-label="Remove highlight"
                      data-testid="remove-highlight-btn"
                      className="inline-flex items-center justify-center w-6 h-6 rounded-md text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleCode().run()}
                className={btnClass(editor.isActive('code'))}
                title="Monospace / Inline Code"
                aria-label="Monospace"
                aria-pressed={editor.isActive('code')}
              >
                <Code className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-0.5 pr-1.5 mr-1 border-r border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() =>
                  editor.chain().focus().toggleHeading({level: 1}).run()
                }
                className={btnClass(editor.isActive('heading', {level: 1}))}
                title="Heading 1"
                aria-label="Heading 1"
                aria-pressed={editor.isActive('heading', {level: 1})}
              >
                <Heading1 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  editor.chain().focus().toggleHeading({level: 2}).run()
                }
                className={btnClass(editor.isActive('heading', {level: 2}))}
                title="Heading 2"
                aria-label="Heading 2"
                aria-pressed={editor.isActive('heading', {level: 2})}
              >
                <Heading2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  editor.chain().focus().toggleHeading({level: 3}).run()
                }
                className={btnClass(editor.isActive('heading', {level: 3}))}
                title="Heading 3"
                aria-label="Heading 3"
                aria-pressed={editor.isActive('heading', {level: 3})}
              >
                <Heading3 className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-0.5 pr-1.5 mr-1 border-r border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBulletList().run()}
                className={btnClass(editor.isActive('bulletList'))}
                title="Bullet List"
                aria-label="Bullet List"
                aria-pressed={editor.isActive('bulletList')}
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleOrderedList().run()}
                className={btnClass(editor.isActive('orderedList'))}
                title="Numbered List"
                aria-label="Numbered List"
                aria-pressed={editor.isActive('orderedList')}
              >
                <ListOrdered className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleTaskList().run()}
                className={btnClass(editor.isActive('taskList'))}
                title="Checklist / To-Do"
                aria-label="Checklist"
                aria-pressed={editor.isActive('taskList')}
              >
                <CheckSquare className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBlockquote().run()}
                className={btnClass(editor.isActive('blockquote'))}
                title="Blockquote"
                aria-label="Blockquote"
                aria-pressed={editor.isActive('blockquote')}
              >
                <Quote className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const placeholderTitle = 'Section title...';
                  const insertAt = editor.state.selection.from;
                  editor
                    .chain()
                    .focus()
                    .insertContent({
                      type: 'detailsBlock',
                      attrs: {open: true},
                      content: [
                        {
                          type: 'detailsSummary',
                          content: [{type: 'text', text: placeholderTitle}],
                        },
                        {
                          type: 'detailsContent',
                          content: [{type: 'paragraph'}],
                        },
                      ],
                    })
                    .command(({tr, dispatch}) => {
                      // Select the placeholder title inside the newly inserted detailsSummary
                      let foundRange: {from: number; to: number} | undefined;
                      tr.doc.descendants((node, pos) => {
                        if (
                          node.type.name === 'detailsSummary' &&
                          node.textContent === placeholderTitle &&
                          pos >= Math.max(0, insertAt - 2)
                        ) {
                          foundRange = {
                            from: pos + 1,
                            to: pos + 1 + placeholderTitle.length,
                          };
                          return false;
                        }
                        return true;
                      });
                      const targetRange = foundRange as {from: number; to: number} | undefined;
                      if (targetRange && dispatch) {
                        const docMax = tr.doc.content.size;
                        const from = Math.min(targetRange.from, docMax);
                        const to = Math.min(targetRange.to, docMax);
                        tr.setSelection(TextSelection.create(tr.doc, from, to));
                      }
                      return true;
                    })
                    .run();
                }}
                className={btnClass(editor.isActive('detailsBlock'))}
                title="Insert collapsible section"
                aria-label="Insert collapsible section"
                data-testid="toolbar-section-btn"
              >
                <ChevronRightSquare className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-0.5 pr-1.5 mr-1 border-r border-slate-200 dark:border-slate-700">
              <div ref={tableMenuRef} className="relative">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setCalendarOpen(false);
                    setRowsColsMenuOpen(false);
                    setTableMenuOpen((o) => !o);
                  }}
                  className={`${btnClass(inTable || tableMenuOpen)} gap-1`}
                  title="Table options"
                  aria-label="Table"
                  aria-haspopup="menu"
                  aria-expanded={tableMenuOpen}
                >
                  <TableIcon className="w-4 h-4" aria-hidden="true" />
                  <span>Table</span>
                  <ChevronDown className="w-3 h-3 opacity-70" aria-hidden="true" />
                </button>
                {tableMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Table actions"
                    className="absolute left-0 top-full z-40 mt-1.5 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-1.5"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        editor
                          .chain()
                          .focus()
                          .insertTable({rows: 3, cols: 3, withHeaderRow: true})
                          .run();
                        setTableMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-left whitespace-nowrap transition-colors"
                    >
                      <Plus
                        className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Create Table</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={!inTable}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        editor.chain().focus().deleteTable().run();
                        setTableMenuOpen(false);
                        setRowsColsMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-left whitespace-nowrap transition-colors disabled:opacity-40 disabled:pointer-events-none"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Delete Table</span>
                    </button>
                  </div>
                )}
              </div>

              <div ref={rowsColsMenuRef} className="relative">
                <button
                  type="button"
                  disabled={!inTable}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setCalendarOpen(false);
                    setTableMenuOpen(false);
                    setRowsColsMenuOpen((o) => !o);
                  }}
                  className={`${btnClass(rowsColsMenuOpen)} gap-1`}
                  title={
                    inTable
                      ? 'Add or delete rows and columns'
                      : 'Place cursor inside a table to edit rows and columns'
                  }
                  aria-label="Rows & Cols"
                  aria-haspopup="menu"
                  aria-expanded={rowsColsMenuOpen}
                >
                  <span>Rows &amp; Cols</span>
                  <ChevronDown className="w-3 h-3 opacity-70" aria-hidden="true" />
                </button>
                {rowsColsMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Rows and columns actions"
                    className="absolute left-0 top-full z-40 mt-1.5 w-40 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-1.5"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => editor.chain().focus().addRowAfter().run()}
                      title="Add row below"
                      aria-label="Add row"
                      className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-left whitespace-nowrap transition-colors"
                    >
                      <Plus
                        className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Row</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => editor.chain().focus().deleteRow().run()}
                      title="Delete current row"
                      aria-label="Delete row"
                      className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-left whitespace-nowrap transition-colors"
                    >
                      <Minus
                        className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Row</span>
                    </button>
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    <button
                      type="button"
                      role="menuitem"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => editor.chain().focus().addColumnAfter().run()}
                      title="Add column right"
                      aria-label="Add column"
                      className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-left whitespace-nowrap transition-colors"
                    >
                      <Plus
                        className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Column</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => editor.chain().focus().deleteColumn().run()}
                      title="Delete current column"
                      aria-label="Delete column"
                      className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-left whitespace-nowrap transition-colors"
                    >
                      <Minus
                        className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Column</span>
                    </button>
                  </div>
                )}
              </div>

              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleImageFileSelect}
                className="hidden"
                aria-label="Upload local image"
              />
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className={btnClass(false)}
                title="Insert Local Image (PNG, JPG, WebP, GIF). You can also paste or drop one."
                aria-label="Insert Image"
              >
                <ImagePlus className="w-4 h-4 mr-1" />
                <span>Image</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCalendarOpen(false);
                  setEditingChart(null);
                  setChartModalOpen(true);
                }}
                className={btnClass(chartModalOpen)}
                title="Build & Insert Offline Chart (Bar, Line, Pie)"
                aria-label="Insert Chart"
              >
                <BarChart3 className="w-4 h-4 mr-1" />
                <span>Chart</span>
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setHighlightMenuOpen(false);
                    setNoteLinkPickerOpen(false);
                    setCalendarOpen((o) => !o);
                  }}
                  className={btnClass(calendarOpen)}
                  title="Insert Date or Dated Checklist Item"
                  aria-label="Insert Date or Schedule"
                  aria-expanded={calendarOpen}
                >
                  <CalendarIcon className="w-4 h-4 mr-1" />
                  <span>Calendar</span>
                </button>
                <CalendarPopover
                  isOpen={calendarOpen}
                  onSelectDate={handleSelectCalendarDate}
                  onClose={() => setCalendarOpen(false)}
                />
              </div>

              <div className="relative">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    savedSelectionRef.current = {
                      from: editor.state.selection.from,
                      to: editor.state.selection.to,
                    };
                  }}
                  onClick={() => {
                    savedSelectionRef.current = {
                      from: editor.state.selection.from,
                      to: editor.state.selection.to,
                    };
                    setCalendarOpen(false);
                    setTableMenuOpen(false);
                    setRowsColsMenuOpen(false);
                    setHighlightMenuOpen(false);
                    setNoteLinkPickerOpen((o) => !o);
                  }}
                  className={btnClass(noteLinkPickerOpen)}
                  title="Link to another local note"
                  aria-label="Link Note"
                  aria-expanded={noteLinkPickerOpen}
                  data-testid="toolbar-note-link-btn"
                >
                  <Link2 className="w-4 h-4" aria-hidden="true" />
                </button>
                <NoteLinkPicker
                  open={noteLinkPickerOpen}
                  notes={linkableNotes}
                  notebooksById={notebooksById ?? emptyNotebooksMapRef.current}
                  currentNoteId={noteId}
                  onSelectNote={handleInsertNoteLink}
                  onClose={() => setNoteLinkPickerOpen(false)}
                />
              </div>

              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  savedSelectionRef.current = {
                    from: editor.state.selection.from,
                    to: editor.state.selection.to,
                  };
                }}
                onClick={() => {
                  savedSelectionRef.current = {
                    from: editor.state.selection.from,
                    to: editor.state.selection.to,
                  };
                  setCalendarOpen(false);
                  setTableMenuOpen(false);
                  setRowsColsMenuOpen(false);
                  setHighlightMenuOpen(false);
                  setNoteLinkPickerOpen(false);
                  setUnitConverterOpen(true);
                }}
                className={btnClass(unitConverterOpen)}
                title="Offline Unit Converter (Temp, Mass, Volume, Length)"
                aria-label="Units"
                data-testid="toolbar-units-btn"
              >
                <Ruler className="w-4 h-4 mr-1" aria-hidden="true" />
                <span>Units</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-0.5">
              <button
                type="button"
                onClick={() =>
                  editor.chain().focus().unsetAllMarks().clearNodes().run()
                }
                className={btnClass(false)}
                title="Clear Formatting"
                aria-label="Clear Formatting"
              >
                <RemoveFormatting className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  findOpen ? onCloseFind() : onOpenFind(false)
                }
                className={btnClass(findOpen)}
                title="Find & Replace in Note (Ctrl+F / Ctrl+H)"
                aria-label="Find in Note"
                aria-pressed={findOpen}
              >
                <Search className="w-4 h-4 mr-1" />
                <span>Find</span>
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().undo().run()}
                disabled={!editor.can().undo()}
                className={btnClass(false)}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().redo().run()}
                disabled={!editor.can().redo()}
                className={btnClass(false)}
                title="Redo (Ctrl+Shift+Z)"
                aria-label="Redo"
              >
                <Redo2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {imageError && (
        <div
          role="alert"
          className="no-print px-6 py-2 bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2"
        >
          <span>{imageError}</span>
          <button
            type="button"
            onClick={() => setImageError(null)}
            aria-label="Dismiss image error"
            className="p-0.5 rounded hover:bg-rose-100 dark:hover:bg-rose-900"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="relative flex-1 flex flex-col min-h-0">
        <FindReplaceBar
          open={findOpen}
          showReplace={findShowReplace}
          query={findState.query}
          caseSensitive={findState.caseSensitive}
          activeIndex={findState.activeIndex}
          matchCount={findState.matches.length}
          readOnly={readOnly}
          onToggleShowReplace={onToggleFindShowReplace}
          onQueryChange={(nextQuery) => {
            updateFindSearch(editor, {query: nextQuery, activeIndex: 0});
            scrollActiveMatchIntoView();
          }}
          onToggleCaseSensitive={() => {
            updateFindSearch(editor, {
              caseSensitive: !findState.caseSensitive,
              activeIndex: 0,
            });
            scrollActiveMatchIntoView();
          }}
          onPrevMatch={() => {
            const total = findState.matches.length;
            if (total === 0) return;
            updateFindSearch(editor, {
              activeIndex: (findState.activeIndex - 1 + total) % total,
            });
            scrollActiveMatchIntoView();
          }}
          onNextMatch={() => {
            const total = findState.matches.length;
            if (total === 0) return;
            updateFindSearch(editor, {
              activeIndex: (findState.activeIndex + 1) % total,
            });
            scrollActiveMatchIntoView();
          }}
          onReplaceOne={(replacement) => {
            if (replaceCurrentMatch(editor, replacement)) {
              scrollActiveMatchIntoView();
            }
          }}
          onReplaceAll={(replacement) => {
            replaceAllMatches(editor, replacement);
          }}
          onClose={() => {
            onCloseFind();
            editor.commands.focus();
          }}
        />

        <div
          ref={editorContainerRef}
          className={`bn-editor bn-editor-fs-${editorFontSizePx} flex-1 overflow-y-auto px-6 py-5 sm:px-10 sm:py-6`}
        >
          <div className={contentWidthClass}>
            {!readOnly && (
              <BubbleMenu
                editor={editor}
                pluginKey="selectionFormattingBubbleMenu"
                updateDelay={80}
                options={BUBBLE_MENU_OPTIONS}
                shouldShow={shouldShowBubbleMenu}
                className="no-print z-40 inline-flex items-center gap-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm p-1 shadow-lg"
                role="toolbar"
                aria-label="Text selection formatting"
                data-testid="selection-bubble-menu"
              >
                {(() => {
                  const bubbleBtn = (active: boolean) =>
                    `inline-flex items-center justify-center h-7 w-7 rounded-md text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600/50 ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-cyan-600 dark:text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`;
                  return (
                    <>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => editor.chain().focus().toggleBold().run()}
                        className={bubbleBtn(editor.isActive('bold'))}
                        title="Bold (Ctrl+B)"
                        aria-label="Selection Bold"
                        aria-pressed={editor.isActive('bold')}
                      >
                        B
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() =>
                          editor.chain().focus().toggleItalic().run()
                        }
                        className={`${bubbleBtn(editor.isActive('italic'))} italic font-serif`}
                        title="Italic (Ctrl+I)"
                        aria-label="Selection Italic"
                        aria-pressed={editor.isActive('italic')}
                      >
                        I
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() =>
                          editor.chain().focus().toggleUnderline().run()
                        }
                        className={`${bubbleBtn(editor.isActive('underline'))} underline underline-offset-2`}
                        title="Underline (Ctrl+U)"
                        aria-label="Selection Underline"
                        aria-pressed={editor.isActive('underline')}
                      >
                        U
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() =>
                          editor.chain().focus().toggleStrike().run()
                        }
                        className={`${bubbleBtn(editor.isActive('strike'))} line-through`}
                        title="Strikethrough (Ctrl+Shift+S)"
                        aria-label="Selection Strikethrough"
                        aria-pressed={editor.isActive('strike')}
                        data-testid="bubble-strike-btn"
                      >
                        S
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setBubbleHighlightOpen((o) => !o)}
                        className={bubbleBtn(
                          editor.isActive('highlight') || bubbleHighlightOpen,
                        )}
                        title="Highlight text"
                        aria-label="Selection Highlight"
                        aria-expanded={bubbleHighlightOpen}
                      >
                        <Highlighter className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      {bubbleHighlightOpen && (
                        <div className="inline-flex items-center gap-1 px-1">
                          {HIGHLIGHT_SWATCHES.map((swatch) => (
                            <button
                              key={swatch.id}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                editor
                                  .chain()
                                  .focus()
                                  .setHighlight({color: swatch.color})
                                  .run();
                                setBubbleHighlightOpen(false);
                              }}
                              title={swatch.label}
                              aria-label={`Selection ${swatch.label}`}
                              style={{backgroundColor: swatch.color}}
                              className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600 transition-transform hover:scale-110"
                            />
                          ))}
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              editor.chain().focus().unsetHighlight().run();
                              setBubbleHighlightOpen(false);
                            }}
                            title="Remove highlight"
                            aria-label="Selection Remove highlight"
                            className="inline-flex items-center justify-center w-6 h-6 rounded-md text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                      <div
                        aria-hidden="true"
                        className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-slate-700"
                      />
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() =>
                          editor.chain().focus().toggleSubscript().run()
                        }
                        className={bubbleBtn(editor.isActive('subscript'))}
                        title="Subscript (Ctrl+, / Cmd+,)"
                        aria-label="Selection Subscript"
                        aria-pressed={editor.isActive('subscript')}
                      >
                        <SubscriptIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() =>
                          editor.chain().focus().toggleSuperscript().run()
                        }
                        className={bubbleBtn(editor.isActive('superscript'))}
                        title="Superscript (Ctrl+. / Cmd+.)"
                        aria-label="Selection Superscript"
                        aria-pressed={editor.isActive('superscript')}
                      >
                        <SuperscriptIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </>
                  );
                })()}
              </BubbleMenu>
            )}
            <EditorContent editor={editor} />
          </div>
        </div>
      </div>

      <ChartBuilderModal
        open={chartModalOpen}
        initialSpec={editingChart?.spec ?? null}
        isEditing={editingChart !== null}
        onInsertChart={handleSaveChart}
        onClose={() => {
          setChartModalOpen(false);
          setEditingChart(null);
        }}
      />
      <EquationBuilderModal
        open={equationModalOpen}
        initialLatex={editingEquation?.latex ?? null}
        initialDisplay={editingEquation?.display ?? 'inline'}
        isEditing={editingEquation !== null}
        recentSymbols={recentSymbols}
        onSelectSymbol={handleInsertSymbol}
        onSaveEquation={handleSaveEquation}
        onClose={() => {
          setEquationModalOpen(false);
          setEditingEquation(null);
          const saved = savedSelectionRef.current;
          savedSelectionRef.current = null;
          if (saved && editor) {
            const docMax = editor.state.doc.content.size;
            const from = Math.max(0, Math.min(saved.from, docMax));
            const to = Math.max(from, Math.min(saved.to, docMax));
            editor.chain().focus().setTextSelection({from, to}).run();
          }
        }}
      />
      <UnitConverterModal
        open={unitConverterOpen}
        onInsertResult={handleInsertTextAtSavedSelection}
        onNotify={(msg) => onNotify?.(msg)}
        onClose={() => setUnitConverterOpen(false)}
      />
    </div>
  );
}
