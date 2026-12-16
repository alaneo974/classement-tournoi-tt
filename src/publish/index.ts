export * from './types';
export * from './gist';

/** URL publique de consultation pour un paramètre donné. */
export function publicUrl(query: string): string {
  const base = `${window.location.origin}${import.meta.env.BASE_URL}`;
  return `${base}#/public?${query}`;
}
