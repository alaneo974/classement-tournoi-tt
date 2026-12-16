import { describe, expect, it } from 'vitest';
import { bracketPoolSizes, defaultPoolCount, poolShapeWarnings, poolSizes, possiblePoolCounts, rankPool, roundRobinPairs, sizesFor, snakeDraw } from './pools';
import type { MatchResult } from './types';

describe('répartition automatique en poules', () => {
  it('produit des poules de 3 à 6, équilibrées, pour 3 à 32 joueurs', () => {
    for (let n = 3; n <= 32; n++) {
      const s = poolSizes(n);
      expect(s.reduce((a, b) => a + b, 0)).toBe(n);
      expect(Math.min(...s)).toBeGreaterThanOrEqual(3);
      expect(Math.max(...s)).toBeLessThanOrEqual(6);
      expect(Math.max(...s) - Math.min(...s)).toBeLessThanOrEqual(1);
      // dès 6 joueurs, on peut toujours n'avoir que des poules de 3 ou 4
      if (n >= 6) expect(s.every((x) => x === 3 || x === 4)).toBe(true);
    }
  });

  it('traite proprement les cas types', () => {
    expect(poolSizes(3)).toEqual([3]);
    expect(poolSizes(4)).toEqual([4]);
    expect(poolSizes(5)).toEqual([5]);
    expect(poolSizes(6)).toEqual([3, 3]);
    expect(poolSizes(7)).toEqual([3, 4]);
    expect(poolSizes(11)).toEqual([3, 4, 4]);
    expect(poolSizes(12)).toEqual([4, 4, 4]);
    expect(poolSizes(17)).toEqual([3, 3, 3, 4, 4]);
    expect(poolSizes(24)).toEqual([4, 4, 4, 4, 4, 4]);
    expect(poolSizes(32)).toEqual([4, 4, 4, 4, 4, 4, 4, 4]);
  });

  it('respecte un nombre de poules imposé', () => {
    expect(poolSizes(10, 2)).toEqual([5, 5]);
    expect(possiblePoolCounts(12)).toEqual([2, 3, 4]);
  });
});

/** Tableau de la règle par défaut : nombre de joueurs → nombre de poules. */
const expectedPools = (n: number) => (n <= 5 ? 1 : n <= 11 ? 2 : n <= 24 ? 4 : n <= 48 ? 8 : 16);

describe('poules + tableau : priorité à 4 poules', () => {
  it('suit le tableau de la règle pour chaque N de 3 à 96', () => {
    for (let n = 3; n <= 96; n++) {
      expect(defaultPoolCount(n)).toBe(expectedPools(n));
      const s = bracketPoolSizes(n);
      expect(s).toHaveLength(expectedPools(n));
      expect(s.reduce((a, b) => a + b, 0)).toBe(n);
      expect(Math.min(...s)).toBeGreaterThanOrEqual(3);
      expect(Math.max(...s)).toBeLessThanOrEqual(6);
      expect(Math.max(...s) - Math.min(...s)).toBeLessThanOrEqual(1);
      // les plus grandes poules sont les dernières
      expect([...s].sort((a, b) => a - b)).toEqual(s);
    }
  });

  it('accepte des tailles mixtes 3/4, 4/5 et 5/6', () => {
    expect(bracketPoolSizes(14)).toEqual([3, 3, 4, 4]);
    expect(bracketPoolSizes(18)).toEqual([4, 4, 5, 5]);
    expect(bracketPoolSizes(23)).toEqual([5, 6, 6, 6]);
    expect(bracketPoolSizes(9)).toEqual([4, 5]);
    expect(bracketPoolSizes(33)).toEqual([4, 4, 4, 4, 4, 4, 4, 5]);
  });

  it('est paramétrable (cible, tailles min et max)', () => {
    expect(defaultPoolCount(12, { target: 2, min: 3, max: 6 })).toBe(2);
    // ni 4 ni 8 poules ne conviennent : nombre valide le plus proche de la cible
    expect(defaultPoolCount(20, { target: 4, min: 3, max: 4 })).toBe(5);
    expect(defaultPoolCount(16, { target: 8, min: 2, max: 6 })).toBe(8);
  });

  it('respecte un nombre de poules forcé, même impair', () => {
    expect(bracketPoolSizes(15, 3)).toEqual([5, 5, 5]);
    expect(bracketPoolSizes(16, 5)).toEqual([3, 3, 3, 3, 4]);
    expect(possiblePoolCounts(16)).toEqual([3, 4, 5]);
  });

  it('avertit quand une composition manuelle sort de la règle', () => {
    expect(poolShapeWarnings([['a', 'b', 'c'], ['d', 'e', 'f', 'g']])).toEqual([]);
    const w = poolShapeWarnings([['a', 'b', 'c'], ['d', 'e', 'f', 'g', 'h', 'i', 'j']]);
    expect(w.some((x) => x.includes('poule B compte 7'))).toBe(true);
    expect(w.some((x) => x.includes('déséquilibrées'))).toBe(true);
  });

  it('serpentin : les meilleures têtes de série sont dans les plus petites poules', () => {
    const players = Array.from({ length: 18 }, (_, i) => `p${i + 1}`);
    const pools = snakeDraw(players, sizesFor(18, 4));
    expect(pools.map((p) => p.length)).toEqual([4, 4, 5, 5]);
    expect(pools.map((p) => p[0])).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(pools.flat().sort()).toEqual([...players].sort());
  });
});

