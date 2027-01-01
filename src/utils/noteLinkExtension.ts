import {Node, mergeAttributes} from '@tiptap/core';
import {ReactNodeViewRenderer} from '@tiptap/react';
import {NoteLinkNodeView} from '../components/NoteLinkNodeView';

export interface NoteLinkTargetInfo {
  title: string;
  exists: boolean;
  trashed: boolean;
}

export interface NoteLinkOptions {
  onOpenNoteLink?: (noteId: string) => void;
  getNoteInfo?: (noteId: string) => NoteLinkTargetInfo | null;
}

export const NoteLink = Node.create<NoteLinkOptions>({
  name: 'noteLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,

  addOptions() {
    return {
      onOpenNoteLink: undefined,
      getNoteInfo: undefined,
    };
  },

  addAttributes() {
    return {
      noteId: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-note-link-id') || '',
        renderHTML: (attributes) => ({
          'data-note-link-id': String(attributes.noteId ?? ''),
        }),
      },
      label: {
        default: '',
        parseHTML: (element) =>
          element.getAttribute('data-note-link-label') ||
          element.textContent?.trim() ||
          'Untitled Note',
        renderHTML: (attributes) => ({
          'data-note-link-label': String(attributes.label ?? ''),
        }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-note-link-id]',
      },
    ];
  },

  renderHTML({HTMLAttributes}) {
    const label = String(
      HTMLAttributes['data-note-link-label'] || 'Untitled Note',
    );
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        class: 'ln-note-link',
      }),
      label,
    ];
  },

  renderText({node}) {
    return String(node.attrs.label || '');
  },

  addNodeView() {
    return ReactNodeViewRenderer(NoteLinkNodeView);
  },
});
