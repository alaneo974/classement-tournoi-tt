import { orient, winnerOf } from './match';
import { shuffle } from './rng';
import type { MatchResult, PlayerId, PoolRow, PoolTie } from './types';

export const POOL_MIN = 3;
export const POOL_MAX = 6;

/** Tailles de poules équilibrées (écart ≤ 1, les plus grandes d'abord) pour k poules. */
export function sizesFor(n: number, k: number): number[] {
  const base = Math.floor(n / k);
  const rem = n % k;
  return Array.from({ length: k }, (_, i) => base + (i < rem ? 1 : 0));
}

/**
 * Meilleure répartition automatique : poules de 3 à 6, tailles équilibrées, en préférant
 * des poules de 3-4 joueurs, puis le moins de poules possible (plus de matchs par joueur).
 */
export function poolSizes(n: number, poolCount?: number): number[] {
  if (n <= 0) return [];
  if (poolCount && poolCount >= 1 && poolCount <= n) return sizesFor(n, poolCount);
  if (n < POOL_MIN) return [n];
  let best: { sizes: number[]; score: number } | null = null;
  for (let k = 1; k <= Math.floor(n / POOL_MIN); k++) {
    const sizes = sizesFor(n, k);
    if (sizes.some((s) => s < POOL_MIN || s > POOL_MAX)) continue;
    const big = sizes.filter((s) => s > 4).reduce((acc, s) => acc + (s - 4), 0);
    const score = big * 100 + k;
    if (!best || score < best.score) best = { sizes, score };
  }
  return best ? best.sizes : sizesFor(n, Math.ceil(n / POOL_MAX));
}

/** Nombres de poules possibles (tailles 3 à 6) pour proposer un choix manuel. */
export function possiblePoolCounts(n: number): number[] {
  const out: number[] = [];
  for (let k = 1; k <= Math.floor(n / 2); k++) {
    const s = sizesFor(n, k);
    if (s.every((x) => x >= POOL_MIN && x <= POOL_MAX)) out.push(k);
  }
  return out.length ? out : [1];
}

/**
 * Tirage en serpentin : joueurs triés par tête de série (1 = meilleur),
 * ligne 1 de gauche à droite, ligne 2 de droite à gauche, etc.
 */
export function snakeDraw(players: PlayerId[], sizes: number[]): PlayerId[][] {
  const pools: PlayerId[][] = sizes.map(() => []);
  let i = 0;
  const maxSize = Math.max(0, ...sizes);
  for (let row = 0; row < maxSize && i < players.length; row++) {
    const order = sizes.map((_, p) => p);
    if (row % 2 === 1) order.reverse();
    for (const p of order) {
      if (pools[p].length < sizes[p] && i < players.length) pools[p].push(players[i++]);
    }
  }
  return pools;
}

export function randomDraw(players: PlayerId[], sizes: number[], rand: () => number = Math.random): PlayerId[][] {
  return snakeDraw(shuffle(players, rand), sizes);
}

/** Ordre des matchs d'une poule (méthode du cercle : chacun se repose régulièrement). */
export function roundRobinPairs(n: number): [number, number][] {
  const idx = Array.from({ length: n % 2 ? n + 1 : n }, (_, i) => i);
  const m = idx.length;
  const out: [number, number][] = [];
  for (let r = 0; r < m - 1; r++) {
    for (let i = 0; i < m / 2; i++) {
      const x = idx[i];
      const y = idx[m - 1 - i];
      if (x < n && y < n) out.push(x < y ? [x, y] : [y, x]);
    }
    idx.splice(1, 0, idx.pop()!);
  }
  return out;
}

export const poolMatchId = (a: PlayerId, b: PlayerId) => (a < b ? `pm:${a}|${b}` : `pm:${b}|${a}`);
export const poolBarrageId = (pool: number, a: PlayerId, b: PlayerId) => (a < b ? `pb:${pool}:${a}|${b}` : `pb:${pool}:${b}|${a}`);
export const tieKey = (pool: number, players: PlayerId[]) => `pool${pool}:${[...players].sort().join('|')}`;

interface Stats {
  wins: number;
  losses: number;
  played: number;
  sf: number;
  sa: number;
  pf: number;
  pa: number;
  /** tous les matchs ont un détail de points */
  detailed: boolean;
}

