import {useEffect} from 'react';

const ACTIVITY_EVENTS = [
  'mousemove',
  'mousedown',
  'keydown',
  'touchstart',
  'scroll',
  'visibilitychange',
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
    let lastActivity = Date.now();

    const resetTimer = () => {
      clearTimeout(timer);
      // Timers stop while the computer sleeps, so the time may already be up
      if (Date.now() - lastActivity >= timeoutMs) void onLock();
      lastActivity = Date.now();
      timer = setTimeout(() => void onLock(), timeoutMs);
    };

    resetTimer();
    for (const ev of ACTIVITY_EVENTS) {
      // Scrolling inside a panel does not bubble, hence capture
      window.addEventListener(ev, resetTimer, {passive: true, capture: true});
    }
    return () => {
      clearTimeout(timer);
      for (const ev of ACTIVITY_EVENTS) {
        window.removeEventListener(ev, resetTimer, {capture: true});
      }
    };
  }, [active, minutes, onLock]);
}
