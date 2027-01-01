import {NodeViewWrapper, type NodeViewProps} from '@tiptap/react';
import {Link2} from 'lucide-react';
import type {NoteLinkOptions} from '../utils/noteLinkExtension';

export function NoteLinkNodeView({node, extension, selected}: NodeViewProps) {
  const noteId = String(node.attrs.noteId ?? '');
  const storedLabel = String(node.attrs.label || 'Untitled Note');
  const opts = extension.options as NoteLinkOptions;
  const info = noteId ? opts.getNoteInfo?.(noteId) ?? null : null;
  const displayTitle = info?.title || storedLabel || 'Untitled Note';
  const isMissing = info !== null && (!info.exists || info.trashed);

  const handleClick = (e: React.MouseEvent<HTMLSpanElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!noteId) return;
    opts.onOpenNoteLink?.(noteId);
  };

  return (
    <NodeViewWrapper
      as="span"
      contentEditable={false}
      data-note-link-id={noteId}
      data-note-link-label={displayTitle}
      role="link"
      tabIndex={0}
      title={
        isMissing
          ? `${displayTitle} (in Trash or deleted)`
          : `Open note: ${displayTitle}`
      }
      onClick={handleClick}
      onKeyDown={(e: React.KeyboardEvent<HTMLSpanElement>) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          if (noteId) opts.onOpenNoteLink?.(noteId);
        }
      }}
      className={`ln-note-link ${isMissing ? 'ln-note-link-missing' : ''} ${
        selected ? 'ln-note-link-selected' : ''
      }`.trim()}
    >
      <Link2 className="w-3 h-3 shrink-0 opacity-80" aria-hidden="true" />
      <span className="truncate max-w-[16rem]">{displayTitle}</span>
    </NodeViewWrapper>
  );
}
