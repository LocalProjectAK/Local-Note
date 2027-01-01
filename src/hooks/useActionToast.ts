import {useCallback, useEffect, useRef, useState} from 'react';

const VISIBLE_MS = 3500;
const FADE_MS = 250;

export function useActionToast() {
  const [message, setMessage] = useState<string | null>(null);
  const [fading, setFading] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const clearToast = useCallback(() => {
    clearTimeout(timerRef.current);
    setFading(false);
    setMessage(null);
  }, []);

  const showToast = useCallback(
    (next: string) => {
      clearTimeout(timerRef.current);
      setFading(false);
      setMessage(next);
      timerRef.current = setTimeout(() => {
        setFading(true);
        timerRef.current = setTimeout(clearToast, FADE_MS);
      }, VISIBLE_MS);
    },
    [clearToast],
  );

  useEffect(() => () => clearTimeout(timerRef.current), []);

  return {message, fading, showToast, clearToast};
}
