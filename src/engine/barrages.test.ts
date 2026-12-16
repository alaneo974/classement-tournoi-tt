import { describe, expect, it } from 'vitest';
import { barragePairs, barrageRanks, directCount, poolStrengthOrder, relegatedCount, structureFor } from './barrages';
import { bracketPoolSizes } from './pools';

describe('qualification selon la taille de chaque poule', () => {
  it('poule de 3 ou 4 : 1 qualifié d’office, 2e et 3e en barrage', () => {
    for (const s of [3, 4]) {
      expect(directCount(s)).toBe(1);
      expect(barrageRanks(s)).toEqual({ h: 2, l: 3 });
    }
    expect(relegatedCount(3)).toBe(0);
    expect(relegatedCount(4)).toBe(1);
  });

  it('poule de 5 ou 6 : 2 qualifiés d’office, 3e et 4e en barrage', () => {
    for (const s of [5, 6]) {
      expect(directCount(s)).toBe(2);
      expect(barrageRanks(s)).toEqual({ h: 3, l: 4 });
    }
    expect(relegatedCount(5)).toBe(1);
    expect(relegatedCount(6)).toBe(2);
  });

  it('chaque poule fournit exactement 2 barragistes, quelle que soit sa taille', () => {
    for (const s of [3, 4, 5, 6]) expect(s - directCount(s) - relegatedCount(s)).toBe(2);
  });

  it('structure : tailles des tableaux supérieur et inférieur', () => {
    // 12 joueurs, 4 poules de 3 : 8 en haut, 4 en bas (poule inférieure)
    expect(structureFor([3, 3, 3, 3])).toMatchObject({ upper: 8, lower: 4, barrages: 4, lowerMode: 'pool' });
    // 2 poules de 4 et 2 poules de 5 : 10 en haut
    expect(structureFor([4, 4, 5, 5])).toMatchObject({ direct: 6, upper: 10, lower: 8, lowerMode: 'bracket' });
    expect(structureFor([3, 3])).toMatchObject({ upper: 4, lower: 2, lowerMode: 'match' });
    expect(structureFor([5])).toMatchObject({ upper: 0, lower: 0, barrages: 0 });
    for (let n = 6; n <= 96; n++) {
      const st = structureFor(bracketPoolSizes(n));
      expect(st.upper + st.lower).toBe(n);
      expect(st.barrages).toBe(st.pools);
    }
  });
});

describe('barrages croisés', () => {
  it('4 poules : H1-L4, H4-L1, H2-L3, H3-L2', () => {
    expect(barragePairs(4)).toEqual([
      { h: 0, l: 3 },
      { h: 3, l: 0 },
      { h: 1, l: 2 },
      { h: 2, l: 1 },
    ]);
  });

  it('3 poules : rotation H_a-L_c, H_b-L_a, H_c-L_b', () => {
    expect(barragePairs(3)).toEqual([
      { h: 0, l: 2 },
      { h: 1, l: 0 },
      { h: 2, l: 1 },
    ]);
  });

  it('5 poules : miroir 1-5 puis rotation sur 2, 3, 4', () => {
    expect(barragePairs(5)).toEqual([
      { h: 0, l: 4 },
      { h: 4, l: 0 },
      { h: 1, l: 3 },
      { h: 2, l: 1 },
      { h: 3, l: 2 },
    ]);
  });

  it('pas de barrage avec une seule poule', () => {
    expect(barragePairs(1)).toEqual([]);
  });

  it('de 2 à 16 poules : P barrages, jamais deux joueurs de la même poule, chaque barragiste joue une fois', () => {
    for (let P = 2; P <= 16; P++) {
      const pairs = barragePairs(P);
      expect(pairs).toHaveLength(P);
      for (const p of pairs) expect(p.h).not.toBe(p.l);
      expect(pairs.map((p) => p.h).sort((a, b) => a - b)).toEqual(Array.from({ length: P }, (_, i) => i));
      expect(pairs.map((p) => p.l).sort((a, b) => a - b)).toEqual(Array.from({ length: P }, (_, i) => i));
    }
  });

  it('les poules sont classées par leur meilleure tête de série', () => {
    const seed = new Map(['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => [id, i]));
    expect(poolStrengthOrder([['c', 'f'], ['a', 'e'], ['b', 'd']], seed)).toEqual([1, 2, 0]);
  });
});
