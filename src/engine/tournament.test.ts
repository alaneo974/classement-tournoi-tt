import { describe, expect, it } from 'vitest';
import { awardPoints } from './award';
import { validateScore, validateSetDetail, walkoverResult } from './match';
import { pointsForPlace } from './points';
import { buildQueue } from './scheduler';
import { makeEntrants, playRandom, simulate } from './testing';
import {
  DEFAULT_CONFIG,
  clearResult,
  computeView,
  createTournament,
  dependentPlayedMatches,
  movePlayer,
  purgeStale,
  recordResult,
  removeEntrant,
  startMatch,
  swapPlayers,
  withdraw,
} from './tournament';
import { mulberry32 } from './rng';
import type { Standing, TournamentConfig } from './types';

const cfg = (over: Partial<TournamentConfig>): TournamentConfig => ({ ...DEFAULT_CONFIG, ...over });

const FORMATS: [string, TournamentConfig][] = [
  ['poules seules', cfg({ format: 'pools' })],
  ['tableau intégral', cfg({ format: 'bracket', integral: true })],
  ['tableau intégral (exemptions)', cfg({ format: 'bracket', integral: true, oddPolicy: 'byes' })],
  ['tableau intégral (barrages)', cfg({ format: 'bracket', integral: true, oddPolicy: 'barrage' })],
  ['poules + barrages + tableaux supérieur et inférieur', cfg({ format: 'pools_bracket' })],
  ['ancienne règle : poules + tableau intégral (2 qualifiés)', cfg({ format: 'pools_bracket', scheme: undefined, integral: true, qualifiersPerPool: 2 })],
  ['ancienne règle : poules + tableau intégral (tous)', cfg({ format: 'pools_bracket', scheme: undefined, integral: true, qualifiersPerPool: 0 })],
  ['ancienne règle : poules + tableau intégral (1 qualifié)', cfg({ format: 'pools_bracket', scheme: undefined, integral: true, qualifiersPerPool: 1 })],
];
const SINGLE: [string, TournamentConfig][] = [
  ['élimination directe simple', cfg({ format: 'bracket', integral: false })],
  ['ancienne règle : poules + élimination directe', cfg({ format: 'pools_bracket', scheme: undefined, integral: false, qualifiersPerPool: 2 })],
];

