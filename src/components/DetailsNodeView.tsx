import {NodeViewContent, NodeViewWrapper, type NodeViewProps} from '@tiptap/react';
import {ChevronRight} from 'lucide-react';

export function DetailsNodeView({node, updateAttributes}: NodeViewProps) {
  const isOpen = node.attrs.open !== false;

  const handleToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    updateAttributes({open: !isOpen});
  };

  return (
    <NodeViewWrapper
      as="div"
      data-details-wrapper=""
      data-open={isOpen ? 'true' : 'false'}
      className="ln-details"
    >
      <button
        type="button"
        contentEditable={false}
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleToggle}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Collapse section' : 'Expand section'}
        title={isOpen ? 'Collapse section' : 'Expand section'}
        data-testid="details-toggle-btn"
        className="ln-details-toggle"
      >
        <ChevronRight
          className={`w-4 h-4 transition-transform duration-150 ${
            isOpen ? 'rotate-90' : ''
          }`}
          aria-hidden="true"
        />
      </button>
      <NodeViewContent className="ln-details-inner" />
    </NodeViewWrapper>
  );
}
