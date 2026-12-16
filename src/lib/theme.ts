export type ThemePref = 'dark' | 'light' | 'system';
const KEY = 'tt-theme';

export function getThemePref(): ThemePref {
  return (localStorage.getItem(KEY) as ThemePref | null) ?? 'dark';
}

export function setThemePref(p: ThemePref) {
  localStorage.setItem(KEY, p);
  applyTheme();
}

export function applyTheme() {
  const p = getThemePref();
  const dark = p === 'dark' || (p === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1220' : '#f8fafc');
}
