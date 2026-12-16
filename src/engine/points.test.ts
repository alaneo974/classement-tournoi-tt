import { describe, expect, it } from 'vitest';
import { curveFactor, effectiveRange, pointsForPlace, pointsForRange, validateScales, type NamedScale } from './points';

const scale = (maxPoints: number, minPoints: number, coefficient = 1, curve: 'wtt' | 'linear' = 'wtt') => ({ maxPoints, minPoints, coefficient, curve });

describe('courbe de points', () => {
  it('donne max au 1er et min au dernier, quel que soit le nombre de joueurs', () => {
    for (let n = 2; n <= 32; n++) {
      for (const curve of ['wtt', 'linear'] as const) {
        const s = scale(1000, 100, 1, curve);
        expect(pointsForPlace(1, n, s)).toBe(1000);
        expect(pointsForPlace(n, n, s)).toBe(100);
      }
    }
  });

  it('est strictement décroissante (ou égale après arrondi) avec la place', () => {
    for (let n = 2; n <= 32; n++) {
      for (const curve of ['wtt', 'linear'] as const) {
        const s = scale(1000, 100, 1.5, curve);
        for (let p = 1; p < n; p++) expect(pointsForPlace(p, n, s)).toBeGreaterThanOrEqual(pointsForPlace(p + 1, n, s));
        for (let p = 1; p < n; p++) expect(curveFactor(p, n, curve)).toBeGreaterThan(curveFactor(p + 1, n, curve));
      }
    }
  });

  it('la courbe WTT est dégressive : l’écart 1er-2e dépasse l’écart avant-dernier-dernier', () => {
    const s = scale(1000, 0);
    const n = 16;
    expect(pointsForPlace(1, n, s) - pointsForPlace(2, n, s)).toBeGreaterThan(pointsForPlace(n - 1, n, s) - pointsForPlace(n, n, s));
  });

  it('linéaire : points régulièrement espacés', () => {
    const s = scale(100, 10, 1, 'linear');
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((p) => pointsForPlace(p, 10, s))).toEqual([100, 90, 80, 70, 60, 50, 40, 30, 20, 10]);
  });

  it('applique le coefficient', () => {
    expect(pointsForPlace(1, 8, scale(100, 10, 2))).toBe(200);
    expect(effectiveRange(scale(100, 10, 1.5))).toEqual({ max: 150, min: 15 });
  });

  it('un joueur seul reçoit le maximum', () => {
    expect(pointsForPlace(1, 1, scale(500, 50))).toBe(500);
  });

  it('les ex æquo reçoivent la moyenne des places couvertes', () => {
    const s = scale(100, 10, 1, 'linear');
    expect(pointsForRange(5, 8, 10, s)).toBe(Math.round((60 + 50 + 40 + 30) / 4));
    expect(pointsForRange(3, 3, 10, s)).toBe(pointsForPlace(3, 10, s));
  });
});

describe('validation des plages de points', () => {
  const g = (id: string, max: number, min: number, coefficient = 1): NamedScale => ({ id, name: id, maxPoints: max, minPoints: min, coefficient, curve: 'wtt' });

  it('accepte des plages disjointes ordonnées', () => {
    expect(validateScales([g('A', 1000, 500), g('B', 400, 200), g('C', 150, 10)])).toEqual([]);
  });

  it('autorise le chevauchement entre groupes consécutifs', () => {
    expect(validateScales([g('A', 1000, 400), g('B', 500, 100)])).toEqual([]);
    expect(validateScales([g('A', 1000, 400), g('B', 400, 100)])).toEqual([]);
    expect(validateScales([g('A', 100, 50, 1), g('B', 200, 10, 1)])).toEqual([]);
  });

  it('signale les barèmes invalides', () => {
    const issues = validateScales([g('A', 100, 200), g('B', 50, -1), g('C', 10, 1, 0)]);
    expect(issues.filter((i) => i.kind === 'invalid')).toHaveLength(3);
  });
});