describe('tirage en serpentin', () => {
  it('répartit les têtes de série dans des poules différentes', () => {
    const players = Array.from({ length: 11 }, (_, i) => `p${i + 1}`);
    const pools = snakeDraw(players, poolSizes(11));
    expect(pools).toEqual([
      ['p1', 'p6', 'p7'],
      ['p2', 'p5', 'p8', 'p11'],
      ['p3', 'p4', 'p9', 'p10'],
    ]);
    // têtes de série 1..k : une par poule
    const k = pools.length;
    for (let s = 1; s <= k; s++) expect(pools[s - 1][0]).toBe(`p${s}`);
    // 2e ligne en sens inverse
    expect(pools[k - 1][1]).toBe(`p${k + 1}`);
    expect(pools[0][1]).toBe(`p${2 * k}`);
    expect(pools.map((p) => p.length)).toEqual(poolSizes(11));
    expect(new Set(pools.flat()).size).toBe(11);
  });

  it('ne perd ni ne duplique aucun joueur, de 3 à 32', () => {
    for (let n = 3; n <= 32; n++) {
      const players = Array.from({ length: n }, (_, i) => `p${i}`);
      const pools = snakeDraw(players, poolSizes(n));
      expect(pools.flat().sort()).toEqual([...players].sort());
    }
  });
});

describe('ordre des matchs de poule', () => {
  it('chaque paire se rencontre exactement une fois', () => {
    for (let n = 2; n <= 8; n++) {
      const pairs = roundRobinPairs(n);
      expect(pairs).toHaveLength((n * (n - 1)) / 2);
      expect(new Set(pairs.map(([a, b]) => `${a}-${b}`)).size).toBe(pairs.length);
    }
  });

  it('poule de 4 : personne ne joue deux matchs de suite au sein d’un tour', () => {
    const pairs = roundRobinPairs(4);
    for (let r = 0; r < 3; r++) {
      const [x, y] = [pairs[2 * r], pairs[2 * r + 1]];
      expect(new Set([...x, ...y]).size).toBe(4);
    }
  });
});

const r = (a: string, b: string, setsA: number, setsB: number, sets?: [number, number][]): MatchResult => ({ a, b, setsA, setsB, at: 0, sets: sets?.map(([x, y]) => ({ a: x, b: y })) });

describe('départage en poule', () => {
  it('classe d’abord au nombre de victoires', () => {
    const res = [r('A', 'B', 3, 0), r('A', 'C', 3, 0), r('B', 'C', 3, 2)];
    expect(rankPool(['C', 'B', 'A'], res).order).toEqual(['A', 'B', 'C']);
  });

  it('puis à la différence de manches', () => {
    // A, B, C : 1 victoire chacun (cycle) ; D perd tout
    const res = [r('A', 'B', 3, 0), r('B', 'C', 3, 1), r('C', 'A', 3, 2), r('A', 'D', 0, 3), r('B', 'D', 0, 3), r('C', 'D', 0, 3)];
    // D gagne tout : 3 victoires. A : +3 -3 +2... calcul : A sets 3+2+0=5 / 0+3+3=6 → -1 ; B : 0+3+0=3 / 3+1+3=7 → -4 ; C : 1+3+0=4 / 3+2+3=8 → -4
    const { order, unresolved } = rankPool(['A', 'B', 'C', 'D'], res);
    expect(order[0]).toBe('D');
    expect(order[1]).toBe('A');
    // B et C : même différence de manches, pas de points → confrontation directe : B a battu C
    expect(order.slice(2)).toEqual(['B', 'C']);
    expect(unresolved).toEqual([]);
  });

  it('puis à la différence de points quand le détail des manches est connu', () => {
    const res = [
      r('A', 'B', 3, 1, [[11, 9], [11, 9], [9, 11], [11, 9]]),
      r('B', 'C', 3, 1, [[11, 2], [11, 2], [2, 11], [11, 2]]),
      r('C', 'A', 3, 1, [[11, 5], [11, 5], [5, 11], [11, 5]]),
    ];
    // tous 1 victoire, différence de manches 0 → différence de points
    const { order, unresolved } = rankPool(['A', 'B', 'C'], res);
    expect(unresolved).toEqual([]);
    // B : -4 contre A, +18 contre C → +14 ; C : -18 + 12 → -6 ; A : +4 - 12 → -8
    expect(order).toEqual(['B', 'C', 'A']);
  });

  it('signale une égalité parfaite non départageable et accepte une décision (tirage/barrage)', () => {
    const res = [r('A', 'B', 3, 1), r('B', 'C', 3, 1), r('C', 'A', 3, 1)];
    const first = rankPool(['A', 'B', 'C'], res);
    expect(first.unresolved).toHaveLength(1);
    expect(first.unresolved[0].sort()).toEqual(['A', 'B', 'C']);
    const decided = rankPool(['A', 'B', 'C'], res, () => ['C', 'A', 'B']);
    expect(decided.order).toEqual(['C', 'A', 'B']);
    expect(decided.unresolved).toEqual([]);
  });

  it('la confrontation directe départage deux joueurs à égalité', () => {
    // A et B : 2 victoires, même diff de manches ; A a battu B
    const res = [r('A', 'B', 3, 2), r('A', 'C', 0, 3), r('A', 'D', 3, 0), r('B', 'C', 3, 0), r('B', 'D', 3, 1), r('C', 'D', 0, 3)];
    const { order } = rankPool(['A', 'B', 'C', 'D'], res);
    const ia = order.indexOf('A');
    const ib = order.indexOf('B');
    // diff manches : A 3+0+3=6/2+3+0=5 → +1 ; B 2+3+3=8/3+0+1=4 → +4 → B devant A ici
    expect(ib).toBeLessThan(ia);
  });
});
