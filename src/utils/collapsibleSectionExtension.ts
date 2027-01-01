import {Node, mergeAttributes} from '@tiptap/core';
import {ReactNodeViewRenderer} from '@tiptap/react';
import {DetailsNodeView} from '../components/DetailsNodeView';

export const DetailsSummary = Node.create({
  name: 'detailsSummary',
  content: 'inline*',
  defining: true,
  isolating: false,

  parseHTML() {
    return [
      {
        tag: 'summary',
      },
    ];
  },

  renderHTML({HTMLAttributes}) {
    return [
      'summary',
      mergeAttributes(HTMLAttributes, {
        class: 'ln-details-summary',
      }),
      0,
    ];
  },

  addKeyboardShortcuts() {
    return {
      Enter: ({editor}) => {
        const {$from} = editor.state.selection;
        if ($from.parent.type.name !== 'detailsSummary') {
          return false;
        }
        // Move cursor straight into the start of the collapsible section body
        const summaryAfterPos = $from.after();
        const targetPos = Math.min(
          summaryAfterPos + 2,
          editor.state.doc.content.size,
        );
        return editor.chain().setTextSelection(targetPos).run();
      },
    };
  },
});

export const DetailsContent = Node.create({
  name: 'detailsContent',
  content: 'block+',
  defining: true,
  isolating: false,

  parseHTML() {
    return [
      {
        tag: 'div[data-details-content]',
      },
    ];
  },

  renderHTML({HTMLAttributes}) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-details-content': '',
        class: 'ln-details-content',
      }),
      0,
    ];
  },
});

export const DetailsBlock = Node.create({
  name: 'detailsBlock',
  group: 'block',
  content: 'detailsSummary detailsContent',
  defining: true,
  isolating: true,
  selectable: false,

  addAttributes() {
    return {
      open: {
        default: true,
        parseHTML: (element) => element.hasAttribute('open'),
        renderHTML: (attributes) => (attributes.open ? {open: ''} : {}),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'details',
      },
    ];
  },

  renderHTML({HTMLAttributes}) {
    return [
      'details',
      mergeAttributes(HTMLAttributes, {
        class: 'ln-details',
      }),
      0,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(DetailsNodeView);
  },
});
