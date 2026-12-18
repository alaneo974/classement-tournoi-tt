/**
 * Formule automatique du format « poules + tableau » (règles version 3).
 *
 * À partir du nombre de joueurs, du nombre de tables, du temps disponible et du choix « avec / sans barrages »,
 * le programme cherche la configuration où :
 * 1. le tournoi tient dans le temps ;
 * 2. chaque joueur fait au moins 4 matchs (si c'est possible) ;
 * 3. tout le monde fait le même nombre de matchs, à un près (les barragistes jouent un match de plus) ;
 * 4. les matchs s'allongent vers la fin (1 set, puis 2 sets gagnants, puis 3…) ;
 * 5. on joue le plus de matchs possible, puis les matchs les plus longs possible.
 */
import { buildClassification, buildSplit, matchesRange, staticByes, type BracketPlan } from './bracket';
import { fitsRule, sizesFor } from './pools';
import type { BestOf } from './types';

/** Forme d'une partie après les poules. */
export type Shape =
  /** `rounds` tours de tableau (vainqueurs en haut, perdants en bas), puis une poule par groupe restant */
  | { kind: 'split'; rounds: number }
  /** tableau à classement intégral avec exemptions ou tours préliminaires (taille quelconque) */
  | { kind: 'bracket' };

export interface Formula {
  poolCount: number;
  barrage: boolean;
  /**
   * Sans barrage : les rangs 1 à `cut` de chaque poule vont dans la partie haute, les autres dans la partie basse.
   * Avec barrage : les rangs 1 à `cut` sont qualifiés d'office, les rangs cut+1 et cut+2 jouent un barrage croisé.
   */
  cut: number;
  /** parties après les poules : 0 (poule unique, rien après), 1 (une seule partie), 2 (haute et basse) */
  tiers: 0 | 1 | 2;
  upper?: Shape;
  lower?: Shape;
  /** longueur des matchs à chaque étape : [poules, (barrages), tour 1 après les poules, tour 2…] */
  formats: BestOf[];
  /** nombre de joueurs pour lequel la formule a été calculée */
  players?: number;
}

export interface PlanConstraints {
  /** temps disponible pour tout le tournoi (minutes) */
  minutes: number;
  barrage: boolean;
}

/** longueurs proposées : 1 set, puis 2, 3 et au plus 4 sets gagnants */
export const LEVELS: BestOf[] = [1, 3, 5, 7];
export const MIN_MATCHES = 4;
/** nombre moyen de sets joués selon la longueur du match (joueurs de niveau proche) */
export const EXPECTED_SETS: Record<BestOf, number> = { 1: 1, 3: 2.4, 5: 3.8, 7: 5.2 };
/** temps fixe par match : annonce, arrivée à la table, échauffement (minutes) */
export const MATCH_OVERHEAD = 2;
/** durée d'un set (minutes), niveau amateur */
export const SET_MINUTES = 4;

export const matchMinutes = (bo: BestOf) => EXPECTED_SETS[bo] * SET_MINUTES + MATCH_OVERHEAD;

/** « 1 set », « 2 sets gagnants »… */
export const formatLabel = (bo: BestOf) => (bo === 1 ? '1 set' : `${(bo + 1) / 2} sets gagnants`);

const log2 = (x: number) => Math.round(Math.log2(x));
const isPow2 = (x: number) => x > 0 && (x & (x - 1)) === 0;
/** nombre de tours d'une poule de g joueurs (méthode du cercle) */
export const poolRounds = (g: number) => (g % 2 ? g : g - 1);

// ------------------------------------------------------------------ disposition (commune au calcul et au moteur)

export interface Layout {
  P: number;
  n: number;
  barrage: boolean;
  cut: number;
  tiers: 0 | 1 | 2;
  upperSize: number;
  lowerSize: number;
  /** qualifiés d'office pour la partie haute */
  direct: number;
  /** joueurs de la partie basse qui n'ont pas joué de barrage */
  relegated: number;
  upperShape?: Shape;
  lowerShape?: Shape;
}

