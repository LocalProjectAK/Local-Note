import {useEffect} from 'react';

const ACTIVITY_EVENTS = [
  'mousemove',
  'mousedown',
  'keydown',
  'touchstart',
  'scroll',
] as const;

/** Calls `onLock` after `minutes` without user activity. */
export function useAutoLock(
  active: boolean,
  minutes: number,
  onLock: () => Promise<void>,
) {
  useEffect(() => {
    if (!active || minutes <= 0) return;
    const timeoutMs = minutes * 60 * 1000;
    let timer: ReturnType<typeof setTimeout>;

    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void onLock(), timeoutMs);
    };

    resetTimer();
    for (const ev of ACTIVITY_EVENTS) {
      window.addEventListener(ev, resetTimer, {passive: true});
    }
    return () => {
      clearTimeout(timer);
      for (const ev of ACTIVITY_EVENTS) {
        window.removeEventListener(ev, resetTimer);
      }
    };
  }, [active, minutes, onLock]);
}
