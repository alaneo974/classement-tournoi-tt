import type { BestOf, MatchResult, PlayerId, SetScore } from './types';

export const setsToWin = (bestOf: BestOf) => (bestOf + 1) / 2;

/** Vérifie la cohérence d'un score en manches (ex. 3-1 au meilleur des 5). */
export function validateScore(setsA: number, setsB: number, bestOf: BestOf): string | null {
  const w = setsToWin(bestOf);
  if (!Number.isInteger(setsA) || !Number.isInteger(setsB) || setsA < 0 || setsB < 0) return 'Score invalide.';
  if (setsA === setsB) return 'Il doit y avoir un vainqueur.';
  if (Math.max(setsA, setsB) !== w) return `Le vainqueur doit gagner ${w} manches (meilleur des ${bestOf}).`;
  if (Math.min(setsA, setsB) >= w) return 'Score impossible.';
  return null;
}

/** Vérifie une manche (11 points, 2 d'écart à partir de 10-10). */
export function validateSet(s: SetScore): string | null {
  const hi = Math.max(s.a, s.b);
  const lo = Math.min(s.a, s.b);
  if (!Number.isInteger(s.a) || !Number.isInteger(s.b) || lo < 0) return 'Points invalides.';
  if (hi < 11) return 'Une manche se gagne en 11 points.';
  if (lo >= 10 ? hi - lo !== 2 : hi !== 11) return `Manche ${s.a}-${s.b} impossible (2 points d'écart, 11 points).`;
  return null;
}

/** Vérifie le détail des manches par rapport au score en manches. */
export function validateSetDetail(sets: SetScore[], setsA: number, setsB: number, bestOf: BestOf): string | null {
  const w = setsToWin(bestOf);
  let a = 0;
  let b = 0;
  for (const s of sets) {
    const e = validateSet(s);
    if (e) return e;
    if (a === w || b === w) return 'Manche de trop après la fin du match.';
    if (s.a > s.b) a++;
    else b++;
  }
  if (a !== setsA || b !== setsB) return `Le détail (${a}-${b}) ne correspond pas au score ${setsA}-${setsB}.`;
  return null;
}

/** Score standard d'un forfait : le perdant ne marque aucune manche (11-0 à chaque manche). */
export function walkoverResult(a: PlayerId, b: PlayerId, forfeiting: PlayerId, bestOf: BestOf, at = 0): MatchResult {
  const w = setsToWin(bestOf);
  const aWins = forfeiting === b;
  const sets = Array.from({ length: w }, () => (aWins ? { a: 11, b: 0 } : { a: 0, b: 11 }));
  return { a, b, setsA: aWins ? w : 0, setsB: aWins ? 0 : w, sets, walkover: forfeiting, at };
}

export function winnerOf(r: MatchResult): PlayerId {
  return r.setsA > r.setsB ? r.a : r.b;
}

/** Remet un résultat dans l'orientation (a, b) demandée, ou null s'il ne concerne pas ces deux joueurs. */
export function orient(r: MatchResult, a: PlayerId, b: PlayerId): MatchResult | null {
  if (r.a === a && r.b === b) return r;
  if (r.a === b && r.b === a) return { ...r, a, b, setsA: r.setsB, setsB: r.setsA, sets: r.sets?.map((s) => ({ a: s.b, b: s.a })) };
  return null;
}

/** Texte court d'un résultat : « 3-1 », « V » (vainqueur seul) ou « forfait ». */
export function resultText(r: MatchResult): string {
  if (r.walkover) return 'forfait';
  if (r.winnerOnly) return 'V';
  return `${r.setsA}-${r.setsB}`;
}

/** Saisie du vainqueur seul (matchs de tableau, barrages, départages) ; score en manches pour les poules. */
export const winnerOnlyPhase = (phase: string) => phase !== 'pool' && phase !== 'lower_pool';

/** Score d'un côté du match pour les arbres de tableau : manches, ou ✓ pour le vainqueur seul / forfait. */
export function sideText(r: MatchResult | undefined, side: 'a' | 'b'): string {
  if (!r) return '';
  const won = (side === 'a') === r.setsA > r.setsB;
  if (r.walkover || r.winnerOnly) return won ? '✓' : '';
  return String(side === 'a' ? r.setsA : r.setsB);
}
