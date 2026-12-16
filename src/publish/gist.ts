import type { PublicSnapshot } from '../domain/snapshot';
import type { PublishProvider, SnapshotLoader } from './types';

/**
 * Publication gratuite via un Gist GitHub « secret » (non listé, lisible par lien).
 * Le jeton GitHub (droit « gist » uniquement) reste sur l'appareil de l'administrateur.
 */
const KEY = 'tt-publish-gist';
const FILE = 'tournois-tt.json';

export interface GistSettings {
  token: string;
  gistId?: string;
  owner?: string;
}

export function getGistSettings(): GistSettings {
  try {
    return { token: '', ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<GistSettings>) };
  } catch {
    return { token: '' };
  }
}

export function setGistSettings(s: GistSettings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export const gistProvider: PublishProvider = {
  id: 'gist',
  label: 'GitHub Gist',
  isConfigured: () => !!getGistSettings().token,
  async publish(snapshot: PublicSnapshot) {
    const s = getGistSettings();
    if (!s.token) throw new Error('Jeton GitHub manquant.');
    const body = JSON.stringify({
      description: `Tournois TT – ${snapshot.clubName}`,
      public: false,
      files: { [FILE]: { content: JSON.stringify(snapshot) } },
    });
    const headers = { Authorization: `Bearer ${s.token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
    let res = s.gistId ? await fetch(`https://api.github.com/gists/${s.gistId}`, { method: 'PATCH', headers, body }) : null;
    if (!res || res.status === 404) res = await fetch('https://api.github.com/gists', { method: 'POST', headers, body });
    if (res.status === 401) throw new Error('Jeton GitHub refusé (vérifiez le droit « gist »).');
    if (!res.ok) throw new Error(`Publication impossible (erreur ${res.status}).`);
    const json = (await res.json()) as { id: string; owner?: { login: string } };
    const next = { ...s, gistId: json.id, owner: json.owner?.login ?? s.owner };
    setGistSettings(next);
    return { query: `g=${encodeURIComponent(`${next.owner}/${json.id}`)}` };
  },
};

const SAFE = /^[A-Za-z0-9-]+\/[a-f0-9]+$/;

export const gistLoader: SnapshotLoader = (params) => {
  const g = params.get('g');
  if (!g || !SAFE.test(g)) return null;
  return fetch(`https://gist.githubusercontent.com/${g}/raw/${FILE}?t=${Date.now()}`, { cache: 'no-store' }).then((r) => {
    if (!r.ok) throw new Error(`Données introuvables (${r.status}).`);
    return r.json();
  });
};

/** Variante « fichier JSON statique » (ex. hébergé sur GitHub Pages) : ?url=https://… */
export const urlLoader: SnapshotLoader = (params) => {
  const u = params.get('url');
  if (!u) return null;
  let parsed: URL;
  try {
    parsed = new URL(u);
  } catch {
    return Promise.reject(new Error('Lien invalide.'));
  }
  if (parsed.protocol !== 'https:') return Promise.reject(new Error('Seuls les liens https sont acceptés.'));
  return fetch(parsed.toString(), { cache: 'no-store' }).then((r) => {
    if (!r.ok) throw new Error(`Données introuvables (${r.status}).`);
    return r.json();
  });
};

export function loadSnapshotFrom(params: URLSearchParams): Promise<unknown> | null {
  return gistLoader(params) ?? urlLoader(params);
}
