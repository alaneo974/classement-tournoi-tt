/** Format « poules + tableau » : barrages croisés, tableau supérieur et partie basse à classement intégral. */
import { describe, expect, it } from 'vitest';
import { awardPoints } from './award';
import { barragePairs, directCount, structureFor } from './barrages';
import { buildClassification, staticByes, type BracketPlan } from './bracket';
import { pointsForPlace } from './points';
import { bracketPoolSizes, possiblePoolCounts } from './pools';
import { mulberry32 } from './rng';
import { buildQueue } from './scheduler';
import { makeEntrants, playRandom, simulate, type SimOptions } from './testing';
import { DEFAULT_CONFIG, clearResult, computeView, createTournament, dependentPlayedMatches, purgeStale, recordResult, withdraw } from './tournament';
import type { TournamentConfig, TournamentData, TournamentView } from './types';

const cfg = (over: Partial<TournamentConfig> = {}): TournamentConfig => ({ ...DEFAULT_CONFIG, format: 'pools_bracket', scheme: 'barrages', ...over });
const expectedPools = (n: number) => (n <= 5 ? 1 : n <= 11 ? 2 : n <= 24 ? 4 : n <= 48 ? 8 : 16);

function run(n: number, over: Partial<TournamentConfig> = {}, opts: SimOptions = {}) {
  const { data } = simulate(cfg(over), n, { withDetail: true, ...opts });
  return { data, view: computeView(data) };
}