/** Forme valable pour m joueurs (sinon tableau à classement intégral). */
export function validShape(shape: Shape | undefined, m: number): Shape | undefined {
  if (m <= 1) return undefined;
  if (shape?.kind === 'split' && shape.rounds >= 0 && m % 2 ** shape.rounds === 0) return shape;
  if (shape?.kind === 'bracket' && !isPow2(m)) return shape;
  return isPow2(m) ? { kind: 'split', rounds: log2(m) } : { kind: 'bracket' };
}

/** Disposition réelle d'une formule pour des poules données (tient compte d'un tirage modifié à la main). */
export function formulaLayout(f: Formula, sizes: number[]): Layout {
  const P = sizes.length;
  const n = sizes.reduce((a, s) => a + s, 0);
  const minS = Math.min(...sizes);
  let tiers = f.tiers;
  if (tiers === 0 && P > 1) tiers = 1;
  let cut = f.cut;
  let barrage = f.barrage && P >= 2 && tiers === 2;
  if (barrage && cut + 2 > minS) cut = minS - 2;
  if (barrage && cut < 1) barrage = false;
  if (!barrage) cut = Math.max(1, Math.min(cut, Math.max(...sizes) - 1));
  let upperSize = barrage ? cut * P + P : tiers === 2 ? sizes.reduce((a, s) => a + Math.min(cut, s), 0) : tiers === 1 ? n : 0;
  if (tiers === 2 && upperSize >= n) {
    tiers = 1;
    upperSize = n;
  }
  const lowerSize = tiers === 2 ? n - upperSize : 0;
  return {
    P,
    n,
    barrage,
    cut,
    tiers,
    upperSize,
    lowerSize,
    direct: barrage ? cut * P : upperSize,
    relegated: barrage ? lowerSize - P : lowerSize,
    upperShape: validShape(f.upper, upperSize),
    lowerShape: validShape(f.lower, lowerSize),
  };
}

/** Plan d'une partie (tableau ou poules) ; `eligible` : têtes de série qui peuvent être exemptées. */
export function tierPlan(shape: Shape, m: number, eligible: (seed: number) => boolean = () => true): BracketPlan {
  return shape.kind === 'split' ? buildSplit(m, shape.rounds) : buildClassification(m, eligible, false);
}

const planCache = new Map<string, BracketPlan>();
function cachedPlan(shape: Shape, m: number, eligibleKey: string, eligible: (seed: number) => boolean): BracketPlan {
  const key = `${JSON.stringify(shape)}|${m}|${eligibleKey}`;
  let plan = planCache.get(key);
  if (!plan) {
    plan = tierPlan(shape, m, eligible);
    if (planCache.size > 500) planCache.clear();
    planCache.set(key, plan);
  }
  return plan;
}

export function tierPlans(lay: Layout): { upper: BracketPlan | null; lower: BracketPlan | null } {
  return {
    upper: lay.upperShape ? cachedPlan(lay.upperShape, lay.upperSize, lay.barrage ? `u${lay.direct}` : 'all', (s) => !lay.barrage || s <= lay.direct) : null,
    lower: lay.lowerShape ? cachedPlan(lay.lowerShape, lay.lowerSize, lay.barrage ? `l${lay.P}` : 'all', (s) => !lay.barrage || s > lay.P) : null,
  };
}

const rangeCache = new WeakMap<BracketPlan, [number, number]>();
function planRange(plan: BracketPlan): [number, number] {
  let r = rangeCache.get(plan);
  if (!r) {
    r = matchesRange(plan);
    rangeCache.set(plan, r);
  }
  return r;
}

/** Étape d'un match de tableau (profondeur 1 = premier tour après les poules). */
export const nodeStage = (barrage: boolean, depth: number) => (barrage ? 2 : 1) + depth - 1;
/** Étape (longueur des matchs) d'une poule de g joueurs commençant à la profondeur `depth` : celle de son tour du milieu. */
export const groupStage = (barrage: boolean, depth: number, g: number) => nodeStage(barrage, depth) + Math.floor((poolRounds(g) - 1) / 2);
export const formatAt = (formats: BestOf[], stage: number): BestOf => formats[Math.min(stage, formats.length - 1)] ?? 3;

