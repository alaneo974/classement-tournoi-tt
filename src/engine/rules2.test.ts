/** Règles de décembre 2026 : poules de classement, placement fixe, échanges, amicaux, saisie du vainqueur. */
import { describe, expect, it } from 'vitest';
import { bracketMinMatches, recommendFormat } from './advice';
import { buildBracket, minMatchesPerPlayer } from './bracket';
import { mulberry32 } from './rng';
import { buildQueue } from './scheduler';
import { makeEntrants, playRandom, simulate } from './testing';
import {
  bracketSwapCandidates,
  computeView,
  createTournament,
  DEFAULT_CONFIG,
  endFriendly,
  recordResult,
  setTieOrder,
  startFriendly,
  startMatch,
  swapBracketPlayers,
} from './tournament';
import type { TournamentConfig, TournamentData } from './types';

const cfg = (over: Partial<TournamentConfig> = {}): TournamentConfig => ({ ...DEFAULT_CONFIG, ...over });

describe('groupes de classement de 3 à 6 joueurs joués en poule', () => {
  it('tableau de 8 : les perdants des quarts (places 5 à 8) jouent une poule de 4', () => {
    const plan = buildBracket(8, true, 'auto', true);
    expect(plan.pools.map((g) => g.srcs.length)).toEqual([4]);
    expect(minMatchesPerPlayer(plan)).toBe(4); // quart + 3 matchs de poule
    // sans la règle : 3 matchs (quart + 2 matchs de classement)
    expect(minMatchesPerPlayer(buildBracket(8, true, 'auto', false))).toBe(3);
  });

  it('les groupes de 2 joueurs restent un match (3e place)', () => {
    const plan = buildBracket(4, true, 'auto', true);
    expect(plan.pools).toEqual([]);
  });

  it('tableau seul de 8 : classement complet, poule « places 5 à 8 »', () => {
    const { data } = simulate(cfg({ format: 'bracket', scheme: undefined }), 8, { seed: 2 });
    const view = computeView(data);
    expect(view.complete).toBe(true);
    expect(view.classPools.map((p) => p.name)).toEqual(['places 5 à 8']);
    expect(view.standings!.map((s) => s.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('les anciens tournois gardent leur structure', () => {
    const { data } = simulate(cfg({ format: 'bracket', scheme: undefined, rules: undefined }), 8, { seed: 2 });
    expect(computeView(data).classPools).toEqual([]);
  });

  it('tableau seul de 9 : un joueur ne ferait qu’un match (à signaler)', () => {
    expect(bracketMinMatches(9, true)).toBe(1);
    expect(bracketMinMatches(8, true)).toBeGreaterThan(1);
  });
});

describe('placement fixe : un match de tableau démarre dès que ses joueurs sont connus', () => {
  it('un quart de finale est prêt alors qu’une poule n’est pas finie', () => {
    let found = false;
    for (let last = 0; last < 4 && !found; last++) {
      let data = createTournament(cfg({ tables: 8 }), makeEntrants(16), mulberry32(5));
      const rand = mulberry32(9);
      for (let step = 0; step < 50; step++) {
        const view = computeView(data);
        const ready = view.matches.filter((m) => m.status === 'ready' && !(m.phase === 'pool' && m.poolIndex === last) && m.phase !== 'bracket' && m.phase !== 'prelim');
        if (!ready.length) break;
        for (const m of ready) data = playRandom(data, m, rand, true);
      }
      const view = computeView(data);
      expect(view.pools[last].complete).toBe(false);
      if (view.bracket.some((m) => m.status === 'ready' && m.phase === 'bracket')) found = true;
    }
    expect(found).toBe(true);
  });

  it('simulation complète avec placement fixe de 6 à 30 joueurs', () => {
    for (let n = 6; n <= 30; n++) {
      const { data } = simulate(cfg(), n, { seed: n, withDetail: true });
      const view = computeView(data);
      expect(view.complete).toBe(true);
      expect(view.standings!.map((s) => s.place)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
    }
  });
});

describe('égalités et échanges', () => {
  it('le gérant choisit le classement d’une égalité', () => {
    const d = setTieOrder({ tieDraws: {} } as unknown as TournamentData, 'k', ['b', 'a']);
    expect(d.tieDraws.k).toEqual(['b', 'a']);
  });

  it('échange de deux joueurs du tableau supérieur avant leur premier match', () => {
    let data = createTournament(cfg({ tables: 8 }), makeEntrants(16), mulberry32(1));
    const rand = mulberry32(2);
    for (let i = 0; i < 40; i++) {
      const v = computeView(data);
      const ready = v.matches.filter((m) => m.status === 'ready' && (m.phase === 'pool' || m.phase === 'barrage' || m.phase === 'pool_barrage'));
      if (!ready.length) break;
      for (const m of ready) data = playRandom(data, m, rand, true);
    }
    const before = computeView(data);
    const cands = bracketSwapCandidates(before);
    expect(cands.upper.length).toBe(8);
    const [x, y] = [cands.upper[0], cands.upper[7]];
    const after = computeView(swapBracketPlayers(data, x, y));
    expect(after.bracketSeeds.upper.indexOf(x)).toBe(before.bracketSeeds.upper.indexOf(y));
    expect(after.bracketSeeds.upper.indexOf(y)).toBe(before.bracketSeeds.upper.indexOf(x));
    // une fois son match lancé, un joueur ne peut plus être déplacé
    const m = after.bracket.find((b) => b.status === 'ready' && b.a)!;
    const live = computeView(startMatch(swapBracketPlayers(data, x, y), m.id, 1));
    expect(bracketSwapCandidates(live).upper).not.toContain(m.a);
  });
});

describe('saisie du vainqueur seul et matchs amicaux', () => {
  it('un match de tableau se valide avec le vainqueur seul', () => {
    let data = createTournament(cfg({ format: 'bracket', scheme: undefined }), makeEntrants(4), mulberry32(1));
    const m = computeView(data).bracket.find((b) => b.status === 'ready')!;
    data = recordResult(data, m.id, { a: m.a!, b: m.b!, setsA: 0, setsB: 1, winnerOnly: true });
    const after = computeView(data).bracket.find((b) => b.id === m.id)!;
    expect(after.winner).toBe(m.b);
  });

  it('propose des amicaux aux joueurs en attente, sans bloquer les matchs officiels', () => {
    // 4 poules de 5, 8 tables : 2 matchs par poule, 4 joueurs au repos
    let data = createTournament(cfg({ tables: 12 }), makeEntrants(20), mulberry32(3));
    const players = data.entrants.map((e) => e.id);
    let view = computeView(data);
    let q = buildQueue(view, 12, { players, friendlies: data.friendlies, withdrawn: data.withdrawn });
    for (const a of q.toAnnounce) data = startMatch(data, a.match.id, a.table);
    view = computeView(data);
    q = buildQueue(view, 12, { players, friendlies: data.friendlies, withdrawn: data.withdrawn });
    expect(q.suggestions.length).toBe(2);
    const s = q.suggestions[0];
    data = startFriendly(data, s.a, s.b, s.table);
    // un match officiel qui appelle un joueur en amical signale l'amical à arrêter
    const official = view.matches.find((m) => m.status === 'live')!;
    data = recordResult(data, official.id, { a: official.a!, b: official.b!, setsA: 3, setsB: 0 });
    view = computeView(data);
    q = buildQueue(view, 12, { players, friendlies: data.friendlies, withdrawn: data.withdrawn });
    const blocked = q.toAnnounce.find((a) => a.friendlies.length > 0);
    if (blocked) expect([blocked.friendlies[0].a, blocked.friendlies[0].b]).toEqual([s.a, s.b]);
    expect(q.friendlies).toHaveLength(1);
    data = endFriendly(data, data.friendlies![0].id, s.a);
    q = buildQueue(computeView(data), 12, { players, friendlies: data.friendlies, withdrawn: data.withdrawn });
    expect(q.friendlies).toHaveLength(0);
  });
});

describe('formule conseillée', () => {
  it('formule calculée (poules + tableau) dès 3 joueurs', () => {
    expect(recommendFormat(2)).toEqual({ choice: 'bracket' });
    expect(recommendFormat(4)).toEqual({ choice: 'pools_bracket' });
    expect(recommendFormat(6)).toEqual({ choice: 'pools_bracket' });
    expect(recommendFormat(7)).toEqual({ choice: 'pools_bracket' });
    expect(recommendFormat(9)).toEqual({ choice: 'pools_bracket' });
  });
});