/** Vérifications communes d'un tournoi terminé. */
function checkComplete(data: TournamentData, view: TournamentView) {
  const n = data.entrants.length;
  expect(view.complete).toBe(true);
  const st = view.standings!;
  expect(st.map((s) => s.place)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
  expect(st.every((s) => s.place === s.placeTo)).toBe(true);
  expect(new Set(st.map((s) => s.playerId)).size).toBe(n);
  expect(st.map((s) => s.playerId).sort()).toEqual(data.entrants.map((e) => e.id).sort());
  expect(view.played).toBe(view.total);
  expect(view.issues.filter((i) => i.level === 'error')).toEqual([]);
}

/** Vérifie qualifiés d'office, barrages et répartition haut / bas. */
function checkStructure(data: TournamentData, view: TournamentView) {
  const n = data.entrants.length;
  const P = data.pools.length;
  const poolOf = new Map(data.pools.flatMap((p, i) => p.map((id) => [id, i] as const)));
  const place = new Map(view.standings!.map((s) => [s.playerId, s.place]));
  if (P === 1) {
    expect(view.barrages).toHaveLength(0);
    expect(view.bracket).toHaveLength(0);
    expect(view.standings!.map((s) => s.playerId)).toEqual(view.pools[0].rows.map((r) => r.id));
    return;
  }
  const st = view.structure!;
  expect(st).toEqual(structureFor(data.pools.map((p) => p.length)));
  // barrages : P matchs, jamais deux joueurs de la même poule
  expect(view.barrages).toHaveLength(P);
  for (const b of view.barrages) expect(poolOf.get(b.a!)).not.toBe(poolOf.get(b.b!));
  // qualifiés d'office selon la taille de chaque poule
  for (const pool of view.pools) {
    const dc = directCount(pool.players.length);
    pool.rows.forEach((r, i) => expect(view.roles[r.id]).toBe(i < dc ? 'direct' : i < dc + 2 ? 'barrage' : 'relegated'));
  }
  // tableau supérieur : qualifiés d'office + gagnants de barrage ; partie basse : perdants + relégués
  const winners = new Set(view.barrages.map((b) => b.winner!));
  const upper = data.entrants.filter((e) => view.roles[e.id] === 'direct' || winners.has(e.id)).map((e) => e.id);
  expect(upper).toHaveLength(st.upper);
  for (const id of upper) expect(place.get(id)!).toBeLessThanOrEqual(st.upper);
  for (const e of data.entrants) if (!upper.includes(e.id)) expect(place.get(e.id)!).toBeGreaterThan(st.upper);
  expect(st.upper + st.lower).toBe(n);
  // forme de la partie basse
  if (st.lower >= 3 && st.lower <= 6) {
    expect(view.lowerPool).not.toBeNull();
    expect(view.lowerPool!.players).toHaveLength(st.lower);
    expect(view.lower).toHaveLength(0);
  } else {
    expect(view.lowerPool).toBeNull();
    if (st.lower === 2) expect(view.lower.filter((m) => m.status !== 'bye')).toHaveLength(1);
  }
}

/** Aucune exemption pour un gagnant de barrage : chaque tête de série au-delà des qualifiés d'office joue au premier tour. */
function checkNoByeForBarrage(plan: BracketPlan, firstNonExempt: number, lastNonExempt = plan.n) {
  const isBye = staticByes(plan);
  const minDepth = Math.min(...plan.nodes.map((x) => x.depth));
  for (let seed = firstNonExempt; seed <= lastNonExempt; seed++) {
    const first = plan.nodes.find((x) => (x.a.t === 'seed' && x.a.seed === seed) || (x.b.t === 'seed' && x.b.seed === seed));
    expect(first, `tête de série ${seed}/${plan.n}`).toBeDefined();
    expect(first!.depth).toBe(minDepth);
    expect(isBye(first!.a) || isBye(first!.b)).toBe(false);
  }
}

describe('poules + tableau : simulation de 3 à 48 joueurs et échantillon jusqu’à 96', () => {
  const ns = [...Array.from({ length: 46 }, (_, i) => i + 3), 49, 52, 57, 60, 64, 65, 72, 80, 81, 88, 96];
  it('nombre de poules, qualification, barrages, tableaux et classement intégral 1..N', () => {
    for (const n of ns) {
      const { data, view } = run(n, {}, { seed: n * 13 });
      expect(data.pools).toHaveLength(expectedPools(n));
      const sizes = data.pools.map((p) => p.length);
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(3);
      expect(Math.max(...sizes)).toBeLessThanOrEqual(6);
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
      checkComplete(data, view);
      checkStructure(data, view);
    }
  });

  it('les gagnants de barrage n’ont jamais d’exemption, ni en haut ni en bas', () => {
    for (let n = 6; n <= 96; n++) {
      for (const k of possiblePoolCounts(n).filter((x) => x >= 2)) {
        const st = structureFor(bracketPoolSizes(n, k));
        checkNoByeForBarrage(buildClassification(st.upper, (s) => s <= st.direct), st.direct + 1);
        // en bas : les perdants de barrage (têtes de série 1..P) jouent tous le premier tour, sauf cas
        // inévitable (nombre impair de perdants et aucun relégué) où le meilleur d'entre eux attend
        const forced = st.relegated === 0 && st.lower % 2 === 1 ? 2 : 1;
        if (st.lower >= 7) checkNoByeForBarrage(buildClassification(st.lower, (s) => s > st.pools), forced, st.pools);
      }
    }
  });

  it('tableau supérieur de 10 (2 poules de 4, 2 poules de 5) : exemptions aux 6 qualifiés d’office', () => {
    const { data, view } = run(18, {}, { seed: 3 });
    expect(data.pools.map((p) => p.length)).toEqual([4, 4, 5, 5]);
    expect(view.structure).toMatchObject({ direct: 6, upper: 10, lower: 8 });
    const firstRound = view.bracket.filter((m) => m.order === 1 && m.status !== 'bye' && m.phase !== 'lower_pool');
    // 2 matchs préliminaires entre les 4 gagnants de barrage, les 6 qualifiés d'office attendent
    expect(firstRound).toHaveLength(2);
    for (const m of firstRound) {
      expect(view.roles[m.a!]).toBe('barrage');
      expect(view.roles[m.b!]).toBe('barrage');
    }
    checkComplete(data, view);
  });

  it('tableau supérieur de 9 (poules 4/4/4/5) : préliminaires pour tous les gagnants de barrage', () => {
    const { data, view } = run(17, {}, { seed: 4 });
    expect(view.structure).toMatchObject({ direct: 5, upper: 9 });
    const first = view.bracket.filter((m) => m.order === 1 && m.status !== 'bye');
    const players = first.flatMap((m) => [m.a, m.b]);
    for (const b of view.barrages) expect(players).toContain(b.winner);
    checkComplete(data, view);
  });

  it('évite un premier tour entre deux joueurs d’une même poule (4 poules de 4)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { data, view } = run(16, { drawMode: 'random' }, { seed });
      const poolOf = new Map(data.pools.flatMap((p, i) => p.map((id) => [id, i] as const)));
      for (const m of view.bracket.filter((x) => x.order === 1 && x.phase !== 'lower_pool')) expect(poolOf.get(m.a!)).not.toBe(poolOf.get(m.b!));
    }
  });
});