// ------------------------------------------------------------------ estimation

interface Slot {
  key: string;
  stage: number;
  matches: number;
}

function slotsOf(lay: Layout, sizes: number[], plans: { upper: BracketPlan | null; lower: BracketPlan | null }): Slot[] {
  const out: Slot[] = [];
  const add = (key: string, stage: number, matches: number) => matches > 0 && out.push({ key, stage, matches });
  for (const s of sizes) for (let r = 0; r < poolRounds(s); r++) add(`p${r}`, 0, Math.floor(s / 2));
  if (lay.barrage) add('b', 1, lay.P);
  for (const plan of [plans.upper, plans.lower]) {
    if (!plan) continue;
    const isBye = staticByes(plan);
    for (const node of plan.nodes) if (!isBye(node.a) && !isBye(node.b)) add(`t${node.depth}`, nodeStage(lay.barrage, node.depth), 1);
    for (const g of plan.pools) {
      const m = g.srcs.length;
      for (let r = 0; r < poolRounds(m); r++) add(`t${g.depth + r}`, groupStage(lay.barrage, g.depth, m), Math.floor(m / 2));
    }
  }
  return out;
}

/** marge pour les temps morts (annonces, attente d'un joueur, saisie des scores) */
export const SLACK = 1.1;

/**
 * Durée estimée (minutes) : les tables tournent en continu. Un tour dure au moins un match,
 * et au moins le temps de jouer tous ses matchs sur les tables disponibles.
 */
function groupSlots(slots: Slot[]): Slot[][] {
  const bySlot = new Map<string, Slot[]>();
  for (const s of slots) {
    if (!bySlot.has(s.key)) bySlot.set(s.key, []);
    bySlot.get(s.key)!.push(s);
  }
  return [...bySlot.values()];
}

function duration(groups: Slot[][], formats: BestOf[], tables: number): number {
  let total = 0;
  for (const group of groups) {
    const longest = Math.max(...group.map((s) => matchMinutes(formatAt(formats, s.stage))));
    const sum = group.reduce((a, s) => a + s.matches * matchMinutes(formatAt(formats, s.stage)), 0);
    total += Math.max(longest, sum / Math.max(1, tables));
  }
  return total * SLACK;
}

/** Nombre moyen de revanches de poule par joueur (deux joueurs d'une même poule qui se retrouvent après). */
function rematchesPerPlayer(lay: Layout, sizes: number[], plans: { upper: BracketPlan | null; lower: BracketPlan | null }): number {
  let total = 0;
  const tier = (plan: BracketPlan | null, m: number, perPool: (s: number) => number) => {
    if (!plan || m < 2) return;
    const [lo, hi] = planRange(plan);
    const meet = Math.min(1, (lo + hi) / 2 / (m - 1));
    for (const s of sizes) {
      const k = perPool(s);
      total += ((k * (k - 1)) / 2) * meet;
    }
  };
  if (lay.tiers === 1) tier(plans.upper, lay.upperSize, (s) => s);
  if (lay.tiers === 2) {
    const up = (s: number) => (lay.barrage ? lay.cut + 1 : Math.min(lay.cut, s));
    tier(plans.upper, lay.upperSize, up);
    tier(plans.lower, lay.lowerSize, (s) => s - up(s));
  }
  return (2 * total) / Math.max(1, lay.n);
}

