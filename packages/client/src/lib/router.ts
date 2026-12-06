import { useEffect, useState } from 'react';

const subs = new Set<(p: string) => void>();
export function navigate(to: string, replace = false) {
  if (replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  subs.forEach((f) => f(to));
  window.scrollTo(0, 0);
}
export function usePath(): string {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    window.addEventListener('popstate', on);
    subs.add(setPath);
    return () => {
      window.removeEventListener('popstate', on);
      subs.delete(setPath);
    };
  }, []);
  return path;
}
