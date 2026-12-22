import {useMemo} from 'react';
import {NodeViewWrapper, type NodeViewProps} from '@tiptap/react';
import {
  renderLatexToHtml,
  type MathEquationDisplay,
} from '../utils/mathEquationUtils';
import type {MathEquationOptions} from '../utils/mathEquationExtension';

export function MathEquationNodeView({
  node,
  getPos,
  editor,
  extension,
  selected,
}: NodeViewProps) {
  const latex = String(node.attrs.latex ?? '');
  const display: MathEquationDisplay =
    node.attrs.display === 'block' ? 'block' : 'inline';
  const fallback = String(node.attrs.fallback ?? '');

  const renderedHtml = useMemo(
    () => renderLatexToHtml(latex, display),
    [latex, display],
  );

  const isEditable = editor.isEditable;

  const handleOpenEdit = () => {
    if (!isEditable) return;
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof pos !== 'number') return;
    const opts = extension.options as MathEquationOptions;
    opts.onEditEquation?.({pos, latex, display, fallback});
  };

  return (
    <NodeViewWrapper
      as="span"
      contentEditable={false}
      data-math-equation="true"
      data-latex={latex}
      data-display={display}
      data-fallback={fallback}
      title={isEditable ? 'Click to edit equation' : fallback || latex}
      onClick={handleOpenEdit}
      className={`ln-math-equation ${
        display === 'block' ? 'ln-math-block' : ''
      } ${isEditable ? 'ln-math-editable' : ''} ${
        selected ? 'ln-math-selected' : ''
      }`.trim()}
    >
      {renderedHtml ? (
        <span dangerouslySetInnerHTML={{__html: renderedHtml}} />
      ) : (
        <span className="text-xs italic text-slate-400">
          {fallback || 'Equation'}
        </span>
      )}
    </NodeViewWrapper>
  );
}