/** Nombre de matchs par joueur (min, max), et parmi les joueurs qui ne jouent pas de barrage. */
function matchCounts(lay: Layout, sizes: number[], plans: { upper: BracketPlan | null; lower: BracketPlan | null }) {
  const up = plans.upper ? planRange(plans.upper) : [0, 0];
  const low = plans.lower ? planRange(plans.lower) : [0, 0];
  let min = Infinity;
  let max = 0;
  let nbMin = Infinity;
  let nbMax = 0;
  const see = (lo: number, hi: number, barrage: boolean) => {
    min = Math.min(min, lo);
    max = Math.max(max, hi);
    if (!barrage) {
      nbMin = Math.min(nbMin, lo);
      nbMax = Math.max(nbMax, hi);
    }
  };
  for (const s of sizes) {
    for (let r = 1; r <= s; r++) {
      const base = s - 1;
      if (lay.tiers === 0) see(base, base, false);
      else if (lay.tiers === 1) see(base + up[0], base + up[1], false);
      else if (lay.barrage && r > lay.cut && r <= lay.cut + 2) see(base + 1 + Math.min(up[0], low[0]), base + 1 + Math.max(up[1], low[1]), true);
      else if (r <= lay.cut) see(base + up[0], base + up[1], false);
      else see(base + low[0], base + low[1], false);
    }
  }
  return { min, max, nbSpread: nbMax >= nbMin ? nbMax - nbMin : 0 };
}

// ------------------------------------------------------------------ recherche

export interface PlanOption {
  formula: Formula;
  sizes: number[];
  layout: Layout;
  /** matchs par joueur (min, max) */
  matchesMin: number;
  matchesMax: number;
  /** nombre total de matchs */
  totalMatches: number;
  /** durée estimée (minutes) */
  duration: number;
  fits: boolean;
}

export interface PlanResult {
  best: PlanOption;
  /** autres formules possibles (structures différentes), de la meilleure à la moins bonne */
  options: PlanOption[];
  /** barrages demandés mais impossibles (poule unique) : formule sans barrage */
  barrageIgnored: boolean;
}

/** Formes possibles pour une partie de m joueurs. */
function shapesFor(m: number): (Shape | undefined)[] {
  if (m <= 1) return [undefined];
  if (m === 2) return [{ kind: 'split', rounds: 1 }];
  const out: Shape[] = [];
  for (let r = 0; 2 ** r <= m; r++) {
    if (m % 2 ** r) break;
    const g = m / 2 ** r;
    if (g === 2 || g > 8) continue;
    out.push({ kind: 'split', rounds: r });
  }
  if (!isPow2(m)) out.push({ kind: 'bracket' });
  return out;
}

type Skeleton = Omit<Formula, 'formats'>;

/** Nombres de poules envisagés : poules de 3 à 6 joueurs, ou poule unique jusqu'à 8 joueurs. */
export function formulaPoolCounts(n: number): number[] {
  const out: number[] = [];
  if (n >= 2 && n <= 8) out.push(1);
  for (let k = 2; k <= n; k++) if (fitsRule(n, k)) out.push(k);
  return out;
}

function skeletons(n: number, barrage: boolean): Skeleton[] {
  const out: Skeleton[] = [];
  for (const k of formulaPoolCounts(n)) {
    const sizes = sizesFor(n, k);
    const minS = Math.min(...sizes);
    const maxS = Math.max(...sizes);
    const two = (cut: number, upperSize: number, withBarrage: boolean) => {
      const lowerSize = n - upperSize;
      if (lowerSize <= 0) return;
      for (const upper of shapesFor(upperSize)) for (const lower of shapesFor(lowerSize)) out.push({ poolCount: k, barrage: withBarrage, cut, tiers: 2, upper, lower });
    };
    if (barrage) {
      if (k < 2) continue;
      for (let cut = 1; cut + 2 <= minS; cut++) two(cut, cut * k + k, true);
      continue;
    }
    if (k === 1) out.push({ poolCount: 1, barrage: false, cut: n, tiers: 0 });
    for (const upper of shapesFor(n)) out.push({ poolCount: k, barrage: false, cut: maxS, tiers: 1, upper });
    for (let cut = 1; cut < maxS; cut++) two(cut, sizes.reduce((a, s) => a + Math.min(cut, s), 0), false);
  }
  return out;
}

/**
 * Profils de longueur de match : croissants d'un cran au plus par tour, poules au plus en 3 sets gagnants,
 * 4 sets gagnants seulement au dernier tour.
 */
