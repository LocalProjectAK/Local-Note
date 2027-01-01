import {useEffect, type Dispatch, type SetStateAction} from 'react';

interface EditorShortcutsOptions {
  enabled: boolean;
  hasNote: boolean;
  isZenMode: boolean;
  dialogOpen: boolean;
  setIsZenMode: Dispatch<SetStateAction<boolean>>;
  onFind: (withReplace: boolean) => void;
}

/** Ctrl/Cmd+Shift+F focus mode, Ctrl/Cmd+F find, Ctrl/Cmd+H replace, Esc leaves focus mode. */
export function useEditorShortcuts({
  enabled,
  hasNote,
  isZenMode,
  dialogOpen,
  setIsZenMode,
  onFind,
}: EditorShortcutsOptions) {
  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();

      if ((e.ctrlKey || e.metaKey) && (key === 'f' || key === 'h')) {
        // Ctrl+Shift+H is the editor's highlight shortcut
        if (!hasNote || (key === 'h' && e.shiftKey)) return;
        if (document.querySelector('[aria-modal="true"]')) return;
        e.preventDefault();
        if (key === 'f' && e.shiftKey) {
          setIsZenMode((prev) => !prev);
        } else {
          onFind(key === 'h');
        }
        return;
      }

      if (e.key === 'Escape' && isZenMode) {
        // Esc closes an open dialog or menu first
        if (
          dialogOpen ||
          document.querySelector('[role="dialog"], [role="menu"]')
        ) {
          return;
        }
        e.preventDefault();
        setIsZenMode(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, hasNote, isZenMode, dialogOpen, setIsZenMode, onFind]);
}
