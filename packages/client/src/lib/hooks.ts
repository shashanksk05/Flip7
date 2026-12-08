import { useEffect, useState } from 'react';
import { isMuted, onMuted } from './sound';

/** Re-render periodically; returns the current server-adjusted time. */
export function useNow(offset: number, everyMs = 250) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + offset), everyMs);
    return () => clearInterval(t);
  }, [offset, everyMs]);
  return now;
}

export function useMuted() {
  const [m, setM] = useState(isMuted());
  useEffect(() => {
    const off = onMuted(setM);
    return () => {
      off();
    };
  }, []);
  return m;
}

/** True on narrow screens (phones). */
export function useNarrow(px = 640) {
  const q = `(max-width: ${px - 1}px)`;
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}
