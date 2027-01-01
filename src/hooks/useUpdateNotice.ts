import {useEffect, useState} from 'react';
import type {UpdateCheckStatus} from '../utils/pwaUpdateUtils';

const VISIBLE_MS = 3500;
const FADE_MS = 250;

/** Shows the result of an update check for a few seconds, then dismisses it. */
export function useUpdateNotice(
  status: UpdateCheckStatus,
  message: string | null,
  onDismiss: () => void,
) {
  const [fading, setFading] = useState(false);
  const visible =
    Boolean(message) &&
    (status === 'offline' || status === 'up-to-date' || status === 'error');

  useEffect(() => {
    setFading(false);
    if (!visible) return;
    const fadeTimer = setTimeout(() => setFading(true), VISIBLE_MS);
    const dismissTimer = setTimeout(onDismiss, VISIBLE_MS + FADE_MS);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(dismissTimer);
    };
  }, [visible, message, status, onDismiss]);

  return {visible, fading};
}
