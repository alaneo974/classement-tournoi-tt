/**
 * Barème de points façon WTT : chaque groupe (niveau de tournoi) a une plage de points
 * [min, max] et un coefficient. Le 1er reçoit max × coef, le dernier min × coef, les
 * places intermédiaires suivent une courbe décroissante.
 */
export type Curve = 'wtt' | 'linear';

export interface Scale {
  maxPoints: number;
  minPoints: number;
  coefficient: number;
  curve: Curve;
}

/** Exposant de la courbe dégressive : chaque fois que la place double, on garde ~60 % des points. */
const WTT_ALPHA = -Math.log2(0.6);

/** Valeur entre 0 (dernier) et 1 (premier) pour une place donnée parmi n joueurs. */
export function curveFactor(place: number, n: number, curve: Curve): number {
  if (n <= 1) return 1;
  if (place <= 1) return 1;
  if (place >= n) return 0;
  if (curve === 'linear') return (n - place) / (n - 1);
  const f = (p: number) => Math.pow(p, -WTT_ALPHA);
  return (f(place) - f(n)) / (1 - f(n));
}

/** Points (arrondis) attribués pour une place unique. */
export function pointsForPlace(place: number, n: number, scale: Scale): number {
  const base = scale.minPoints + (scale.maxPoints - scale.minPoints) * curveFactor(place, n, scale.curve);
  return Math.round(base * scale.coefficient);
}

/**
 * Points pour des ex æquo occupant les places lo..hi (ex. perdants de quarts = 5..8) :
 * tous reçoivent la moyenne arrondie des points de ces places.
 */
export function pointsForRange(lo: number, hi: number, n: number, scale: Scale): number {
  let sum = 0;
  for (let p = lo; p <= hi; p++) sum += pointsForPlace(p, n, scale);
  return Math.round(sum / (hi - lo + 1));
}

export function effectiveRange(scale: Scale): { max: number; min: number } {
  return { max: Math.round(scale.maxPoints * scale.coefficient), min: Math.round(scale.minPoints * scale.coefficient) };
}

export interface NamedScale extends Scale {
  id: string;
  name: string;
}

export type ScaleIssue = { kind: 'invalid'; groupId: string; message: string };

/**
 * Vérifie chaque barème. Les plages de points de groupes différents peuvent se chevaucher :
 * le 1er d'un groupe plus faible peut gagner autant, ou plus, que le dernier du groupe supérieur.
 */
export function validateScales(groups: NamedScale[]): ScaleIssue[] {
  const issues: ScaleIssue[] = [];
  for (const g of groups) {
    if (!Number.isFinite(g.maxPoints) || !Number.isFinite(g.minPoints) || !Number.isFinite(g.coefficient)) {
      issues.push({ kind: 'invalid', groupId: g.id, message: `${g.name} : valeurs numériques invalides.` });
    } else if (g.coefficient <= 0) {
      issues.push({ kind: 'invalid', groupId: g.id, message: `${g.name} : le coefficient doit être positif.` });
    } else if (g.minPoints < 0) {
      issues.push({ kind: 'invalid', groupId: g.id, message: `${g.name} : les points minimum ne peuvent pas être négatifs.` });
    } else if (g.minPoints > g.maxPoints) {
      issues.push({ kind: 'invalid', groupId: g.id, message: `${g.name} : le minimum (${g.minPoints}) dépasse le maximum (${g.maxPoints}).` });
    }
  }
  return issues;
}
