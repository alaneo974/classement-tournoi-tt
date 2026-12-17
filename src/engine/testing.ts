/** Outils de simulation pour les tests du moteur. */
import { computeView, createTournament, drawTie, recordResult } from './tournament';
import { setsToWin } from './match';
import { mulberry32 } from './rng';
import type { Entrant, MatchView, SetScore, TournamentConfig, TournamentData } from './types';

export function makeEntrants(n: number): Entrant[] {
  return Array.from({ length: n }, (_, i) => ({ id: `j${String(i + 1).padStart(2, '0')}`, name: `Joueur ${i + 1}`, rating: 1000 - i * 10 }));
}

function randomSets(rand: () => number, winnerSets: number, loserSets: number): SetScore[] {
  const sets: SetScore[] = [];
  const order = [...Array(winnerSets - 1).fill('w'), ...Array(loserSets).fill('l')].sort(() => rand() - 0.5);
  order.push('w');
  for (const who of order) {
    const lo = Math.floor(rand() * 12);
    const hi = lo >= 10 ? lo + 2 : 11;
    sets.push(who === 'w' ? { a: hi, b: lo } : { a: lo, b: hi });
  }
  return sets;
}

/** Joue un match au hasard (le mieux classé gagne plus souvent). */
export function playRandom(data: TournamentData, m: MatchView, rand: () => number, withDetail: boolean): TournamentData {
  const w = setsToWin(m.bestOf);
  const ia = data.entrants.findIndex((e) => e.id === m.a);
  const ib = data.entrants.findIndex((e) => e.id === m.b);
  const aWins = rand() < (ia < ib ? 0.65 : 0.35);
  const loserSets = Math.floor(rand() * w);
  const sets = withDetail ? randomSets(rand, w, loserSets) : undefined;
  return recordResult(
    data,
    m.id,
    {
      a: m.a!,
      b: m.b!,
      setsA: aWins ? w : loserSets,
      setsB: aWins ? loserSets : w,
      sets: sets ? (aWins ? sets : sets.map((s) => ({ a: s.b, b: s.a }))) : undefined,
    },
    Date.now(),
  );
}

export interface SimOptions {
  seed?: number;
  withDetail?: boolean;
  /** appelé avant chaque vague de matchs (pour injecter forfaits, corrections…) */
  hook?: (data: TournamentData, step: number) => TournamentData;
}

/** Simule un tournoi complet ; lève une erreur si le tournoi se bloque. */
export function simulate(config: TournamentConfig, n: number, opts: SimOptions = {}): { data: TournamentData; steps: number } {
  const rand = mulberry32(opts.seed ?? n * 7919);
  let data = createTournament(config, makeEntrants(n), rand);
  for (let step = 0; step < 500; step++) {
    if (opts.hook) data = opts.hook(data, step);
    const view = computeView(data);
    if (view.complete) return { data, steps: step };
    const ready = view.matches.filter((m) => m.status === 'ready' || m.status === 'live');
    if (ready.length === 0) {
      const ties = [...view.pools, ...(view.lowerPool ? [view.lowerPool] : []), ...view.classPools].flatMap((p) => p.ties).filter((t) => t.remedy === 'draw');
      if (!ties.length) throw new Error(`Tournoi bloqué (n=${n}, format=${config.format}) : ${JSON.stringify(view.issues)}`);
      for (const t of ties) data = drawTie(data, t.key, t.players, rand);
      continue;
    }
    for (const m of ready) data = playRandom(data, m, rand, !!opts.withDetail && rand() < 0.8);
  }
  throw new Error('Simulation trop longue');
}