describe('poules + tableau : cas particuliers', () => {
  it('poules mixtes 3/4, 4/5 et 5/6', () => {
    for (const [n, sizes, direct] of [
      [14, [3, 3, 4, 4], 4],
      [18, [4, 4, 5, 5], 6],
      [22, [5, 5, 6, 6], 8],
    ] as const) {
      const { data, view } = run(n);
      expect(data.pools.map((p) => p.length)).toEqual(sizes);
      expect(view.structure!.direct).toBe(direct);
      checkComplete(data, view);
      checkStructure(data, view);
    }
  });

  it('nombre impair de poules forcé (3, 5, 7)', () => {
    for (const [n, k] of [
      [9, 3],
      [15, 3],
      [18, 3],
      [15, 5],
      [20, 5],
      [28, 7],
    ] as const) {
      const { data, view } = run(n, { poolCount: k });
      expect(data.pools).toHaveLength(k);
      checkComplete(data, view);
      checkStructure(data, view);
    }
  });

  it('poule inférieure pour une partie basse de 3 à 6 joueurs', () => {
    for (const [n, m] of [
      [7, 3],
      [8, 4],
      [11, 5],
      [12, 4],
      [14, 6],
    ] as const) {
      const { data, view } = run(n);
      expect(view.structure!.lower).toBe(m);
      expect(view.structure!.lowerMode).toBe('pool');
      expect(view.lowerPool!.players).toHaveLength(m);
      expect(view.lowerPool!.matches.filter((x) => x.phase === 'lower_pool')).toHaveLength((m * (m - 1)) / 2);
      // revanches possibles : identifiants distincts des matchs de poule
      expect(view.lowerPool!.matches.every((x) => !x.id.startsWith('pm:'))).toBe(true);
      // places à partir de N_sup + 1, dans l'ordre de la poule inférieure
      const lowerPlaces = view.lowerPool!.rows.map((r) => view.standings!.find((s) => s.playerId === r.id)!.place);
      expect(lowerPlaces).toEqual(Array.from({ length: m }, (_, i) => view.structure!.upper + i + 1));
      checkComplete(data, view);
    }
  });

  it('tableau inférieur intégral dès 7 joueurs', () => {
    for (const n of [15, 16, 21, 25]) {
      const { data, view } = run(n);
      expect(view.structure!.lowerMode).toBe('bracket');
      expect(view.lower.length).toBeGreaterThan(0);
      expect(view.lower.every((m) => m.tier === 'lower' && /^Places|^Préliminaire|^Poule places|^Départage poule places/.test(m.label))).toBe(true);
      checkComplete(data, view);
    }
  });

  it('les appariements de barrage sont connus dès la fin des poules concernées et entrent dans la file', () => {
    let data = createTournament(cfg({ tables: 4 }), makeEntrants(12), mulberry32(2));
    const rand = mulberry32(3);
    // on termine les poules A et D seulement (barrages A2-D3 et D2-A3)
    const strength = [0, 1, 2, 3];
    for (const pi of [strength[0], strength[3]]) for (const m of computeView(data).pools[pi].matches) data = playRandom(data, m, rand, true);
    const view = computeView(data);
    const ready = view.barrages.filter((b) => b.status === 'ready');
    expect(ready.map((b) => b.label).sort()).toEqual(['Barrage A2 – D3', 'Barrage D2 – A3']);
    const q = buildQueue(view, 4);
    const announced = [...q.toAnnounce.map((a) => a.match.id), ...q.upcoming.map((u) => u.match.id)];
    for (const b of ready) expect(announced).toContain(b.id);
  });
});

describe('poules + tableau : forfaits', () => {
  const ready = (d: TournamentData, phase: string) => computeView(d).matches.find((m) => m.phase === phase && m.status === 'ready');

  it('forfait en poule', () => {
    const { data, view } = run(16, {}, { hook: (d, step) => (step === 1 ? withdraw(d, 'j05', 1) : d) });
    checkComplete(data, view);
    expect(view.matches.filter((m) => m.status === 'walkover').every((m) => m.loser === 'j05')).toBe(true);
    expect(view.roles.j05).not.toBe('direct');
  });

  for (const [phase, label] of [
    ['barrage', 'en barrage'],
    ['bracket', 'dans un tableau'],
    ['lower_pool', 'en poule inférieure'],
  ] as const) {
    it(`forfait ${label}`, () => {
      let target: string | undefined;
      const { data, view } = run(phase === 'lower_pool' ? 12 : 16, {}, {
        hook: (d) => {
          if (target) return d;
          const m = ready(d, phase);
          if (!m) return d;
          target = m.b!;
          return withdraw(d, target, 1);
        },
      });
      expect(target).toBeDefined();
      checkComplete(data, view);
      const wo = view.matches.filter((m) => m.status === 'walkover');
      expect(wo.length).toBeGreaterThan(0);
      expect(wo.every((m) => m.loser === target)).toBe(true);
    });
  }
});

