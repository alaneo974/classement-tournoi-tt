/** Formule conseillée selon le nombre de joueurs. */
import { buildBracket, minMatchesPerPlayer } from './bracket';
import type { OddPolicy } from './types';

export type Advice = { choice: 'pools'; poolCount: 1 } | { choice: 'pools_bracket' } | { choice: 'bracket' };

/**
 * - 3 à 6 joueurs : une poule unique (tout le monde se rencontre, 2 à 5 matchs chacun) ;
 * - 7 joueurs et plus : poules + tableau (5 à 10 matchs chacun) ;
 * - 2 joueurs : un match.
 */
export function recommendFormat(n: number): Advice {
  if (n <= 2) return { choice: 'bracket' };
  if (n <= 6) return { choice: 'pools', poolCount: 1 };
  return { choice: 'pools_bracket' };
}

/** Nombre minimal de matchs joués par un joueur dans un tableau seul de n joueurs. */
export function bracketMinMatches(n: number, integral: boolean, policy: OddPolicy = 'auto'): number {
  return minMatchesPerPlayer(buildBracket(n, integral, policy, true));
}
