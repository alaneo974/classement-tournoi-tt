import { describe, expect, it } from 'vitest';
import { buildBracket, compressPlaces, seedPositions, staticByes, prefersBarrage } from './bracket';
import type { OddPolicy } from './types';

describe('placement des têtes de série', () => {
  it('suit le schéma standard', () => {
    expect(seedPositions(2)).toEqual([1, 2]);
    expect(seedPositions(4)).toEqual([1, 4, 2, 3]);
    expect(seedPositions(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });
});

describe('barrages ou exemptions', () => {
  it('privilégie les barrages quand ils sont moins nombreux (ou autant) que les exemptions', () => {
    expect(prefersBarrage(17, 'auto')).toBe(true); // 1 barrage plutôt que 15 exemptions
    expect(prefersBarrage(24, 'auto')).toBe(true); // 8 / 8 → barrages
    expect(prefersBarrage(28, 'auto')).toBe(false); // 12 barrages contre 4 exemptions
    expect(prefersBarrage(16, 'auto')).toBe(false);
    expect(prefersBarrage(28, 'barrage')).toBe(true);
    expect(prefersBarrage(17, 'byes')).toBe(false);
  });

  it('les barrages opposent les têtes de série les plus basses', () => {
    const plan = buildBracket(10, true, 'barrage');
    const prelims = plan.nodes.filter((n) => n.kind === 'prelim');
    expect(prelims.map((n) => [n.a, n.b])).toEqual([
      [
        { t: 'seed', seed: 7 },
        { t: 'seed', seed: 10 },
      ],
      [
        { t: 'seed', seed: 8 },
        { t: 'seed', seed: 9 },
      ],
    ]);
  });

  it('les exemptions vont aux meilleures têtes de série', () => {
    const plan = buildBracket(13, true, 'byes');
    const isBye = staticByes(plan);
    const exempted = plan.nodes
      .filter((n) => isBye(n.a) !== isBye(n.b) && (n.a.t === 'seed' || n.b.t === 'seed'))
      .map((n) => (n.a.t === 'seed' ? n.a.seed : n.b.t === 'seed' ? n.b.seed : 0))
      .sort((a, b) => a - b);
    expect(exempted).toEqual([1, 2, 3]);
  });
});

const policies: OddPolicy[] = ['auto', 'barrage', 'byes'];

describe('tableau à classement intégral', () => {
  it('attribue une place unique de 1 à n à chaque joueur, de 2 à 32 joueurs', () => {
    for (let n = 2; n <= 32; n++) {
      for (const pol of policies) {
        const plan = buildBracket(n, true, pol);
        const map = compressPlaces(plan);
        const places = [...map.values()];
        expect(places).toHaveLength(n);
        expect(places.every((p) => p.lo === p.hi)).toBe(true);
        expect(places.map((p) => p.lo).sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
      }
    }
  });

  it('32 joueurs : 80 matchs, tous joués', () => {
    const plan = buildBracket(32, true, 'auto');
    expect(plan.nodes).toHaveLength(80);
  });
});

describe('élimination directe simple', () => {
  it('les perdants d’un même tour sont ex æquo, les plages couvrent 1..n', () => {
    for (let n = 2; n <= 32; n++) {
      for (const pol of policies) {
        const plan = buildBracket(n, false, pol);
        const ranges = [...compressPlaces(plan).values()];
        expect(ranges).toHaveLength(n);
        const sorted = ranges.sort((a, b) => a.lo - b.lo);
        let next = 1;
        let i = 0;
        while (i < sorted.length) {
          const r = sorted[i];
          expect(r.lo).toBe(next);
          const same = sorted.filter((x) => x.lo === r.lo);
          expect(same.every((x) => x.hi === r.hi)).toBe(true);
          expect(r.hi - r.lo + 1).toBe(same.length);
          next = r.hi + 1;
          i += same.length;
        }
        expect(next).toBe(n + 1);
      }
    }
  });

  it('16 joueurs : 15 matchs, perdants de quarts classés 5es ex æquo', () => {
    const plan = buildBracket(16, false, 'auto');
    expect(plan.nodes).toHaveLength(15);
    const ranges = [...compressPlaces(plan).values()];
    expect(ranges.filter((r) => r.lo === 5 && r.hi === 8)).toHaveLength(4);
    expect(ranges.filter((r) => r.lo === 3 && r.hi === 4)).toHaveLength(2);
  });
});