describe('poules + tableau : correction de score', () => {
  it('inverser un barrage recalcule les tableaux et signale les matchs joués qui en dépendent', () => {
    const { data, view } = run(16, {}, { seed: 11 });
    const b = view.barrages[0];
    const deps = dependentPlayedMatches(view, b.id);
    expect(deps.length).toBeGreaterThan(0);
    expect(deps.every((m) => m.phase === 'bracket' || m.phase === 'prelim' || m.phase === 'lower_pool')).toBe(true);
    const r = b.result!;
    const fixed = recordResult(data, b.id, { a: r.a, b: r.b, setsA: r.setsB, setsB: r.setsA, sets: r.sets?.map((x) => ({ a: x.b, b: x.a })) });
    const v2 = computeView(fixed);
    expect(v2.complete).toBe(false);
    expect(v2.issues.some((i) => i.level === 'error')).toBe(true);
    // le nouveau gagnant monte dans le tableau supérieur, l'ancien descend
    let d = purgeStale(fixed, v2);
    const rand = mulberry32(5);
    for (let k = 0; k < 40 && !computeView(d).complete; k++) for (const m of computeView(d).matches.filter((x) => x.status === 'ready')) d = playRandom(d, m, rand, true);
    const end = computeView(d);
    checkComplete(d, end);
    expect(end.standings!.find((s) => s.playerId === b.winner)!.place).toBeGreaterThan(end.structure!.upper);
    expect(end.standings!.find((s) => s.playerId === b.loser)!.place).toBeLessThanOrEqual(end.structure!.upper);
  });

  it('corriger un match de poule signale les barrages et tableaux déjà joués', () => {
    const { view } = run(12, {}, { seed: 2 });
    const pm = view.pools[0].matches[0];
    const deps = dependentPlayedMatches(view, pm.id);
    expect(deps.some((m) => m.phase === 'barrage')).toBe(true);
    expect(deps.some((m) => m.phase === 'bracket')).toBe(true);
    expect(deps.some((m) => m.phase === 'pool')).toBe(false);
  });

  it('effacer un score de barrage remet le barrage à jouer et vide les tableaux en aval', () => {
    const { data, view } = run(16, {}, { seed: 8 });
    const b = view.barrages[1];
    const v = computeView(clearResult(data, b.id));
    expect(v.barrages[1].status).toBe('ready');
    expect(v.complete).toBe(false);
  });
});

describe('poules + tableau : points du barème', () => {
  it('une place unique par joueur, points décroissants du max au min', () => {
    const scale = { maxPoints: 500, minPoints: 50, coefficient: 1, curve: 'wtt' as const };
    for (const n of [7, 12, 18, 25]) {
      const { data, view } = run(n);
      const award = awardPoints(view.standings!, scale, view, data.withdrawn);
      const byPlace = [...award].sort((a, b) => a.place - b.place);
      expect(byPlace[0].points).toBe(500);
      expect(byPlace[n - 1].points).toBe(50);
      for (const a of award) expect(a.points).toBe(pointsForPlace(a.place, n, scale));
      for (let i = 1; i < n; i++) expect(byPlace[i].points).toBeLessThanOrEqual(byPlace[i - 1].points);
    }
  });
});

describe('barrages : appariement sur les poules réelles', () => {
  it('suit l’ordre de force des poules (serpentin)', () => {
    const data = createTournament(cfg(), makeEntrants(16), mulberry32(1));
    const v = computeView(data);
    expect(v.barrages.map((b) => b.label)).toEqual(['Barrage A2 – D3', 'Barrage D2 – A3', 'Barrage B2 – C3', 'Barrage C2 – B3']);
    expect(barragePairs(4)).toHaveLength(4);
  });
});
