import {Node, mergeAttributes} from '@tiptap/core';
import {ReactNodeViewRenderer} from '@tiptap/react';
import {MathEquationNodeView} from '../components/MathEquationNodeView';
import type {MathEquationDisplay} from './mathEquationUtils';

export interface MathEquationEditPayload {
  pos: number;
  latex: string;
  display: MathEquationDisplay;
  fallback: string;
}

export interface MathEquationOptions {
  onEditEquation?: (payload: MathEquationEditPayload) => void;
}

export const MathEquation = Node.create<MathEquationOptions>({
  name: 'mathEquation',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,

  addOptions() {
    return {
      onEditEquation: undefined,
    };
  },

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-latex') || '',
        renderHTML: (attributes) => ({
          'data-latex': String(attributes.latex ?? ''),
        }),
      },
      display: {
        default: 'inline' as MathEquationDisplay,
        parseHTML: (element) =>
          element.getAttribute('data-display') === 'block' ? 'block' : 'inline',
        renderHTML: (attributes) => ({
          'data-display':
            attributes.display === 'block' ? 'block' : 'inline',
        }),
      },
      fallback: {
        default: '',
        parseHTML: (element) =>
          element.getAttribute('data-fallback') || element.textContent || '',
        renderHTML: (attributes) => ({
          'data-fallback': String(attributes.fallback ?? ''),
        }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-math-equation]',
      },
      {
        tag: 'div[data-math-equation]',
      },
    ];
  },

  renderHTML({HTMLAttributes}) {
    const display: MathEquationDisplay =
      HTMLAttributes['data-display'] === 'block' ? 'block' : 'inline';
    const fallback = String(HTMLAttributes['data-fallback'] ?? '');
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-math-equation': 'true',
        class:
          display === 'block'
            ? 'ln-math-equation ln-math-block'
            : 'ln-math-equation',
      }),
      fallback,
    ];
  },

  renderText({node}) {
    return String(node.attrs.fallback || node.attrs.latex || '');
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathEquationNodeView);
  },
});