const profileCache = new Map<number, number[][]>();
function profiles(stages: number): number[][] {
  const cached = profileCache.get(stages);
  if (cached) return cached;
  const out: number[][] = [];
  profileCache.set(stages, out);
  const rec = (acc: number[]) => {
    const i = acc.length;
    if (i === stages) {
      out.push(acc);
      return;
    }
    const from = i ? acc[i - 1] : 0;
    // progression d'un cran au plus d'un tour à l'autre (1 set → 2 sets gagnants → 3 sets gagnants…)
    const maxLevel = Math.min(i ? acc[i - 1] + 1 : 2, i === 0 || i < stages - 1 ? 2 : 3);
    for (let l = from; l <= maxLevel; l++) rec([...acc, l]);
  };
  rec([]);
  return out;
}

type Key = number[];
const better = (x: Key, y: Key) => {
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

interface Scored {
  option: PlanOption;
  key: Key;
}

function evaluate(sk: Skeleton, n: number, tables: number, c: PlanConstraints): Scored | null {
  const sizes = sizesFor(n, sk.poolCount);
  const lay = formulaLayout({ ...sk, formats: [1] }, sizes);
  const plans = tierPlans(lay);
  const counts = matchCounts(lay, sizes, plans);
  const rematches = rematchesPerPlayer(lay, sizes, plans);
  const slots = slotsOf(lay, sizes, plans);
  const stages = Math.max(0, ...slots.map((s) => s.stage)) + 1;
  const totalMatches = slots.reduce((a, s) => a + s.matches, 0);
  const groups = groupSlots(slots);
  // si même les matchs les plus courts ne tiennent pas, seul le profil le plus court compte
  const shortest = Array.from({ length: stages }, () => 0);
  const tooLong = duration(groups, shortest.map((l) => LEVELS[l]), tables) > c.minutes;
  let best: Scored | null = null;
  for (const prof of tooLong ? [shortest] : profiles(stages)) {
    const formats = prof.map((l) => LEVELS[l]);
    const d = duration(groups, formats, tables);
    const fits = d <= c.minutes;
    const avgLevel = slots.reduce((a, s) => a + s.matches * prof[Math.min(s.stage, prof.length - 1)], 0) / Math.max(1, totalMatches);
    const last = prof[prof.length - 1];
    const progression = stages < 2 || last > prof[0] ? 1 : 0;
    const enough = counts.min >= MIN_MATCHES ? 1 : 0;
    const equal = counts.max - counts.min <= 1 ? 1 : 0;
    // dans les temps : égalité à un match près, au moins 4 matchs, matchs plus longs à la fin (3 sets gagnants si possible),
    // puis le plus de matchs nouveaux (hors revanches de poule) et les matchs les plus longs
    const key: Key = fits
      ? [1, equal, enough, counts.nbSpread === 0 ? 1 : 0, last >= 2 ? 1 : 0, progression, counts.min - rematches + avgLevel, d]
      : [0, equal, enough, -d, counts.nbSpread === 0 ? 1 : 0];
    if (!best || better(key, best.key)) {
      best = {
        key,
        option: { formula: { ...sk, formats, players: n }, sizes, layout: lay, matchesMin: counts.min, matchesMax: counts.max, totalMatches, duration: d, fits },
      };
    }
  }
  return best;
}

/** Calcule la formule conseillée (et quelques autres) pour n joueurs. */
export function planFormula(n: number, tables: number, c: PlanConstraints): PlanResult | null {
  if (n < 2) return null;
  let barrageIgnored = false;
  let sks = skeletons(n, c.barrage);
  if (!sks.length && c.barrage) {
    sks = skeletons(n, false);
    barrageIgnored = true;
  }
  const scored = sks.map((sk) => evaluate(sk, n, tables, c)).filter((x): x is Scored => !!x);
  scored.sort((x, y) => (better(x.key, y.key) ? -1 : better(y.key, x.key) ? 1 : 0));
  if (!scored.length) return null;
  // une seule option par « forme » visible (poules, parties, nombre de matchs)
  const seen = new Set<string>();
  const options: PlanOption[] = [];
  for (const s of scored) {
    const o = s.option;
    const sig = `${o.formula.poolCount}|${o.layout.tiers}|${o.layout.upperSize}|${o.matchesMin}-${o.matchesMax}`;
    // les autres formules proposées respectent les mêmes règles que la meilleure (temps, égalité)
    if (options.length && ((options[0].fits && !o.fits) || (options[0].matchesMax - options[0].matchesMin <= 1 && o.matchesMax - o.matchesMin > 1))) continue;
    if (seen.has(sig)) continue;
    seen.add(sig);
    options.push(o);
  }
  return { best: options[0], options, barrageIgnored };
}

// ------------------------------------------------------------------ descriptions

export function describeShape(shape: Shape | undefined, m: number): string {
  if (!shape || m <= 1) return m === 1 ? 'place directe' : '';
  if (m === 2) return 'un match';
  if (shape.kind === 'bracket') return `tableau de ${m} à classement intégral`;
  if (shape.rounds === 0) return `poule de ${m}`;
  const g = m / 2 ** shape.rounds;
  if (g === 1) return `tableau de ${m} à classement intégral`;
  return `${shape.rounds} tour${shape.rounds > 1 ? 's' : ''} de tableau puis ${2 ** shape.rounds} poules de ${g}`;
}

/** Nom des étapes d'une formule (pour afficher la longueur des matchs). */
export function stageNames(f: Formula, stages = f.formats.length): string[] {
  const out: string[] = [];
  for (let s = 0; s < stages; s++) {
    if (s === 0) out.push('Poules');
    else if (f.barrage && s === 1) out.push('Barrages');
    else out.push(`Tour ${s - (f.barrage ? 1 : 0)}`);
  }
  return out;
}

/** « Poules, barrages, tours 1 et 2 : 1 set · Tour 3 : 3 sets gagnants » */
export function formatsText(f: Formula): string {
  const names = stageNames(f);
  const parts: string[] = [];
  let i = 0;
  while (i < f.formats.length) {
    let j = i;
    while (j + 1 < f.formats.length && f.formats[j + 1] === f.formats[i]) j++;
    const words = names.slice(i, j + 1).filter((x) => !x.startsWith('Tour'));
    const tours = names.slice(i, j + 1).filter((x) => x.startsWith('Tour')).map((x) => Number(x.slice(5)));
    if (tours.length === 1) words.push(`tour ${tours[0]}`);
    else if (tours.length === 2) words.push(`tours ${tours[0]} et ${tours[1]}`);
    else if (tours.length > 2) words.push(`tours ${tours[0]} à ${tours[tours.length - 1]}`);
    const label = words.map((w, k) => (k === 0 ? w[0].toUpperCase() + w.slice(1) : w.toLowerCase())).join(', ');
    parts.push(`${label} : ${formatLabel(f.formats[i])}`);
    i = j + 1;
  }
  return parts.join(' · ');
}

const ord = (p: number) => (p === 1 ? '1er' : `${p}e`);
const ranks = (a: number, b: number) => (a === b ? ord(a) : b === a + 1 ? `${ord(a)} et ${ord(b)}` : `${ord(a)} au ${ord(b)}`);

/** Ce que deviennent les joueurs d'une poule de `size` joueurs à la sortie des poules. */
export function poolNote(lay: Layout, size: number): string {
  if (lay.tiers === 0) return 'Poule unique : son classement est le classement final';
  if (lay.tiers === 1) return 'Tout le monde continue dans le même tableau';
  const parts: string[] = [];
  if (lay.barrage) {
    parts.push(`${ranks(1, lay.cut)} qualifié${lay.cut > 1 ? 's' : ''} d’office pour la partie haute`, `${ord(lay.cut + 1)} et ${ord(lay.cut + 2)} en barrage`);
    if (size > lay.cut + 2) parts.push(`${ranks(lay.cut + 3, size)} en partie basse`);
  } else {
    parts.push(`${ranks(1, Math.min(lay.cut, size))} en partie haute`);
    if (size > lay.cut) parts.push(`${ranks(lay.cut + 1, size)} en partie basse`);
  }
  return parts.join(' · ');
}

export function durationText(minutes: number): string {
  const m = Math.round(minutes / 5) * 5;
  const h = Math.floor(m / 60);
  return h ? `${h} h ${String(m % 60).padStart(2, '0')}` : `${m} min`;
}