function statsOf(players: PlayerId[], results: MatchResult[]): Map<PlayerId, Stats> {
  const m = new Map<PlayerId, Stats>(players.map((p) => [p, { wins: 0, losses: 0, played: 0, sf: 0, sa: 0, pf: 0, pa: 0, detailed: true }]));
  for (const r of results) {
    const sa = m.get(r.a);
    const sb = m.get(r.b);
    if (!sa || !sb) continue;
    const w = winnerOf(r);
    for (const [s, me, fs, fa] of [
      [sa, r.a, r.setsA, r.setsB],
      [sb, r.b, r.setsB, r.setsA],
    ] as const) {
      s.played++;
      if (w === me) s.wins++;
      else s.losses++;
      s.sf += fs;
      s.sa += fa;
      if (r.sets && r.sets.length) {
        for (const set of r.sets) {
          s.pf += me === r.a ? set.a : set.b;
          s.pa += me === r.a ? set.b : set.a;
        }
      } else s.detailed = false;
    }
  }
  return m;
}

type Criterion = (players: PlayerId[]) => Map<PlayerId, number> | null;

/** Partitionne un groupe selon une valeur (décroissante). */
function partition(players: PlayerId[], value: Map<PlayerId, number>): PlayerId[][] {
  const sorted = [...players].sort((x, y) => value.get(y)! - value.get(x)!);
  const groups: PlayerId[][] = [];
  for (const p of sorted) {
    const last = groups[groups.length - 1];
    if (last && value.get(last[0]) === value.get(p)) last.push(p);
    else groups.push([p]);
  }
  return groups;
}

export interface PoolRanking {
  order: PlayerId[];
  /** égalités qu'aucun critère sportif ne départage (encore) */
  unresolved: PlayerId[][];
  stats: Map<PlayerId, Stats>;
}

/**
 * Classement d'une poule selon la règle demandée :
 * 1) victoires, 2) différence de manches, 3) différence de points (si le détail des manches est connu),
 * 4) confrontation directe entre les ex æquo (victoires, manches, points entre eux),
 * puis barrage / tirage au sort (fournis par `decide`).
 */
export function rankPool(
  players: PlayerId[],
  results: MatchResult[],
  decide: (tied: PlayerId[]) => PlayerId[] | null = () => null,
): PoolRanking {
  const all = statsOf(players, results);
  const unresolved: PlayerId[][] = [];

  const overall = (f: (s: Stats) => number): Criterion => (ps) => new Map(ps.map((p) => [p, f(all.get(p)!)]));
  const allDetailed = (ps: PlayerId[]) => ps.every((p) => all.get(p)!.detailed);
  const h2h = (f: (s: Stats) => number, needDetail = false): Criterion => (ps) => {
    const set = new Set(ps);
    const sub = statsOf(ps, results.filter((r) => set.has(r.a) && set.has(r.b)));
    if (needDetail && ps.some((p) => !sub.get(p)!.detailed)) return null;
    return new Map(ps.map((p) => [p, f(sub.get(p)!)]));
  };
  const criteria: Criterion[] = [
    overall((s) => s.sf - s.sa),
    (ps) => (allDetailed(ps) ? overall((s) => s.pf - s.pa)(ps) : null),
    h2h((s) => s.wins),
    h2h((s) => s.sf - s.sa),
    h2h((s) => s.pf - s.pa, true),
  ];

  const resolve = (group: PlayerId[], from = 0): PlayerId[] => {
    if (group.length <= 1) return group;
    for (let c = from; c < criteria.length; c++) {
      const values = criteria[c](group);
      if (!values) continue;
      const parts = partition(group, values);
      if (parts.length > 1) return parts.flatMap((g) => resolve(g, 0));
    }
    const decided = decide(group);
    if (decided && decided.length === group.length && decided.every((p) => group.includes(p))) return decided;
    unresolved.push(group);
    return group;
  };

  const byWins = partition(players, new Map(players.map((p) => [p, all.get(p)!.wins])));
  const order = byWins.flatMap((g) => resolve(g));
  return { order, unresolved, stats: all };
}

export function poolRows(order: PlayerId[], stats: ReturnType<typeof statsOf>, withdrawn: Record<PlayerId, number>): PoolRow[] {
  return order.map((id, i) => {
    const s = stats.get(id)!;
    return { id, rank: i + 1, played: s.played, wins: s.wins, losses: s.losses, setsFor: s.sf, setsAgainst: s.sa, pointsFor: s.pf, pointsAgainst: s.pa, withdrawn: id in withdrawn };
  });
}

export function tieRemedy(pool: number, players: PlayerId[]): PoolTie {
  return players.length === 2
    ? { key: tieKey(pool, players), players, remedy: 'barrage', barrageMatchId: poolBarrageId(pool, players[0], players[1]) }
    : { key: tieKey(pool, players), players, remedy: 'draw' };
}

export { orient };
