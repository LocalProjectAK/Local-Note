import {useEffect, useRef} from 'react';

const openDialogs: object[] = [];

/** Calls `onEscape` on Esc. With dialogs on top of each other, only the last one reacts. */
export function useEscapeKey(active: boolean, onEscape: () => void) {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!active) return;
    const dialog = {};
    openDialogs.push(dialog);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || openDialogs.at(-1) !== dialog) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onEscapeRef.current();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      openDialogs.splice(openDialogs.indexOf(dialog), 1);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [active]);
}
