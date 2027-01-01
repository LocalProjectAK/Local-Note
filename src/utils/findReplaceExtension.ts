import {Extension} from '@tiptap/core';
import type {Editor} from '@tiptap/react';
import type {Node as ProseMirrorNode} from '@tiptap/pm/model';
import {Plugin, PluginKey} from '@tiptap/pm/state';
import {Decoration, DecorationSet} from '@tiptap/pm/view';

export interface TextSegment {
  text: string;
  pos: number;
}

export interface TextMatchRange {
  from: number;
  to: number;
}

export interface FindReplaceState {
  query: string;
  caseSensitive: boolean;
  activeIndex: number;
  matches: TextMatchRange[];
}

export const FIND_REPLACE_PLUGIN_KEY = new PluginKey<FindReplaceState>(
  'localnoteFindReplace',
);

const FIND_REPLACE_META = 'localnoteFindReplaceMeta';

export function findMatchesInTextSegments(
  segments: TextSegment[],
  query: string,
  caseSensitive: boolean,
): TextMatchRange[] {
  if (!query || segments.length === 0) return [];

  let combined = '';
  const charToPos: number[] = [];

  for (const seg of segments) {
    if (!seg.text) continue;
    combined += seg.text;
    for (let i = 0; i < seg.text.length; i++) {
      charToPos.push(seg.pos + i);
    }
  }

  if (!combined) return [];

  const haystack = caseSensitive ? combined : combined.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  if (!needle) return [];

  const matches: TextMatchRange[] = [];
  let idx = 0;
  while (idx <= haystack.length - needle.length) {
    const found = haystack.indexOf(needle, idx);
    if (found === -1) break;
    const from = charToPos[found];
    const to = charToPos[found + needle.length - 1] + 1;
    matches.push({from, to});
    idx = found + Math.max(1, needle.length);
  }
  return matches;
}

export function collectTextMatchRangesInDoc(
  doc: ProseMirrorNode,
  query: string,
  caseSensitive: boolean,
): TextMatchRange[] {
  if (!query) return [];
  const matches: TextMatchRange[] = [];

  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;

    let segments: TextSegment[] = [];
    const flush = () => {
      if (segments.length > 0) {
        matches.push(...findMatchesInTextSegments(segments, query, caseSensitive));
        segments = [];
      }
    };

    node.descendants((child, childOffset) => {
      const absPos = pos + 1 + childOffset;
      if (child.isText && child.text) {
        segments.push({text: child.text, pos: absPos});
      } else if (child.isLeaf && !child.isText) {
        // Do not merge text matches across images or hard line breaks
        flush();
      }
      return true;
    });
    flush();

    return false;
  });

  return matches;
}

function clampActiveIndex(index: number, matchCount: number): number {
  if (matchCount <= 0) return 0;
  const mod = index % matchCount;
  return mod < 0 ? mod + matchCount : mod;
}

export const FindReplaceExtension = Extension.create({
  name: 'localnoteFindReplace',

  addProseMirrorPlugins() {
    return [
      new Plugin<FindReplaceState>({
        key: FIND_REPLACE_PLUGIN_KEY,
        state: {
          init(): FindReplaceState {
            return {
              query: '',
              caseSensitive: false,
              activeIndex: 0,
              matches: [],
            };
          },
          apply(tr, prev, _oldState, newState): FindReplaceState {
            const meta = tr.getMeta(FIND_REPLACE_META) as
              | Partial<Pick<FindReplaceState, 'query' | 'caseSensitive' | 'activeIndex'>>
              | undefined;

            const nextQuery = meta?.query !== undefined ? meta.query : prev.query;
            const nextCase =
              meta?.caseSensitive !== undefined
                ? meta.caseSensitive
                : prev.caseSensitive;

            if (!meta && !tr.docChanged) {
              return prev;
            }

            const matches = nextQuery
              ? collectTextMatchRangesInDoc(newState.doc, nextQuery, nextCase)
              : [];
            const requestedIdx =
              meta?.activeIndex !== undefined
                ? meta.activeIndex
                : meta?.query !== undefined && meta.query !== prev.query
                  ? 0
                  : prev.activeIndex;

            return {
              query: nextQuery,
              caseSensitive: nextCase,
              activeIndex: clampActiveIndex(requestedIdx, matches.length),
              matches,
            };
          },
        },
        props: {
          decorations(state) {
            const pluginState = FIND_REPLACE_PLUGIN_KEY.getState(state);
            if (!pluginState || pluginState.matches.length === 0) {
              return DecorationSet.empty;
            }
            const decorations = pluginState.matches.map((m, idx) =>
              Decoration.inline(m.from, m.to, {
                class:
                  idx === pluginState.activeIndex
                    ? 'bn-find-match bn-find-match-active'
                    : 'bn-find-match',
              }),
            );
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});

export function getFindReplaceState(editor: Editor): FindReplaceState {
  return (
    FIND_REPLACE_PLUGIN_KEY.getState(editor.state) ?? {
      query: '',
      caseSensitive: false,
      activeIndex: 0,
      matches: [],
    }
  );
}

export function updateFindSearch(
  editor: Editor,
  patch: Partial<Pick<FindReplaceState, 'query' | 'caseSensitive' | 'activeIndex'>>,
): void {
  const tr = editor.state.tr.setMeta(FIND_REPLACE_META, patch);
  editor.view.dispatch(tr);
}

export function clearFindHighlights(editor: Editor): void {
  updateFindSearch(editor, {query: '', activeIndex: 0});
}

export function replaceCurrentMatch(
  editor: Editor,
  replacement: string,
): boolean {
  const current = getFindReplaceState(editor);
  if (current.matches.length === 0) return false;
  const idx = clampActiveIndex(current.activeIndex, current.matches.length);
  const target = current.matches[idx];
  if (!target) return false;

  const tr = editor.state.tr.insertText(replacement, target.from, target.to);
  // Move on past the new text, which may itself match ("cat" replaced by "cats")
  const end = target.from + replacement.length;
  const next = collectTextMatchRangesInDoc(
    tr.doc,
    current.query,
    current.caseSensitive,
  ).findIndex((m) => m.from >= end);
  tr.setMeta(FIND_REPLACE_META, {activeIndex: Math.max(0, next)});
  editor.view.dispatch(tr);
  return true;
}

export function replaceAllMatches(
  editor: Editor,
  replacement: string,
): number {
  const current = getFindReplaceState(editor);
  if (current.matches.length === 0) return 0;

  const tr = editor.state.tr;
  // Back to front so positions stay valid; one transaction so one undo reverts it all
  for (let i = current.matches.length - 1; i >= 0; i--) {
    const m = current.matches[i];
    tr.insertText(replacement, m.from, m.to);
  }
  tr.setMeta(FIND_REPLACE_META, {activeIndex: 0});
  editor.view.dispatch(tr);
  return current.matches.length;
}
