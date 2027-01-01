import type {Note} from '../types/notebook';
import {
  buildPlainTextExport,
  escapeHtml,
  sanitizeHtmlForPreview,
} from './exportUtils';

/** Copies a note as rich text, or as plain text where the browser only allows that. */
export async function copyNoteToClipboard(
  note: Note,
  notebookName?: string,
): Promise<boolean> {
  const title = note.title.trim() || 'Untitled Note';
  const safeBodyHtml = sanitizeHtmlForPreview(note.contentHtml || '');
  const htmlPayload = `<h1>${escapeHtml(title)}</h1>${safeBodyHtml}`;
  const plainPayload = buildPlainTextExport(
    [
      {
        title,
        notebookName,
        updatedAt: note.updatedAt,
        contentHtml: note.contentHtml || '',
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
      return true;
    }
  } catch {
    // Fall through to plain-text clipboard write
  }

  try {
    await navigator.clipboard.writeText(plainPayload);
    return true;
  } catch {
    return false;
  }
}
