import {useEffect, useRef, type RefObject} from 'react';
import {getSecurityMeta, isLibraryStale, readLibrary} from '../db/storage';
import type {Note, Notebook} from '../types/notebook';

// One shared channel, because a second one in this window would hear our own messages
const vaultChannel =
  typeof BroadcastChannel === 'undefined'
    ? null
    : new BroadcastChannel('localnote-vault');

/** Tells other open windows that the passphrase was set, changed or removed. */
export function announceVaultChange(): void {
  vaultChannel?.postMessage('changed');
}

interface OtherWindowSyncOptions {
  /** False while notes are loading or locked. */
  active: boolean;
  vaultSalt: string;
  notes: Note[];
  notebooks: Notebook[];
  vaultKeyRef: RefObject<CryptoKey | null>;
  flushPendingSaves: () => Promise<boolean>;
  cancelPendingSave: (noteId: string) => void;
  onLibraryChanged: (notebooks: Notebook[], notes: Note[]) => void;
}

/**
 * Local Note can be open twice, for example in a tab and as the installed app.
 * Each window keeps all notes in memory, so without this the one used last
 * silently overwrites what was written in the other.
 */
export function useOtherWindowSync(options: OtherWindowSyncOptions) {
  const latestRef = useRef(options);
  latestRef.current = options;

  useEffect(() => {
    // The old key must not be used again: notes saved with it could not be opened
    const startOver = () => {
      const {notes, cancelPendingSave} = latestRef.current;
      for (const note of notes) cancelPendingSave(note.id);
      window.location.reload();
    };

    const refresh = async () => {
      const {active, vaultSalt, vaultKeyRef, flushPendingSaves} =
        latestRef.current;
      if (!active || document.visibilityState !== 'visible') return;
      if ((await getSecurityMeta()).salt !== vaultSalt) {
        startOver();
        return;
      }
      if (!(await flushPendingSaves())) return;
      const {notes, notebooks} = latestRef.current;
      if (!(await isLibraryStale(notebooks, notes))) return;
      const library = await readLibrary(vaultKeyRef.current);
      // Anything typed or changed in the meantime wins
      if (latestRef.current.notes !== notes || !latestRef.current.active) return;
      latestRef.current.onLibraryChanged(library.notebooks, library.notes);
    };
    const refreshQuietly = () => void refresh().catch(() => undefined);

    window.addEventListener('focus', refreshQuietly);
    document.addEventListener('visibilitychange', refreshQuietly);
    vaultChannel?.addEventListener('message', startOver);
    return () => {
      window.removeEventListener('focus', refreshQuietly);
      document.removeEventListener('visibilitychange', refreshQuietly);
      vaultChannel?.removeEventListener('message', startOver);
    };
  }, []);
}
