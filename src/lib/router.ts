import { useSyncExternalStore } from 'react';

/** Routeur minimal basé sur le hash (compatible GitHub Pages et hors ligne). */
export interface Route {
  path: string;
  segments: string[];
  query: URLSearchParams;
}

function parse(): Route {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [p, q = ''] = raw.split('?');
  const path = p.startsWith('/') ? p : `/${p}`;
  return { path, segments: path.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(q) };
}

let current = typeof window !== 'undefined' ? parse() : { path: '/', segments: [], query: new URLSearchParams() };
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    current = parse();
    listeners.forEach((l) => l());
    window.scrollTo(0, 0);
  });
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}

export function navigate(to: string, replace = false) {
  const hash = `#${to}`;
  if (replace) window.location.replace(hash);
  else window.location.hash = to;
}

export function href(to: string) {
  return `#${to}`;
}
