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

export type ScaleIssue =
  | { kind: 'invalid'; groupId: string; message: string }
  | { kind: 'overlap'; strongId: string; weakId: string; message: string };

/** Vérifie chaque barème et l'absence de chevauchement entre groupes consécutifs (ordre : du plus fort au plus faible). */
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
  for (let i = 0; i + 1 < groups.length; i++) {
    const strong = groups[i];
    const weak = groups[i + 1];
    const s = effectiveRange(strong);
    const w = effectiveRange(weak);
    if (s.min <= w.max) {
      issues.push({
        kind: 'overlap',
        strongId: strong.id,
        weakId: weak.id,
        message: `Chevauchement : le dernier de « ${strong.name} » reçoit ${s.min} pts, mais le 1er de « ${weak.name} » en reçoit ${w.max}. Il faut que ${s.min} > ${w.max}.`,
      });
    }
  }
  return issues;
}

/**
 * Corrige automatiquement les chevauchements en abaissant les barèmes des groupes plus faibles
 * (en conservant la proportion min/max de chaque groupe). Renvoie une copie.
 */
export function autoFixScales<T extends NamedScale>(groups: T[]): T[] {
  const out = groups.map((g) => ({ ...g }));
  for (const g of out) {
    if (g.minPoints < 0) g.minPoints = 0;
    if (g.minPoints > g.maxPoints) [g.minPoints, g.maxPoints] = [g.maxPoints, g.minPoints];
    if (!(g.coefficient > 0)) g.coefficient = 1;
  }
  for (let i = 0; i + 1 < out.length; i++) {
    const strong = out[i];
    const weak = out[i + 1];
    const limit = effectiveRange(strong).min - 1; // max effectif autorisé pour le groupe faible
    if (effectiveRange(weak).max <= limit) continue;
    if (limit < 0) {
      // Impossible de descendre sous zéro : on remonte le groupe fort d'un cran.
      strong.minPoints = Math.ceil((effectiveRange(weak).max + 1) / strong.coefficient);
      if (strong.maxPoints < strong.minPoints) strong.maxPoints = strong.minPoints;
      continue;
    }
    const ratio = weak.maxPoints > 0 ? weak.minPoints / weak.maxPoints : 0;
    let newMax = Math.floor(limit / weak.coefficient);
    while (newMax > 0 && Math.round(newMax * weak.coefficient) > limit) newMax--;
    weak.maxPoints = Math.max(0, newMax);
    weak.minPoints = Math.min(weak.maxPoints, Math.max(0, Math.round(weak.maxPoints * ratio)));
  }
  return out;
}
