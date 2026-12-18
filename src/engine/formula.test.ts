/** Formule calculée : temps disponible, égalité du nombre de matchs, barrages au choix, matchs plus longs à la fin. */
import { describe, expect, it } from 'vitest';
import { formatsText, planFormula, type PlanConstraints } from './formula';
import { buildQueue } from './scheduler';
import { makeEntrants, playRandom, simulate } from './testing';
import { computeView, createTournament, DEFAULT_CONFIG, formulaConfig, removeEntrant } from './tournament';
import { mulberry32 } from './rng';
import type { TournamentData } from './types';

const constraints = (minutes: number, barrage: boolean): PlanConstraints => ({ minutes, barrage });

/** Matchs joués par joueur (hors matchs de départage d'une égalité). */
function playedPerPlayer(data: TournamentData): Map<string, number> {
  const view = computeView(data);
  const out = new Map(data.entrants.map((e) => [e.id, 0]));
  for (const m of view.matches) {
    if (m.phase === 'pool_barrage' || !(m.status === 'done' || m.status === 'walkover')) continue;
    for (const p of [m.a, m.b]) if (p) out.set(p, (out.get(p) ?? 0) + 1);
  }
  return out;
}

describe('formule calculée', () => {
  it('4 joueurs, 1 heure : poule puis matchs de classement, 4 matchs chacun', () => {
    const plan = planFormula(4, 2, constraints(60, false))!;
    expect(plan.best.fits).toBe(true);
    expect(plan.best.matchesMin).toBe(4);
    expect(plan.best.matchesMax).toBe(4);
  });

  it('tableau supérieur de 4 et partie basse de 4 : même nombre de matchs pour tous (hors barrage)', () => {
    const plan = planFormula(8, 4, constraints(90, true))!;
    const o = plan.best;
    expect(o.layout.barrage).toBe(true);
    expect(o.matchesMax - o.matchesMin).toBeLessThanOrEqual(1);
  });

  it('les matchs ne raccourcissent jamais d’un tour à l’autre', () => {
    for (const n of [6, 9, 12, 16, 20, 24, 32]) {
      for (const minutes of [60, 120, 180]) {
        const f = planFormula(n, 4, constraints(minutes, true))!.best.formula;
        for (let i = 1; i < f.formats.length; i++) expect(f.formats[i]).toBeGreaterThanOrEqual(f.formats[i - 1]);
      }
    }
  });

  it('plus de temps : au moins autant de matchs ou des matchs plus longs', () => {
    const short = planFormula(16, 4, constraints(90, true))!.best;
    const long = planFormula(16, 4, constraints(240, true))!.best;
    expect(long.duration).toBeGreaterThan(short.duration);
    expect(short.duration).toBeLessThanOrEqual(90);
    expect(long.duration).toBeLessThanOrEqual(240);
  });

  it('progression d’un cran au plus d’un tour à l’autre (jamais 1 set puis 4 sets gagnants)', () => {
    const LEVEL: Record<number, number> = { 1: 0, 3: 1, 5: 2, 7: 3 };
    for (const n of [4, 6, 8, 10, 12, 16, 20, 24, 32]) {
      for (const tables of [2, 4, 8]) {
        for (const minutes of [45, 60, 90, 120, 180, 240, 360]) {
          for (const barrage of [true, false]) {
            const f = planFormula(n, tables, constraints(minutes, barrage))!.best.formula;
            for (let i = 1; i < f.formats.length; i++) {
              const step = LEVEL[f.formats[i]] - LEVEL[f.formats[i - 1]];
              expect(step, `n=${n} ${tables} tables ${minutes} min : ${formatsText(f)}`).toBeGreaterThanOrEqual(0);
              expect(step, `n=${n} ${tables} tables ${minutes} min : ${formatsText(f)}`).toBeLessThanOrEqual(1);
            }
          }
        }
      }
    }
  });

  it('8 joueurs, 4 tables, 1 h 30 : 1 set en poule, puis 2 sets gagnants, puis 3 sets gagnants', () => {
    const f = planFormula(8, 4, constraints(90, false))!.best.formula;
    expect(f.formats[0]).toBe(1);
    expect(f.formats).toContain(3);
    expect(f.formats[f.formats.length - 1]).toBe(5);
  });

  it('jamais plus de 4 sets gagnants, et seulement au dernier tour', () => {
    for (const n of [4, 8, 16, 24]) {
      const f = planFormula(n, 8, constraints(480, true))!.best.formula;
      expect(Math.max(...f.formats)).toBeLessThanOrEqual(7);
      expect(f.formats.slice(0, -1).every((bo) => bo <= 5)).toBe(true);
    }
  });

  it('texte des formats', () => {
    expect(formatsText({ poolCount: 4, barrage: true, cut: 1, tiers: 2, formats: [1, 1, 3, 5] })).toBe(
      'Poules, barrages : 1 set · Tour 1 : 2 sets gagnants · Tour 2 : 3 sets gagnants',
    );
    expect(formatsText({ poolCount: 4, barrage: false, cut: 1, tiers: 2, formats: [1, 1, 1, 5] })).toBe('Poules, tours 1 et 2 : 1 set · Tour 3 : 3 sets gagnants');
    expect(formatsText({ poolCount: 1, barrage: false, cut: 1, tiers: 0, formats: [3] })).toBe(
      'Poules : 2 sets gagnants',
    );
  });

  for (const barrage of [true, false]) {
    it(`simulation complète de 3 à 40 joueurs ${barrage ? 'avec' : 'sans'} barrages : places 1 à N, matchs à un près`, () => {
      for (let n = 3; n <= 40; n++) {
        for (const minutes of [75, 150, 240]) {
          const tables = Math.max(2, Math.floor(n / 4));
          const plan = planFormula(n, tables, constraints(minutes, barrage))!;
          const config = formulaConfig({ ...DEFAULT_CONFIG, tables }, plan.best.formula, constraints(minutes, barrage));
          const { data } = simulate(config, n, { seed: n * 31 + minutes });
          const view = computeView(data);
          expect(view.complete, `n=${n}`).toBe(true);
          expect(view.standings!.map((s) => s.place)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
          const counts = [...playedPerPlayer(data).values()];
          expect(Math.min(...counts), `n=${n} ${minutes} min`).toBeGreaterThanOrEqual(plan.best.matchesMin);
          expect(Math.max(...counts), `n=${n} ${minutes} min`).toBeLessThanOrEqual(plan.best.matchesMax);
          // la longueur des matchs suit la formule
          expect(view.pools.every((p) => p.matches.every((m) => m.phase !== 'pool' || m.bestOf === plan.best.formula.formats[0]))).toBe(true);
        }
      }
    });
  }

  it('un joueur absent : la formule est recalculée pour n − 1', () => {
    const plan = planFormula(12, 4, constraints(120, true))!;
    const config = formulaConfig({ ...DEFAULT_CONFIG, tables: 4 }, plan.best.formula, constraints(120, true));
    const data = createTournament(config, makeEntrants(12), mulberry32(1));
    const after = removeEntrant(data, data.entrants[5].id, mulberry32(2));
    expect(after.config.formula!.players).toBe(11);
    expect(after.pools.flat()).toHaveLength(11);
  });
});

describe('matchs amicaux', () => {
  it('ne propose jamais deux joueurs qui viennent de s’affronter ou se sont déjà rencontrés', () => {
    const plan = planFormula(8, 4, constraints(120, false))!;
    const config = formulaConfig({ ...DEFAULT_CONFIG, tables: 8 }, plan.best.formula, constraints(120, false));
    const rand = mulberry32(3);
    let data = createTournament(config, makeEntrants(8), rand);
    const players = data.entrants.map((e) => e.id);
    // un seul match officiel joué ; tous les autres joueurs sont occupés ou à table
    const first = computeView(data).matches.find((m) => m.status === 'ready')!;
    data = playRandom(data, first, rand, false);
    const view = computeView(data);
    const q = buildQueue(view, 8, { players, friendlies: data.friendlies, withdrawn: data.withdrawn });
    const met = new Set(view.matches.filter((m) => m.a && m.b).map((m) => [m.a, m.b].sort().join('|')));
    for (const s of q.suggestions) expect(met.has([s.a, s.b].sort().join('|'))).toBe(false);
    expect(q.suggestions.some((s) => [s.a, s.b].sort().join('|') === [first.a, first.b].sort().join('|'))).toBe(false);
  });
});
