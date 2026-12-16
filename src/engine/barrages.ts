/**
 * Format « poules + tableau » : qualification selon la taille de chaque poule et barrages croisés.
 *
 * - Poule de 3 ou 4 : le 1er est qualifié d'office, le 2e (H) et le 3e (L) jouent un barrage, le 4e est relégué.
 * - Poule de 5 ou 6 : les 2 premiers sont qualifiés d'office, le 3e (H) et le 4e (L) jouent un barrage,
 *   les 5e et 6e sont relégués.
 * Chaque poule fournit donc exactement 2 barragistes : P poules → P barrages.
 */
import type { PlayerId } from './types';

/** Nombre de qualifiés d'office d'une poule selon sa taille. */
export const directCount = (size: number) => (size >= 5 ? 2 : 1);

/** Rangs (1 = premier) des deux barragistes d'une poule : H (haut) et L (bas). */
export const barrageRanks = (size: number) => ({ h: directCount(size) + 1, l: directCount(size) + 2 });

/** Nombre de relégués directs d'une poule (vont directement dans la partie basse). */
export const relegatedCount = (size: number) => Math.max(0, size - directCount(size) - 2);

export interface BarragePair {
  /** position de force (0 = poule la plus forte) de la poule qui fournit le H */
  h: number;
  /** position de force de la poule qui fournit le L */
  l: number;
}

/**
 * Appariement des barrages entre poules classées par force (0 = la plus forte).
 * - Nombre pair : H(i) contre L(P-1-i) et H(P-1-i) contre L(i) — à 4 poules : H1-L4, H4-L1, H2-L3, H3-L2.
 * - Nombre impair : miroir sur les poules extérieures tant qu'il en reste plus de 3 au centre,
 *   puis rotation sur les 3 poules centrales a, b, c : H_a-L_c, H_b-L_a, H_c-L_b.
 * Deux joueurs d'une même poule ne se rencontrent jamais.
 */
export function barragePairs(P: number): BarragePair[] {
  const out: BarragePair[] = [];
  if (P < 2) return out;
  let lo = 0;
  let hi = P - 1;
  while (hi - lo + 1 >= 2 && hi - lo + 1 !== 3) {
    out.push({ h: lo, l: hi }, { h: hi, l: lo });
    lo++;
    hi--;
  }
  if (hi - lo + 1 === 3) {
    const [a, b, c] = [lo, lo + 1, lo + 2];
    out.push({ h: a, l: c }, { h: b, l: a }, { h: c, l: b });
  }
  return out;
}

/** Ordre de force des poules : celle qui contient la meilleure tête de série d'abord (poule A en serpentin). */
export function poolStrengthOrder(pools: PlayerId[][], seedIndex: Map<PlayerId, number>): number[] {
  const best = (p: PlayerId[]) => Math.min(Infinity, ...p.map((id) => seedIndex.get(id) ?? Infinity));
  return pools.map((_, i) => i).sort((x, y) => best(pools[x]) - best(pools[y]) || x - y);
}

export interface Structure {
  /** nombre de poules */
  pools: number;
  /** qualifiés d'office (toutes poules) */
  direct: number;
  /** matchs de barrage */
  barrages: number;
  /** relégués directs */
  relegated: number;
  /** joueurs du tableau supérieur (qualifiés d'office + gagnants de barrage) */
  upper: number;
  /** joueurs de la partie basse (perdants de barrage + relégués) */
  lower: number;
  /** forme de la partie basse */
  lowerMode: LowerMode;
}

/** none : personne ; single : un seul joueur (place directe) ; match : un match ; pool : poule unique ; bracket : tableau intégral */
export type LowerMode = 'none' | 'single' | 'match' | 'pool' | 'bracket';

export function lowerModeFor(m: number): LowerMode {
  if (m <= 0) return 'none';
  if (m === 1) return 'single';
  if (m === 2) return 'match';
  if (m <= 6) return 'pool';
  return 'bracket';
}

/** Structure statique du format (connue dès le tirage, à partir des tailles de poules). */
export function structureFor(sizes: number[]): Structure {
  const P = sizes.length;
  if (P <= 1) return { pools: P, direct: 0, barrages: 0, relegated: 0, upper: 0, lower: 0, lowerMode: 'none' };
  const direct = sizes.reduce((a, s) => a + directCount(s), 0);
  const relegated = sizes.reduce((a, s) => a + relegatedCount(s), 0);
  const lower = P + relegated;
  return { pools: P, direct, barrages: P, relegated, upper: direct + P, lower, lowerMode: lowerModeFor(lower) };
}
