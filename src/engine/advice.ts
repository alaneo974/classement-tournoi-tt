/** Formule conseillée selon le nombre de joueurs. */
import { buildBracket, minMatchesPerPlayer } from './bracket';
import type { OddPolicy } from './types';

export type Advice = { choice: 'pools'; poolCount: 1 } | { choice: 'pools_bracket' } | { choice: 'bracket' };

/**
 * - 3 joueurs et plus : poules + tableau à formule calculée (selon le temps disponible : poule unique,
 *   poule puis matchs de classement, ou poules, barrages et tableaux) ;
 * - 2 joueurs : un match.
 */
export function recommendFormat(n: number): Advice {
  if (n <= 2) return { choice: 'bracket' };
  return { choice: 'pools_bracket' };
}

/** Nombre minimal de matchs joués par un joueur dans un tableau seul de n joueurs. */
export function bracketMinMatches(n: number, integral: boolean, policy: OddPolicy = 'auto'): number {
  return minMatchesPerPlayer(buildBracket(n, integral, policy, true));
}
