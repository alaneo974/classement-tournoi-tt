import type { OddPolicy } from './types';

/**
 * Structure statique d'un tableau. Les participants sont désignés par des « sources » :
 * tête de série n°k, vainqueur/perdant d'un match, ou exemption.
 * Le tableau à classement intégral fait rejouer les perdants de chaque tour pour
 * attribuer une place unique à chacun (3e place, places 5 à 8, etc.).
 */
export type Src = { t: 'seed'; seed: number } | { t: 'win'; m: string } | { t: 'lose'; m: string } | { t: 'bye' };

export interface BNode {
  id: string;
  a: Src;
  b: Src;
  kind: 'prelim' | 'bracket';
  /** profondeur (1 = premier tour joué) : sert à l'ordre de jeu */
  depth: number;
  /** plage de places structurelles en jeu */
  lo: number;
  hi: number;
  /** taille du (sous-)tableau dans lequel se joue le match */
  size: number;
  /** tableau principal (vers la 1re place) */
  main: boolean;
}

export interface Placement {
  src: Src;
  lo: number;
  hi: number;
}

export interface BracketPlan {
  n: number;
  nodes: BNode[];
  placements: Placement[];
  /** paires de têtes de série qui se rencontrent dès leur premier match */
  firstPairs: [number, number][];
}

const isPow2 = (n: number) => n > 0 && (n & (n - 1)) === 0;
const pow2Floor = (n: number) => 2 ** Math.floor(Math.log2(n));

/** Placement standard des têtes de série : 1 et 2 dans des moitiés opposées, etc. ([1, 8, 4, 5, 2, 7, 3, 6] pour 8). */
export function seedPositions(size: number): number[] {
  let list = [1];
  while (list.length < size) {
    const s = list.length * 2;
    list = list.flatMap((x) => [x, s + 1 - x]);
  }
  return list;
}

/** Choix entre barrages (matchs préliminaires) et exemptions pour n joueurs non puissance de 2. */
export function prefersBarrage(n: number, policy: OddPolicy): boolean {
  if (isPow2(n)) return false;
  if (policy === 'barrage') return true;
  if (policy === 'byes') return false;
  const low = pow2Floor(n);
  return n - low <= low * 2 - n;
}

export function buildBracket(n: number, integral: boolean, policy: OddPolicy): BracketPlan {
  const nodes: BNode[] = [];
  const placements: Placement[] = [];
  const firstPairs: [number, number][] = [];

  const add = (node: BNode) => {
    nodes.push(node);
    if (node.a.t === 'seed' && node.b.t === 'seed') firstPairs.push([node.a.seed, node.b.seed]);
    return node.id;
  };

  /** classement d'entrées déjà positionnées (taille puissance de 2) */
  const arranged = (slots: Src[], lo: number, path: string, depth: number, main: boolean) => {
    const S = slots.length;
    if (S === 1) {
      placements.push({ src: slots[0], lo, hi: lo });
      return;
    }
    const winners: Src[] = [];
    const losers: Src[] = [];
    for (let i = 0; i < S / 2; i++) {
      const id = add({ id: `${path}.${i}`, a: slots[2 * i], b: slots[2 * i + 1], kind: 'bracket', depth, lo, hi: lo + S - 1, size: S, main });
      winners.push({ t: 'win', m: id });
      losers.push({ t: 'lose', m: id });
    }
    arranged(winners, lo, `${path}W`, depth + 1, main);
    if (integral) arranged(losers, lo + S / 2, `${path}L`, depth + 1, false);
    else for (const l of losers) placements.push({ src: l, lo: lo + S / 2, hi: lo + S - 1 });
  };

  /** classement de m entrées triées par force (m quelconque) */
  const place = (entries: Src[], lo: number, path: string, depth: number, main: boolean) => {
    const m = entries.length;
    if (m === 0) return;
    if (m === 1) {
      placements.push({ src: entries[0], lo, hi: lo });
      return;
    }
    if (!isPow2(m) && prefersBarrage(m, policy)) {
      const P = pow2Floor(m);
      const x = m - P;
      const next: Src[] = entries.slice(0, P - x);
      const losers: Src[] = [];
      for (let j = 0; j < x; j++) {
        const id = add({ id: `${path}B.${j}`, a: entries[P - x + j], b: entries[m - 1 - j], kind: 'prelim', depth, lo, hi: lo + m - 1, size: m, main });
        next.push({ t: 'win', m: id });
        losers.push({ t: 'lose', m: id });
      }
      place(next, lo, `${path}`, depth + 1, main);
      if (integral) place(losers, lo + P, `${path}BL`, depth + 1, false);
      else for (const l of losers) placements.push({ src: l, lo: lo + P, hi: lo + m - 1 });
      return;
    }
    const S = isPow2(m) ? m : pow2Floor(m) * 2;
    const padded: Src[] = Array.from({ length: S }, (_, i) => entries[i] ?? { t: 'bye' });
    arranged(
      seedPositions(S).map((s) => padded[s - 1]),
      lo,
      path,
      depth,
      main,
    );
  };

  place(
    Array.from({ length: n }, (_, i) => ({ t: 'seed', seed: i + 1 }) as Src),
    1,
    'T',
    1,
    true,
  );
  return { n, nodes, placements, firstPairs };
}

/** Sources qui sont statiquement des exemptions (connues sans aucun résultat). */
export function staticByes(plan: BracketPlan): (src: Src) => boolean {
  const byId = new Map(plan.nodes.map((n) => [n.id, n]));
  const memo = new Map<string, boolean>();
  const isBye = (src: Src): boolean => {
    if (src.t === 'bye') return true;
    if (src.t === 'seed') return false;
    const key = `${src.t}:${src.m}`;
    if (memo.has(key)) return memo.get(key)!;
    const node = byId.get(src.m)!;
    const a = isBye(node.a);
    const b = isBye(node.b);
    const v = src.t === 'win' ? a && b : a || b;
    memo.set(key, v);
    return v;
  };
  return isBye;
}

/**
 * Convertit les places structurelles (avec exemptions) en places réelles 1..n.
 * Renvoie une fonction : plage structurelle d'un placement → plage réelle.
 */
export function compressPlaces(plan: BracketPlan): Map<Placement, { lo: number; hi: number }> {
  const isBye = staticByes(plan);
  const groups = new Map<string, Placement[]>();
  for (const p of plan.placements) {
    const k = `${p.lo}-${p.hi}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(p);
  }
  const keys = [...groups.keys()].sort((x, y) => Number(x.split('-')[0]) - Number(y.split('-')[0]));
  const out = new Map<Placement, { lo: number; hi: number }>();
  let rank = 0;
  for (const k of keys) {
    const real = groups.get(k)!.filter((p) => !isBye(p.src));
    for (const p of real) out.set(p, { lo: rank + 1, hi: rank + real.length });
    rank += real.length;
  }
  return out;
}

const ROUND_NAMES: Record<number, string> = { 2: 'Finale', 4: 'Demi-finale', 8: 'Quart de finale', 16: '8e de finale', 32: '16e de finale', 64: '32e de finale' };

/** Libellé lisible d'un match, à partir des places réelles en jeu. */
export function nodeLabel(node: BNode, realLo: number, realHi: number): string {
  if (node.kind === 'prelim') return node.main ? 'Barrage' : `Barrage places ${realLo}-${realHi}`;
  if (node.main) return ROUND_NAMES[node.size] ?? `Tour de ${node.size}`;
  if (realHi - realLo === 1) return realLo === 3 ? 'Match pour la 3e place' : `Places ${realLo}-${realHi}`;
  return `Places ${realLo} à ${realHi}`;
}