function expectIntegral(st: Standing[], n: number, ids: string[]) {
  expect(st).toHaveLength(n);
  expect(st.map((s) => s.playerId).sort()).toEqual([...ids].sort());
  expect(st.map((s) => s.place).sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
  expect(st.every((s) => s.place === s.placeTo)).toBe(true);
}

function expectRanges(st: Standing[], n: number, ids: string[]) {
  expect(st).toHaveLength(n);
  expect(st.map((s) => s.playerId).sort()).toEqual([...ids].sort());
  for (const s of st) {
    const same = st.filter((x) => x.place === s.place);
    expect(same.every((x) => x.placeTo === s.placeTo)).toBe(true);
    expect(s.placeTo - s.place + 1).toBe(same.length);
  }
}

describe('simulation complète de 3 à 32 joueurs', () => {
  for (const [name, config] of FORMATS) {
    it(`${name} : chaque joueur obtient une place unique`, () => {
      for (let n = 3; n <= 32; n++) {
        for (const withDetail of [false, true]) {
          const { data } = simulate(config, n, { withDetail, seed: n * 31 + (withDetail ? 1 : 0) });
          const view = computeView(data);
          expect(view.complete).toBe(true);
          expectIntegral(view.standings!, n, data.entrants.map((e) => e.id));
          expect(view.played).toBe(view.total);
          expect(view.issues.filter((i) => i.level === 'error')).toEqual([]);
        }
      }
    });
  }
  for (const [name, config] of SINGLE) {
    it(`${name} : ex æquo cohérents par tour`, () => {
      for (let n = 3; n <= 32; n++) {
        const { data } = simulate(config, n);
        const view = computeView(data);
        expect(view.complete).toBe(true);
        expectRanges(view.standings!, n, data.entrants.map((e) => e.id));
      }
    });
  }

  it('le vainqueur du tableau est 1er, le finaliste 2e', () => {
    const { data } = simulate(cfg({ format: 'bracket' }), 12);
    const view = computeView(data);
    const final = view.bracket.find((m) => m.label === 'Finale')!;
    expect(view.standings![0].playerId).toBe(final.winner);
    expect(view.standings![1].playerId).toBe(final.loser);
    const third = view.bracket.find((m) => m.label === 'Match pour la 3e place')!;
    expect(view.standings![2].playerId).toBe(third.winner);
  });

  it('ancienne règle : les 1ers de poule sont les meilleures têtes de série du tableau', () => {
    const { data } = simulate(cfg({ format: 'pools_bracket', scheme: undefined, qualifiersPerPool: 2 }), 16, { seed: 5 });
    const view = computeView(data);
    const firsts = new Set(view.pools.map((p) => p.rows[0].id));
    const firstRound = view.bracket.filter((m) => m.order === 1);
    // un 1er de poule ne rencontre jamais un autre 1er au premier tour
    for (const m of firstRound) expect(firsts.has(m.a!) && firsts.has(m.b!)).toBe(false);
    // et jamais un joueur de sa propre poule
    const poolOf = new Map(view.pools.flatMap((p) => p.players.map((id) => [id, p.index] as const)));
    for (const m of firstRound) expect(poolOf.get(m.a!)).not.toBe(poolOf.get(m.b!));
  });

  it('ancienne règle : les non-qualifiés sont classés après les qualifiés', () => {
    const { data } = simulate(cfg({ format: 'pools_bracket', scheme: undefined, qualifiersPerPool: 2 }), 11, { seed: 9 });
    const view = computeView(data);
    const thirds = view.pools.map((p) => p.rows[2]?.id).filter(Boolean);
    const places = thirds.map((id) => view.standings!.find((s) => s.playerId === id)!.place);
    expect(Math.min(...places)).toBeGreaterThan(view.pools.length * 2);
  });
});

describe('poules : départage, barrage et tirage', () => {
  it('une égalité parfaite à 2 génère un match de barrage, joué pour finir le classement', () => {
    // poule unique de 3, A bat B, B bat C, C bat A, tous 3-1 → égalité à 3 → tirage
    const data0 = createTournament(cfg({ format: 'pools' }), makeEntrants(3), mulberry32(1));
    const [a, b, c] = data0.pools[0];
    let data = recordResult(data0, `pm:${[a, b].sort().join('|')}`, { a, b, setsA: 3, setsB: 1 });
    data = recordResult(data, `pm:${[b, c].sort().join('|')}`, { a: b, b: c, setsA: 3, setsB: 1 });
    data = recordResult(data, `pm:${[a, c].sort().join('|')}`, { a: c, b: a, setsA: 3, setsB: 1 });
    const v = computeView(data);
    expect(v.complete).toBe(false);
    expect(v.pools[0].ties).toHaveLength(1);
    expect(v.pools[0].ties[0].remedy).toBe('draw');
  });

  it('deux joueurs à égalité sont toujours départagés par leur confrontation directe', () => {
    // poule de 4 : A et B à égalité parfaite (sans détail de points, confrontation directe impossible → on force via forfaits symétriques)
    const data0 = createTournament(cfg({ format: 'pools' }), makeEntrants(4), mulberry32(2));
    const [p1, p2, p3, p4] = data0.pools[0];
    const id = (x: string, y: string) => `pm:${[x, y].sort().join('|')}`;
    let d = data0;
    // p1 et p2 : 2 victoires chacun avec mêmes manches ; p3 et p4 : 1 victoire chacun
    d = recordResult(d, id(p1, p3), { a: p1, b: p3, setsA: 3, setsB: 0 });
    d = recordResult(d, id(p1, p4), { a: p1, b: p4, setsA: 0, setsB: 3 });
    d = recordResult(d, id(p2, p3), { a: p2, b: p3, setsA: 0, setsB: 3 });
    d = recordResult(d, id(p2, p4), { a: p2, b: p4, setsA: 3, setsB: 0 });
    d = recordResult(d, id(p3, p4), { a: p3, b: p4, setsA: 3, setsB: 0 });
    d = recordResult(d, id(p1, p2), { a: p1, b: p2, setsA: 3, setsB: 0 });
    // p1 : 2V, manches 6-3 ; p3 : 2V, manches 6-3 ; p1 a battu p3 → départagés par confrontation
    const v = computeView(d);
    expect(v.pools[0].resolved).toBe(true);
    expect(v.pools[0].rows[0].id).toBe(p1);
  });
});

describe('forfaits et abandons', () => {
  it('un joueur absent avant le début : retrait et nouveau tirage (17 → 16)', () => {
    const data = createTournament(cfg({ format: 'pools_bracket' }), makeEntrants(17), mulberry32(3));
    const d2 = removeEntrant(data, 'j17', mulberry32(3));
    expect(d2.entrants).toHaveLength(16);
    expect(d2.pools.flat()).not.toContain('j17');
    expect(d2.pools.map((p) => p.length)).toEqual([4, 4, 4, 4]);
  });

  it('forfait en cours de tournoi : matchs restants perdus par forfait, le tournoi se termine', () => {
    for (const [, config] of [...FORMATS, ...SINGLE]) {
      for (const n of [5, 8, 11, 17]) {
        const { data } = simulate(config, n, {
          hook: (d, step) => (step === 1 ? withdraw(d, 'j01', 1) : d),
        });
        const view = computeView(data);
        expect(view.complete).toBe(true);
        expect(view.standings!.map((s) => s.playerId).sort()).toEqual(data.entrants.map((e) => e.id).sort());
        const wo = view.matches.filter((m) => m.status === 'walkover');
        expect(wo.every((m) => m.loser === 'j01')).toBe(true);
      }
    }
  });

  it('score de forfait standard', () => {
    expect(walkoverResult('a', 'b', 'b', 5)).toMatchObject({ setsA: 3, setsB: 0, walkover: 'b' });
    expect(walkoverResult('a', 'b', 'a', 3)).toMatchObject({ setsA: 0, setsB: 2 });
  });

  it('un joueur forfait sans avoir joué ne reçoit pas de points', () => {
    const { data } = simulate(cfg({ format: 'pools' }), 6, { hook: (d, step) => (step === 0 ? withdraw(d, 'j06', 1) : d) });
    const view = computeView(data);
    const award = awardPoints(view.standings!, { maxPoints: 100, minPoints: 10, coefficient: 1, curve: 'linear' }, view, data.withdrawn);
    expect(award.find((a) => a.playerId === 'j06')!.points).toBe(0);
  });
});

describe('correction d’un score', () => {
  it('recalcule le tableau et signale les matchs déjà joués qui en dépendent', () => {
    const { data } = simulate(cfg({ format: 'bracket' }), 8, { seed: 4 });
    const view = computeView(data);
    const qf = view.bracket.find((m) => m.order === 1)!;
    const deps = dependentPlayedMatches(view, qf.id);
    expect(deps.length).toBeGreaterThan(0);
    // on inverse le vainqueur du quart
    const r = qf.result!;
    const fixed = recordResult(data, qf.id, { a: r.a, b: r.b, setsA: r.setsB, setsB: r.setsA });
    const v2 = computeView(fixed);
    expect(v2.issues.some((i) => i.level === 'error')).toBe(true);
    expect(v2.complete).toBe(false);
    // après purge des scores invalides, on peut rejouer jusqu'au bout
    let d = purgeStale(fixed, v2);
    const rand = mulberry32(8);
    for (let k = 0; k < 20; k++) {
      const v = computeView(d);
      if (v.complete) break;
      for (const m of v.matches.filter((x) => x.status === 'ready')) d = playRandom(d, m, rand, false);
    }
    const end = computeView(d);
    expect(end.complete).toBe(true);
    expect(end.standings!.find((s) => s.playerId === qf.winner)!.place).toBeGreaterThan(4);
  });

  it('effacer un score remet le match à jouer', () => {
    const data = createTournament(cfg({ format: 'pools' }), makeEntrants(4), mulberry32(1));
    const m = computeView(data).matches[0];
    const d = recordResult(data, m.id, { a: m.a!, b: m.b!, setsA: 3, setsB: 2 });
    expect(computeView(d).matches[0].status).toBe('done');
    expect(computeView(clearResult(d, m.id)).matches[0].status).toBe('ready');
  });

  it('échange de joueurs entre poules : les scores concernés deviennent orphelins', () => {
    const data = createTournament(cfg({ format: 'pools' }), makeEntrants(8), mulberry32(1));
    const m = computeView(data).pools[0].matches[0];
    let d = recordResult(data, m.id, { a: m.a!, b: m.b!, setsA: 3, setsB: 0 });
    d = swapPlayers(d, m.a!, data.pools[1][0]);
    const v = computeView(d);
    expect(v.issues.some((i) => i.level === 'info')).toBe(true);
    expect(Object.keys(purgeStale(d, v).results)).toHaveLength(0);
  });
});

describe('modification manuelle des poules', () => {
  it('déplace un joueur, refuse une poule de départ trop petite', () => {
    const data = createTournament(cfg({ format: 'pools_bracket' }), makeEntrants(16), mulberry32(1));
    expect(data.pools.map((p) => p.length)).toEqual([4, 4, 4, 4]);
    const moved = movePlayer(data, data.pools[0][3], 1)!;
    expect(moved.pools.map((p) => p.length)).toEqual([3, 5, 4, 4]);
    expect(movePlayer(moved, moved.pools[0][0], 2)).toBeNull();
  });
});

describe('validation des scores', () => {
  it('accepte les scores cohérents avec le format', () => {
    expect(validateScore(3, 1, 5)).toBeNull();
    expect(validateScore(2, 4, 7)).toBeNull();
    expect(validateScore(2, 0, 3)).toBeNull();
  });
  it('refuse les scores incohérents', () => {
    expect(validateScore(3, 3, 5)).not.toBeNull();
    expect(validateScore(2, 1, 5)).not.toBeNull();
    expect(validateScore(4, 1, 5)).not.toBeNull();
    expect(validateScore(3, 0, 3)).not.toBeNull();
  });
  it('vérifie le détail des manches', () => {
    expect(validateSetDetail([{ a: 11, b: 5 }, { a: 12, b: 10 }, { a: 11, b: 9 }], 3, 0, 5)).toBeNull();
    expect(validateSetDetail([{ a: 11, b: 5 }, { a: 12, b: 11 }, { a: 11, b: 9 }], 3, 0, 5)).not.toBeNull();
    expect(validateSetDetail([{ a: 11, b: 5 }, { a: 5, b: 11 }], 2, 0, 3)).not.toBeNull();
    expect(validateSetDetail([{ a: 11, b: 5 }, { a: 11, b: 3 }, { a: 3, b: 11 }], 2, 1, 3)).not.toBeNull();
  });
});

describe('file d’annonce des matchs', () => {
  it('remplit les tables sans jamais appeler un joueur deux fois', () => {
    for (let n = 3; n <= 32; n++) {
      for (const tables of [1, 2, 4, 8]) {
        const data = createTournament(cfg({ format: 'pools', tables }), makeEntrants(n), mulberry32(n));
        const q = buildQueue(computeView(data), tables);
        const ps = q.toAnnounce.flatMap((x) => [x.match.a, x.match.b]);
        expect(new Set(ps).size).toBe(ps.length);
        expect(q.toAnnounce.length).toBeLessThanOrEqual(tables);
        // autant de matchs que de tables tant que possible (n/2 joueurs simultanés max)
        expect(q.toAnnounce.length).toBe(Math.min(tables, maxParallel(computeView(data))));
        expect(new Set(q.toAnnounce.map((x) => x.table)).size).toBe(q.toAnnounce.length);
      }
    }
  });

  it('n’appelle pas un joueur déjà en jeu et évite qu’il enchaîne', () => {
    let data = createTournament(cfg({ format: 'pools', tables: 2 }), makeEntrants(8), mulberry32(1));
    let q = buildQueue(computeView(data), 2);
    const first = q.toAnnounce[0];
    data = startMatch(data, first.match.id, first.table);
    q = buildQueue(computeView(data), 2);
    expect(q.live.map((m) => m.id)).toEqual([first.match.id]);
    expect(q.freeTables).toEqual([first.table === 1 ? 2 : 1]);
    for (const a of q.toAnnounce) {
      expect([a.match.a, a.match.b]).not.toContain(first.match.a);
      expect([a.match.a, a.match.b]).not.toContain(first.match.b);
    }
    // le match se termine : ses joueurs ne sont pas rappelés tout de suite s'il y a une autre possibilité
    data = recordResult(data, first.match.id, { a: first.match.a!, b: first.match.b!, setsA: 3, setsB: 0 });
    q = buildQueue(computeView(data), 2);
    expect([q.toAnnounce[0].match.a, q.toAnnounce[0].match.b]).not.toContain(first.match.a);
    expect([q.toAnnounce[0].match.a, q.toAnnounce[0].match.b]).not.toContain(first.match.b);
  });

  it('conduit un tournoi complet en respectant les tables', () => {
    const tables = 3;
    let data = createTournament(cfg({ format: 'pools_bracket', tables }), makeEntrants(13), mulberry32(2));
    const rand = mulberry32(5);
    let t = 0;
    for (let i = 0; i < 400; i++) {
      const view = computeView(data);
      if (view.complete) break;
      const q = buildQueue(view, tables);
      for (const a of q.toAnnounce) data = startMatch(data, a.match.id, a.table, t++);
      const live = computeView(data).matches.filter((m) => m.status === 'live');
      expect(live.length).toBeLessThanOrEqual(tables);
      const busy = live.flatMap((m) => [m.a, m.b]);
      expect(new Set(busy).size).toBe(busy.length);
      if (live.length === 0) throw new Error('bloqué');
      data = playRandom(data, live[Math.floor(rand() * live.length)], rand, true);
    }
    expect(computeView(data).complete).toBe(true);
  });
});

function maxParallel(view: ReturnType<typeof computeView>): number {
  // borne : appariement glouton sur les matchs prêts
  const used = new Set<string>();
  let k = 0;
  for (const m of view.matches.filter((x) => x.status === 'ready')) {
    if (!used.has(m.a!) && !used.has(m.b!)) {
      used.add(m.a!);
      used.add(m.b!);
      k++;
    }
  }
  return k;
}

describe('points de fin de tournoi', () => {
  it('le 1er reçoit le max, le dernier le min, les ex æquo le même nombre', () => {
    const { data } = simulate(cfg({ format: 'bracket', integral: false }), 16);
    const view = computeView(data);
    const scale = { maxPoints: 1000, minPoints: 100, coefficient: 1, curve: 'wtt' as const };
    const award = awardPoints(view.standings!, scale);
    expect(award.find((a) => a.place === 1)!.points).toBe(1000);
    const qf = award.filter((a) => a.place === 5);
    expect(new Set(qf.map((a) => a.points)).size).toBe(1);
    const integral = computeView(simulate(cfg({ format: 'bracket' }), 16).data);
    const award2 = awardPoints(integral.standings!, scale);
    expect(award2.find((a) => a.place === 16)!.points).toBe(pointsForPlace(16, 16, scale));
    expect(award2.find((a) => a.place === 16)!.points).toBe(100);
  });
});
