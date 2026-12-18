import { barragePairs, barrageRanks, directCount, poolStrengthOrder, relegatedCount, structureFor, type Structure } from './barrages';
import { buildBracket, buildClassification, compressPlaces, nodeLabel, staticByes, type BNode, type BracketPlan, type Src } from './bracket';
import { formatAt, formulaLayout, groupStage, nodeStage, planFormula, tierPlans, type Formula, type Layout, type PlanConstraints } from './formula';
import { orient, walkoverResult, winnerOf } from './match';
import { bracketPoolSizes, POOL_MIN, poolBarrageId, poolMatchId, poolRows, poolShapeWarnings, poolSizes, randomDraw, rankPool, roundRobinPairs, sizesFor, snakeDraw, tieKey, tieRemedy } from './pools';
import { shuffle } from './rng';
import type { BestOf, Entrant, Issue, MatchResult, MatchView, PlayerId, PoolRow, PoolView, Role, Standing, TournamentConfig, TournamentData, TournamentView } from './types';

export const POOL_NAMES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const DEFAULT_CONFIG: TournamentConfig = {
  format: 'pools_bracket',
  integral: true,
  bestOfPools: 5,
  bestOfBracket: 5,
  tables: 4,
  drawMode: 'snake',
  qualifiersPerPool: 2,
  oddPolicy: 'auto',
  scheme: 'barrages',
  rules: 2,
};

/** Tournoi aux règles de décembre 2026 (poules de classement, placement fixe). */
export const isRules2 = (c: TournamentConfig) => c.rules === 2;

export const hasPools = (c: TournamentConfig) => c.format !== 'bracket';
export const hasBracket = (c: TournamentConfig) => c.format !== 'pools';
/** format « poules + tableau » avec barrages et tableaux supérieur / inférieur */
export const isBarrageScheme = (c: TournamentConfig) => c.format === 'pools_bracket' && c.scheme === 'barrages';
/** format « poules + tableau » à formule calculée (règles version 3) */
export const isFormulaScheme = (c: TournamentConfig) => c.format === 'pools_bracket' && c.scheme === 'formula' && !!c.formula;

/** Tailles des poules selon le format (formule calculée, ou règle des 4 poules pour « poules + tableau »). */
export function poolSizesFor(config: TournamentConfig, n: number): number[] {
  if (isFormulaScheme(config)) return sizesFor(n, Math.min(n, config.formula!.poolCount));
  return isBarrageScheme(config) ? bracketPoolSizes(n, config.poolCount) : poolSizes(n, config.poolCount);
}

/** Disposition réelle de la formule calculée (null pour les autres formats). */
export function layoutOf(data: TournamentData): Layout | null {
  return isFormulaScheme(data.config) ? formulaLayout(data.config.formula!, data.pools.map((p) => p.length)) : null;
}

/** Réglages d'un tournoi « poules + tableau » à formule calculée. */
export function formulaConfig(base: TournamentConfig, formula: Formula, planInput: PlanConstraints): TournamentConfig {
  return {
    ...base,
    format: 'pools_bracket',
    integral: true,
    scheme: 'formula',
    rules: 3,
    formula,
    planInput,
    poolCount: formula.poolCount,
    bestOfPools: formula.formats[0],
    bestOfBracket: formula.formats[formula.formats.length - 1],
  };
}

/** Recalcule la formule si le nombre de joueurs a changé (absent, ajout). */
export function replanIfNeeded(config: TournamentConfig, n: number): TournamentConfig {
  if (!isFormulaScheme(config) || !config.planInput || config.formula!.players === n) return config;
  const plan = planFormula(n, config.tables, config.planInput);
  if (!plan) return config;
  return formulaConfig(config, plan.best.formula, config.planInput);
}

/** Trie les participants par classement (tête de série 1 = plus de points), aléatoirement en cas d'égalité ou en tirage aléatoire. */
export function seedEntrants(entrants: Entrant[], mode: 'snake' | 'random', rand: () => number = Math.random): Entrant[] {
  const shuffled = shuffle(entrants, rand);
  if (mode === 'random') return shuffled;
  return shuffled.sort((a, b) => b.rating - a.rating);
}

/** Crée l'état initial d'un tournoi : tirage des poules ou ordre du tableau. */
export function createTournament(config: TournamentConfig, entrants: Entrant[], rand: () => number = Math.random): TournamentData {
  const seeded = seedEntrants(entrants, config.drawMode, rand);
  const data: TournamentData = { version: 1, config, entrants: seeded, pools: [], bracketOrder: [], results: {}, withdrawn: {}, tieDraws: {}, live: {} };
  return redraw(data, rand);
}

/** Refait le tirage (poules ou ordre du tableau) à partir de l'ordre des têtes de série. */
export function redraw(data: TournamentData, rand: () => number = Math.random): TournamentData {
  const ids = data.entrants.map((e) => e.id);
  data = { ...data, config: replanIfNeeded(data.config, ids.length) };
  const sizes = poolSizesFor(data.config, ids.length);
  const pools = hasPools(data.config) ? (data.config.drawMode === 'random' ? randomDraw(ids, sizes, rand) : snakeDraw(ids, sizes)) : [];
  return { ...data, pools, bracketOrder: hasBracket(data.config) && !hasPools(data.config) ? ids : [], results: {}, tieDraws: {}, live: {} };
}

// ------------------------------------------------------------------ calcul de l'état

interface Ctx {
  data: TournamentData;
  issues: Issue[];
  seedIndex: Map<PlayerId, number>;
  /** numérotation des poules de classement (clés d'égalité uniques) */
  poolSeq: number;
  classPools: PoolView[];
}

function bestOfFor(data: TournamentData, phase: 'pool' | 'bracket'): BestOf {
  return phase === 'pool' ? data.config.bestOfPools : data.config.bestOfBracket;
}

/** Applique les résultats saisis / forfaits à un match dont les deux joueurs sont connus. */
function settle(ctx: Ctx, m: MatchView): void {
  const { data } = ctx;
  const a = m.a;
  const b = m.b;
  const live = data.live[m.id];
  if (a === undefined || b === undefined) {
    m.status = 'pending';
    if (data.results[m.id]) m.stale = data.results[m.id];
    return;
  }
  if (a === null || b === null) {
    m.status = 'bye';
    m.winner = a ?? b;
    m.loser = null;
    if (data.results[m.id]) m.stale = data.results[m.id];
    return;
  }
  const stored = data.results[m.id];
  const r = stored ? orient(stored, a, b) : null;
  if (stored && !r) m.stale = stored;
  if (r) {
    m.result = r;
    m.status = 'done';
  } else if (a in data.withdrawn || b in data.withdrawn) {
    const forfeiting = a in data.withdrawn ? a : b;
    m.result = walkoverResult(a, b, forfeiting, m.bestOf, data.withdrawn[forfeiting]);
    m.status = 'walkover';
  } else {
    m.status = live ? 'live' : 'ready';
    if (live) m.live = live;
    return;
  }
  m.winner = winnerOf(m.result);
  m.loser = m.winner === a ? b : a;
}

interface PoolSpec {
  index: number;
  name: string;
  /** libellé des matchs (« Poule A », « Poule inférieure ») */
  label: string;
  /** joueurs (undefined : pas encore connu) */
  slots: (PlayerId | undefined)[];
  phase: 'pool' | 'lower_pool';
  matchId: (a: PlayerId, b: PlayerId) => string;
  tier?: 'upper' | 'lower';
  bestOf: BestOf;
  places?: { lo: number; hi: number };
}

/** Poule (toutes rencontres) : matchs, classement, égalités et matchs de départage. */
function computePool(ctx: Ctx, spec: PoolSpec): PoolView {
  const { data } = ctx;
  const { index, slots, bestOf } = spec;
  const matches: MatchView[] = roundRobinPairs(slots.length).map(([i, j], order) => {
    const a = slots[i];
    const b = slots[j];
    const id = a && b ? spec.matchId(a, b) : `${spec.matchId(`?${i}`, `?${j}`)}`;
    const m: MatchView = { id, phase: spec.phase, label: spec.label, poolIndex: index, order, bestOf, a, b, status: 'pending', deps: [], tier: spec.tier };
    settle(ctx, m);
    return m;
  });
  const players = slots.filter((x): x is PlayerId => x !== undefined);
  const complete = players.length === slots.length && matches.every((m) => m.status === 'done' || m.status === 'walkover');
  const results = matches.filter((m) => m.result).map((m) => m.result!);
  const barrages: MatchView[] = [];
  const decide = (tied: PlayerId[]): PlayerId[] | null => {
    if (!complete) return [...tied].sort((x, y) => ctx.seedIndex.get(x)! - ctx.seedIndex.get(y)!);
    const drawn = data.tieDraws[tieKey(index, tied)];
    if (drawn) return drawn;
    if (tied.length === 2) {
      const bm: MatchView = {
        id: poolBarrageId(index, tied[0], tied[1]),
        phase: 'pool_barrage',
        label: `Départage ${spec.label.replace(/^Poule/, 'poule')}`,
        poolIndex: index,
        order: 1000,
        bestOf,
        a: tied[0],
        b: tied[1],
        status: 'pending',
        deps: matches.map((x) => x.id),
        tier: spec.tier,
      };
      settle(ctx, bm);
      barrages.push(bm);
      if (bm.winner) return [bm.winner, bm.loser!];
    }
    return null;
  };
  const ranking = rankPool(players, results, decide);
  const ties = ranking.unresolved.map((t) => tieRemedy(index, t));
  for (const t of ties) {
    ctx.issues.push({
      level: 'warning',
      message:
        t.remedy === 'barrage'
          ? `${spec.label} : égalité parfaite entre 2 joueurs, match de départage à jouer (ou tirage au sort).`
          : `${spec.label} : égalité parfaite entre ${t.players.length} joueurs. Saisissez le détail des points des manches ou faites un tirage au sort.`,
    });
  }
  return {
    index,
    name: spec.name,
    players,
    matches: [...matches, ...barrages],
    rows: poolRows(ranking.order, ranking.stats, data.withdrawn),
    complete,
    resolved: complete && ties.length === 0,
    ties,
    tier: spec.tier,
    places: spec.places,
  };
}

function computePools(ctx: Ctx): PoolView[] {
  const { data } = ctx;
  return data.pools.map((players, index) =>
    computePool(ctx, { index, name: POOL_NAMES[index], label: `Poule ${POOL_NAMES[index]}`, slots: players, phase: 'pool', matchId: poolMatchId, bestOf: bestOfFor(data, 'pool') }),
  );
}

/** Ordre global des joueurs après les poules : tous les 1ers, puis les 2es… départagés entre poules par leurs résultats. */
export function crossPoolOrder(pools: PoolView[], seedIndex: Map<PlayerId, number>): { order: PlayerId[]; tierOf: Map<PlayerId, number>; poolOf: Map<PlayerId, number> } {
  const maxSize = Math.max(0, ...pools.map((p) => p.rows.length));
  const order: PlayerId[] = [];
  const tierOf = new Map<PlayerId, number>();
  const poolOf = new Map<PlayerId, number>();
  for (const p of pools) for (const r of p.rows) poolOf.set(r.id, p.index);
  for (let t = 0; t < maxSize; t++) {
    const tier = pools.map((p) => p.rows[t]).filter(Boolean);
    const ratio = (x: number, y: number) => (y ? x / y : 0);
    const allDetail = tier.every((r) => r.pointsFor + r.pointsAgainst > 0);
    tier.sort(
      (x, y) =>
        ratio(y.wins, y.played) - ratio(x.wins, x.played) ||
        ratio(y.setsFor - y.setsAgainst, y.played) - ratio(x.setsFor - x.setsAgainst, x.played) ||
        (allDetail ? ratio(y.pointsFor - y.pointsAgainst, y.played) - ratio(x.pointsFor - x.pointsAgainst, x.played) : 0) ||
        seedIndex.get(x.id)! - seedIndex.get(y.id)!,
    );
    for (const r of tier) {
      order.push(r.id);
      tierOf.set(r.id, t);
    }
  }
  return { order, tierOf, poolOf };
}

/** Évite que deux joueurs d'une même poule se rencontrent dès leur premier match de tableau. */
export function avoidSamePool(order: PlayerId[], pairs: [number, number][], poolOf: Map<PlayerId, number>, tierOf: Map<PlayerId, number>): PlayerId[] {
  const out = [...order];
  const partner = new Map<number, number>();
  for (const [x, y] of pairs) {
    partner.set(x, y);
    partner.set(y, x);
  }
  const conflict = (seed: number) => {
    const p = partner.get(seed);
    return p !== undefined && poolOf.get(out[seed - 1]) === poolOf.get(out[p - 1]);
  };
  for (const [s1, s2] of pairs) {
    if (!conflict(s1)) continue;
    const low = Math.max(s1, s2);
    for (let cand = 1; cand <= out.length; cand++) {
      if (cand === low || cand === s1 || cand === s2) continue;
      if (tierOf.get(out[cand - 1]) !== tierOf.get(out[low - 1])) continue;
      [out[low - 1], out[cand - 1]] = [out[cand - 1], out[low - 1]];
      if (!conflict(low) && !conflict(cand)) break;
      [out[low - 1], out[cand - 1]] = [out[cand - 1], out[low - 1]];
    }
  }
  return out;
}

interface BracketOpts {
  prefix: string;
  tier?: 'upper' | 'lower';
  /** décalage des places réelles (tableau inférieur : places à partir de N_sup + 1) */
  offset: number;
  /** longueur des matchs d'un tour (formule calculée) */
  nodeBestOf?: (depth: number) => BestOf;
  /** longueur des matchs d'une poule de classement (formule calculée) */
  poolBestOf?: (depth: number, size: number) => BestOf;
}

function lowerLabel(node: BNode, lo: number, hi: number): string {
  if (node.kind === 'prelim') return `Préliminaire places ${lo} à ${hi}`;
  return hi - lo === 1 ? `Places ${lo}-${hi}` : `Places ${lo} à ${hi}`;
}

function computeBracket(
  ctx: Ctx,
  plan: BracketPlan,
  seeds: (PlayerId | undefined)[],
  opts: BracketOpts = { prefix: 'br', offset: 0 },
): { matches: MatchView[]; resolveSrc: (s: Src) => PlayerId | null | undefined } {
  const byId = new Map<string, MatchView>();
  const isBye = staticByes(plan);
  const compressed = compressPlaces(plan);
  const poolViews = new Map<string, PoolView>();
  const resolveSrc = (s: Src): PlayerId | null | undefined => {
    if (s.t === 'bye') return null;
    if (s.t === 'seed') return seeds[s.seed - 1];
    if (s.t === 'pool') {
      const pv = poolViews.get(s.g);
      return pv?.resolved ? pv.rows[s.rank - 1]?.id : undefined;
    }
    const m = byId.get(s.m)!;
    return s.t === 'win' ? m.winner : m.loser;
  };
  const matches: MatchView[] = [];
  for (const node of plan.nodes) {
    const inRange = plan.placements.filter((p) => p.lo >= node.lo && p.hi <= node.hi && compressed.has(p)).map((p) => compressed.get(p)!);
    const realLo = Math.min(...inRange.map((r) => r.lo)) + opts.offset;
    const realHi = Math.max(...inRange.map((r) => r.hi)) + opts.offset;
    const deps = [node.a, node.b].flatMap((s) => (s.t === 'win' || s.t === 'lose' ? [s.m] : []));
    const m: MatchView = {
      id: `${opts.prefix}:${node.id}`,
      phase: node.kind === 'prelim' ? 'prelim' : 'bracket',
      main: node.main,
      tier: opts.tier,
      label: opts.tier === 'lower' ? lowerLabel(node, realLo, realHi) : nodeLabel(node, realLo, realHi),
      order: node.depth,
      bestOf: opts.nodeBestOf ? opts.nodeBestOf(node.depth) : bestOfFor(ctx.data, 'bracket'),
      a: resolveSrc(node.a),
      b: resolveSrc(node.b),
      status: 'pending',
      deps: deps.map((d) => `${opts.prefix}:${d}`),
    };
    // un match contre une exemption statique n'est jamais joué
    if (isBye(node.a) || isBye(node.b)) {
      m.a = isBye(node.a) ? null : m.a;
      m.b = isBye(node.b) ? null : m.b;
    }
    settle(ctx, m);
    byId.set(node.id, m);
    matches.push(m);
  }
  // groupes de classement de 3 à 6 joueurs : une poule (chaque joueur y entre dès qu'il est connu)
  for (const g of plan.pools) {
    const ranges = plan.placements.filter((p) => p.src.t === 'pool' && p.src.g === g.id && compressed.has(p)).map((p) => compressed.get(p)!);
    const lo = Math.min(...ranges.map((r) => r.lo)) + opts.offset;
    const hi = Math.max(...ranges.map((r) => r.hi)) + opts.offset;
    const index = ctx.poolSeq++;
    const pv = computePool(ctx, {
      index,
      name: `places ${lo} à ${hi}`,
      label: `Poule places ${lo} à ${hi}`,
      slots: g.srcs.map((x) => resolveSrc(x) ?? undefined),
      phase: 'lower_pool',
      matchId: (a, b) => `${opts.prefix}:${g.id}:${a < b ? `${a}|${b}` : `${b}|${a}`}`,
      tier: opts.tier,
      bestOf: opts.poolBestOf ? opts.poolBestOf(g.depth, g.srcs.length) : ctx.data.config.bestOfPools,
      places: { lo, hi },
    });
    const deps = g.srcs.flatMap((x) => (x.t === 'win' || x.t === 'lose' ? [`${opts.prefix}:${x.m}`] : []));
    for (const m of pv.matches) if (m.phase === 'lower_pool') m.deps = deps;
    poolViews.set(g.id, pv);
    ctx.classPools.push(pv);
    matches.push(...pv.matches);
  }
  return { matches, resolveSrc };
}

/** Classement d'un tableau terminé (null s'il manque un résultat). */
function bracketStandings(plan: BracketPlan, matches: MatchView[], resolveSrc: (s: Src) => PlayerId | null | undefined, offset: number): Standing[] | null {
  const done = matches.every((m) => m.status === 'done' || m.status === 'walkover' || m.status === 'bye');
  if (!done) return null;
  const compressed = compressPlaces(plan);
  const st: Standing[] = [];
  for (const p of plan.placements) {
    const who = resolveSrc(p.src);
    const range = compressed.get(p);
    if (who === undefined && range) return null;
    if (who && range) st.push({ playerId: who, place: range.lo + offset, placeTo: range.hi + offset });
  }
  return st.sort((x, y) => x.place - y.place);
}

// ------------------------------------------------------------------ format « poules + tableau » avec barrages

const ratio = (x: number, y: number) => (y ? x / y : 0);

/** Comparaison de deux joueurs de poules différentes : victoires, manches, points (rapportés au nombre de matchs). */
function compareRows(x: PoolRow, y: PoolRow, seedIndex: Map<PlayerId, number>): number {
  const detail = x.pointsFor + x.pointsAgainst > 0 && y.pointsFor + y.pointsAgainst > 0;
  return (
    ratio(y.wins, y.played) - ratio(x.wins, x.played) ||
    ratio(y.setsFor - y.setsAgainst, y.played) - ratio(x.setsFor - x.setsAgainst, x.played) ||
    (detail ? ratio(y.pointsFor - y.pointsAgainst, y.played) - ratio(x.pointsFor - x.pointsAgainst, x.played) : 0) ||
    seedIndex.get(x.id)! - seedIndex.get(y.id)!
  );
}

/**
 * Évite autant que possible qu'un premier match oppose deux joueurs (ou places) issus d'une même poule,
 * en échangeant des têtes de série de même catégorie. Effort raisonnable : quelques passes d'échanges.
 */
export function avoidSamePools<T>(order: T[], pairs: [number, number][], poolsOf: (x: T) => number[], classOf: (x: T) => string): T[] {
  const out = [...order];
  const partner = new Map<number, number>();
  for (const [x, y] of pairs) {
    partner.set(x, y);
    partner.set(y, x);
  }
  const clash = (u: T, v: T) => poolsOf(u).some((p) => poolsOf(v).includes(p));
  const conflict = (seed: number) => {
    const p = partner.get(seed);
    return p !== undefined && clash(out[seed - 1], out[p - 1]);
  };
  const conflicts = () => pairs.filter(([x]) => conflict(x)).length;
  for (let pass = 0; pass < 3 && conflicts() > 0; pass++) {
    for (const [s1, s2] of pairs) {
      if (!conflict(s1)) continue;
      const low = Math.max(s1, s2);
      const before = conflicts();
      for (let cand = out.length; cand >= 1; cand--) {
        if (cand === low || cand === s1 || cand === s2) continue;
        if (classOf(out[cand - 1]) !== classOf(out[low - 1])) continue;
        [out[low - 1], out[cand - 1]] = [out[cand - 1], out[low - 1]];
        if (!conflict(low) && !conflict(cand) && conflicts() < before) break;
        [out[low - 1], out[cand - 1]] = [out[cand - 1], out[low - 1]];
      }
    }
  }
  return out;
}

interface SchemeResult {
  barrages: MatchView[];
  upper: MatchView[];
  lower: MatchView[];
  lowerPool: PoolView | null;
  standings: Standing[] | null;
  structure: Structure;
  roles: Record<PlayerId, Role>;
  seeds: { upper: (PlayerId | undefined)[]; lower: (PlayerId | undefined)[] };
}

/** Une place du tableau : joueur connu, ou issue d'un barrage (vainqueur / perdant). */
type Slot = { kind: 'player'; id: PlayerId | undefined; pools: number[]; cls: string } | { kind: 'barrage'; k: number; pools: number[]; cls: string };

function computeBarrageScheme(ctx: Ctx, pools: PoolView[]): SchemeResult {
  const { data } = ctx;
  const sizes = data.pools.map((p) => p.length);
  const structure = structureFor(sizes);
  const roles: Record<PlayerId, Role> = {};
  const P = sizes.length;
  if (P <= 1) {
    const pool = pools[0];
    const standings = pool && pool.resolved ? pool.rows.map((r, i) => ({ playerId: r.id, place: i + 1, placeTo: i + 1 })) : null;
    return { barrages: [], upper: [], lower: [], lowerPool: null, standings, structure, roles, seeds: { upper: [], lower: [] } };
  }

  // rôles à la sortie de chaque poule terminée
  for (const p of pools) {
    if (!p.resolved) continue;
    const dc = directCount(p.players.length);
    p.rows.forEach((r, i) => (roles[r.id] = i < dc ? 'direct' : i < dc + 2 ? 'barrage' : 'relegated'));
  }

  // barrages croisés
  const strength = poolStrengthOrder(data.pools, ctx.seedIndex);
  const pairs = barragePairs(P).map(({ h, l }) => ({ h: strength[h], l: strength[l] }));
  const at = (pool: number, rank: number) => (pools[pool].resolved ? pools[pool].rows[rank - 1]?.id : undefined);
  const barrages: MatchView[] = pairs.map(({ h, l }) => {
    const rh = barrageRanks(sizes[h]).h;
    const rl = barrageRanks(sizes[l]).l;
    const m: MatchView = {
      id: `bg:${h}-${l}`,
      phase: 'barrage',
      label: `Barrage ${POOL_NAMES[h]}${rh} – ${POOL_NAMES[l]}${rl}`,
      order: 0,
      bestOf: bestOfFor(data, 'bracket'),
      a: at(h, rh),
      b: at(l, rl),
      status: 'pending',
      deps: [...pools[h].matches, ...pools[l].matches].map((x) => x.id),
    };
    settle(ctx, m);
    return m;
  });

  const allResolved = pools.every((p) => p.resolved);
  const fixed = isRules2(data.config);
  const rowOf = new Map(pools.flatMap((p) => p.rows.map((r) => [r.id, r] as const)));
  const cmp = (x: PlayerId, y: PlayerId) => compareRows(rowOf.get(x)!, rowOf.get(y)!, ctx.seedIndex);
  // ordre des barrages (pour les têtes de série) : placement fixe (force des poules) ou selon les résultats du barragiste H
  const barrageOrder = pairs.map((_, k) => k);
  if (!fixed && allResolved) barrageOrder.sort((x, y) => cmp(barrages[x].a!, barrages[y].a!) || x - y);
  const swaps = data.bracketSwaps ?? [];

  // ---- tableau supérieur : qualifiés d'office puis gagnants de barrage
  const upperSlots: Slot[] = [];
  if (fixed) {
    // placement fixe : 1ers des poules (de la plus forte à la plus faible), puis 2es ; chaque place est connue dès la fin de sa poule
    for (let rank = 1; rank <= 2; rank++)
      for (const pool of strength) if (rank <= directCount(sizes[pool])) upperSlots.push({ kind: 'player', id: at(pool, rank), pools: [pool], cls: `d${rank}` });
  } else {
    const direct: { id: PlayerId; rank: number; pool: number }[] = [];
    for (const p of pools) p.rows.slice(0, directCount(p.players.length)).forEach((r, i) => direct.push({ id: r.id, rank: i + 1, pool: p.index }));
    if (allResolved) {
      direct.sort((x, y) => x.rank - y.rank || cmp(x.id, y.id));
      for (const d of direct) upperSlots.push({ kind: 'player', id: d.id, pools: [d.pool], cls: `d${d.rank}` });
    } else for (let i = 0; i < structure.direct; i++) upperSlots.push({ kind: 'player', id: undefined, pools: [], cls: 'd' });
  }
  for (const k of barrageOrder) upperSlots.push({ kind: 'barrage', k, pools: [pairs[k].h, pairs[k].l], cls: 'b' });

  const upperPlan = buildClassification(structure.upper, (seed) => seed <= structure.direct, fixed);
  const upperOrder = fixed || allResolved ? avoidSamePools(upperSlots, upperPlan.firstPairs, (x) => x.pools, (x) => x.cls) : upperSlots;
  const upperSeeds = applySwaps(
    upperOrder.map((x) => (x.kind === 'player' ? x.id : fixed || allResolved ? (barrages[x.k].winner ?? undefined) : undefined)),
    swaps,
  );
  const up = computeBracket(ctx, upperPlan, upperSeeds, { prefix: 'br', tier: 'upper', offset: 0 });
  const upperStandings = (fixed || allResolved) && upperSeeds.every((x) => x !== undefined) ? bracketStandings(upperPlan, up.matches, up.resolveSrc, 0) : null;

  // ---- partie basse : perdants de barrage puis relégués
  const relegatedSlots: Slot[] = [];
  if (fixed) {
    const maxRel = Math.max(0, ...sizes.map(relegatedCount));
    for (let j = 0; j < maxRel; j++)
      for (const pool of strength)
        if (j < relegatedCount(sizes[pool])) relegatedSlots.push({ kind: 'player', id: at(pool, directCount(sizes[pool]) + 3 + j), pools: [pool], cls: `r${j + 1}` });
  } else {
    const relegated: { id: PlayerId; rank: number; pool: number }[] = [];
    for (const p of pools) {
      if (!p.resolved) continue;
      const from = directCount(p.players.length) + 2;
      p.rows.slice(from).forEach((r, i) => relegated.push({ id: r.id, rank: i + 1, pool: p.index }));
    }
    relegated.sort((x, y) => x.rank - y.rank || cmp(x.id, y.id));
    if (allResolved) for (const r of relegated) relegatedSlots.push({ kind: 'player', id: r.id, pools: [r.pool], cls: `r${r.rank}` });
    else if (structure.lowerMode === 'pool') for (const r of relegated) relegatedSlots.push({ kind: 'player', id: r.id, pools: [r.pool], cls: `r${r.rank}` });
    else for (let i = 0; i < structure.relegated; i++) relegatedSlots.push({ kind: 'player', id: undefined, pools: [], cls: 'r' });
  }
  const N = structure.upper;
  let lower: MatchView[] = [];
  let lowerPool: PoolView | null = null;
  let lowerStandings: Standing[] | null = null;
  let lowerSeeds: (PlayerId | undefined)[] = [];
  if (structure.lowerMode === 'pool') {
    // poule inférieure : chaque joueur entre dès qu'il est connu (les matchs déjà possibles se jouent)
    const slots: (PlayerId | undefined)[] = [
      ...barrageOrder.map((k) => barrages[k].loser ?? undefined),
      ...relegatedSlots.map((r) => (r.kind === 'player' ? r.id : undefined)),
      ...Array.from({ length: structure.relegated - relegatedSlots.length }, () => undefined),
    ];
    lowerPool = computePool(ctx, {
      index: P,
      name: 'inférieure',
      label: 'Poule inférieure',
      slots,
      phase: 'lower_pool',
      matchId: (a, b) => (a < b ? `lp:${a}|${b}` : `lp:${b}|${a}`),
      tier: 'lower',
      bestOf: fixed ? data.config.bestOfPools : bestOfFor(data, 'bracket'),
    });
    if (lowerPool.resolved) lowerStandings = lowerPool.rows.map((r, i) => ({ playerId: r.id, place: N + i + 1, placeTo: N + i + 1 }));
  } else if (structure.lowerMode === 'match' || structure.lowerMode === 'bracket') {
    const slots: Slot[] = [...barrageOrder.map((k) => ({ kind: 'barrage', k, pools: [pairs[k].h, pairs[k].l], cls: 'b' }) as Slot), ...relegatedSlots];
    const plan = buildClassification(structure.lower, (seed) => seed > P, fixed);
    const order = fixed || allResolved ? avoidSamePools(slots, plan.firstPairs, (x) => x.pools, (x) => x.cls) : slots;
    lowerSeeds = applySwaps(
      order.map((x) => (x.kind === 'player' ? x.id : fixed || allResolved ? (barrages[x.k].loser ?? undefined) : undefined)),
      swaps,
    );
    const lw = computeBracket(ctx, plan, lowerSeeds, { prefix: 'lr', tier: 'lower', offset: N });
    lower = lw.matches;
    if ((fixed || allResolved) && lowerSeeds.every((x) => x !== undefined)) lowerStandings = bracketStandings(plan, lw.matches, lw.resolveSrc, N);
  }

  const lowerDone = structure.lowerMode === 'none' ? [] : lowerStandings;
  const standings = upperStandings && lowerDone ? [...upperStandings, ...lowerDone] : null;
  return { barrages, upper: up.matches, lower, lowerPool, standings, structure, roles, seeds: { upper: upperSeeds, lower: lowerSeeds } };
}

// ------------------------------------------------------------------ format « poules + tableau » à formule calculée (règles version 3)

function computeFormulaScheme(ctx: Ctx, pools: PoolView[]): SchemeResult {
  const { data } = ctx;
  const f = data.config.formula!;
  const sizes = data.pools.map((p) => p.length);
  const lay = formulaLayout(f, sizes);
  const { P, barrage, cut } = lay;
  const lowerMode: Structure['lowerMode'] =
    lay.lowerSize <= 0 ? 'none' : lay.lowerSize === 1 ? 'single' : lay.lowerSize === 2 ? 'match' : lay.lowerShape?.kind === 'split' && lay.lowerShape.rounds === 0 ? 'pool' : 'bracket';
  const structure: Structure = { pools: P, direct: lay.direct, barrages: barrage ? P : 0, relegated: lay.relegated, upper: lay.upperSize, lower: lay.lowerSize, lowerMode };
  const roles: Record<PlayerId, Role> = {};
  const none = { barrages: [], upper: [], lower: [], lowerPool: null, structure, roles, seeds: { upper: [], lower: [] } };
  if (lay.tiers === 0) {
    const pool = pools[0];
    const standings = pool && pool.resolved ? pool.rows.map((r, i) => ({ playerId: r.id, place: i + 1, placeTo: i + 1 })) : null;
    return { ...none, standings };
  }
  const upperRanks = barrage ? cut : lay.tiers === 1 ? Math.max(...sizes) : cut;
  for (const p of pools) {
    if (!p.resolved) continue;
    p.rows.forEach((r, i) => (roles[r.id] = i < upperRanks ? 'direct' : barrage && i < cut + 2 ? 'barrage' : 'relegated'));
  }
  const strength = poolStrengthOrder(data.pools, ctx.seedIndex);
  const at = (pool: number, rank: number) => (pools[pool].resolved ? pools[pool].rows[rank - 1]?.id : undefined);
  const fmt = (stage: number) => formatAt(f.formats, stage);

  // barrages croisés : rangs cut+1 (H) et cut+2 (L)
  const pairs = barrage ? barragePairs(P).map(({ h, l }) => ({ h: strength[h], l: strength[l] })) : [];
  const barrages: MatchView[] = pairs.map(({ h, l }) => {
    const m: MatchView = {
      id: `bg:${h}-${l}`,
      phase: 'barrage',
      label: `Barrage ${POOL_NAMES[h]}${cut + 1} – ${POOL_NAMES[l]}${cut + 2}`,
      order: 0,
      bestOf: fmt(1),
      a: at(h, cut + 1),
      b: at(l, cut + 2),
      status: 'pending',
      deps: [...pools[h].matches, ...pools[l].matches].map((x) => x.id),
    };
    settle(ctx, m);
    return m;
  });
  const swaps = data.bracketSwaps ?? [];
  const plans = tierPlans(lay);
  const nodeBestOf = (depth: number) => fmt(nodeStage(barrage, depth));
  const poolBestOf = (depth: number, size: number) => fmt(groupStage(barrage, depth, size));
  const rankSlots = (from: number, to: number): Slot[] => {
    const out: Slot[] = [];
    for (let rank = from; rank <= to; rank++) for (const pool of strength) if (rank <= sizes[pool]) out.push({ kind: 'player', id: at(pool, rank), pools: [pool], cls: `r${rank}` });
    return out;
  };
  const seedsOf = (slots: Slot[], plan: BracketPlan, side: 'winner' | 'loser') =>
    applySwaps(
      avoidSamePools(slots, plan.firstPairs, (x) => x.pools, (x) => x.cls).map((x) => (x.kind === 'player' ? x.id : (barrages[x.k][side] ?? undefined))),
      swaps,
    );
  const barrageSlots = pairs.map((p, k) => ({ kind: 'barrage', k, pools: [p.h, p.l], cls: 'b' }) as Slot);

  // ---- partie haute : qualifiés (rang par rang, de la poule la plus forte à la plus faible), puis gagnants de barrage
  let upper: MatchView[] = [];
  let upperSeeds: (PlayerId | undefined)[] = [];
  let upperStandings: Standing[] | null = null;
  if (plans.upper) {
    upperSeeds = seedsOf([...rankSlots(1, upperRanks), ...barrageSlots], plans.upper, 'winner');
    const up = computeBracket(ctx, plans.upper, upperSeeds, { prefix: 'br', tier: 'upper', offset: 0, nodeBestOf, poolBestOf });
    upper = up.matches;
    if (upperSeeds.every((x) => x !== undefined)) upperStandings = bracketStandings(plans.upper, up.matches, up.resolveSrc, 0);
  } else if (lay.upperSize === 1) {
    upperSeeds = rankSlots(1, upperRanks).map((x) => (x.kind === 'player' ? x.id : undefined));
    if (upperSeeds[0]) upperStandings = [{ playerId: upperSeeds[0], place: 1, placeTo: 1 }];
  }

  // ---- partie basse : perdants de barrage, puis les autres rangs
  const N = lay.upperSize;
  let lower: MatchView[] = [];
  let lowerPool: PoolView | null = null;
  let lowerSeeds: (PlayerId | undefined)[] = [];
  let lowerStandings: Standing[] | null = lay.lowerSize === 0 ? [] : null;
  const lowerSlots = [...barrageSlots, ...rankSlots(barrage ? cut + 3 : cut + 1, Math.max(...sizes))];
  if (lowerMode === 'pool') {
    lowerSeeds = lowerSlots.map((x) => (x.kind === 'player' ? x.id : (barrages[x.k].loser ?? undefined)));
    lowerPool = computePool(ctx, {
      index: P,
      name: 'inférieure',
      label: 'Poule inférieure',
      slots: lowerSeeds,
      phase: 'lower_pool',
      matchId: (a, b) => (a < b ? `lp:${a}|${b}` : `lp:${b}|${a}`),
      tier: 'lower',
      bestOf: poolBestOf(1, lay.lowerSize),
    });
    if (lowerPool.resolved) lowerStandings = lowerPool.rows.map((r, i) => ({ playerId: r.id, place: N + i + 1, placeTo: N + i + 1 }));
    lowerSeeds = [];
  } else if (plans.lower) {
    lowerSeeds = seedsOf(lowerSlots, plans.lower, 'loser');
    const lw = computeBracket(ctx, plans.lower, lowerSeeds, { prefix: 'lr', tier: 'lower', offset: N, nodeBestOf, poolBestOf });
    lower = lw.matches;
    if (lowerSeeds.every((x) => x !== undefined)) lowerStandings = bracketStandings(plans.lower, lw.matches, lw.resolveSrc, N);
  } else if (lay.lowerSize === 1) {
    const only = lowerSlots[0];
    const id = only ? (only.kind === 'player' ? only.id : (barrages[only.k].loser ?? undefined)) : undefined;
    if (id) lowerStandings = [{ playerId: id, place: N + 1, placeTo: N + 1 }];
  }
  const standings = upperStandings && lowerStandings ? [...upperStandings, ...lowerStandings] : null;
  return { barrages, upper, lower, lowerPool, standings, structure, roles, seeds: { upper: upperSeeds, lower: lowerSeeds } };
}

/** Applique les échanges manuels de places (les deux joueurs doivent être placés dans ce tableau). */
function applySwaps(seeds: (PlayerId | undefined)[], swaps: [PlayerId, PlayerId][]): (PlayerId | undefined)[] {
  const out = [...seeds];
  for (const [x, y] of swaps) {
    const i = out.indexOf(x);
    const j = out.indexOf(y);
    if (i >= 0 && j >= 0) [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Calcule l'état complet (poules, tableau, classement final) à partir des données. */
export function computeView(data: TournamentData): TournamentView {
  const ctx: Ctx = { data, issues: [], seedIndex: new Map(data.entrants.map((e, i) => [e.id, i])), poolSeq: 100, classPools: [] };
  const pools = hasPools(data.config) ? computePools(ctx) : [];
  let barrages: MatchView[] = [];
  let bracket: MatchView[] = [];
  let lower: MatchView[] = [];
  let lowerPool: PoolView | null = null;
  let structure: Structure | null = null;
  let roles: Record<PlayerId, Role> = {};
  let standings: Standing[] | null = null;
  let bracketSeeds: TournamentView['bracketSeeds'] = { upper: [], lower: [] };
  const classPools = isRules2(data.config);

  if (data.config.format === 'pools') {
    if (pools.every((p) => p.resolved)) {
      standings = crossPoolOrder(pools, ctx.seedIndex).order.map((playerId, i) => ({ playerId, place: i + 1, placeTo: i + 1 }));
    }
  } else if (isBarrageScheme(data.config) || isFormulaScheme(data.config)) {
    const r = isFormulaScheme(data.config) ? computeFormulaScheme(ctx, pools) : computeBarrageScheme(ctx, pools);
    ({ barrages, lower, lowerPool, standings, structure, roles } = r);
    bracket = r.upper;
    bracketSeeds = r.seeds;
  } else {
    let seeds: (PlayerId | undefined)[];
    let rest: PlayerId[] = [];
    let q: number;
    if (data.config.format === 'bracket') {
      seeds = data.bracketOrder;
      q = seeds.length;
    } else {
      // ancienne règle (tournois créés avant les barrages) : n qualifiés par poule
      const per = data.config.qualifiersPerPool;
      q = pools.reduce((acc, p) => acc + (per > 0 ? Math.min(per, p.players.length) : p.players.length), 0);
      if (pools.every((p) => p.resolved)) {
        const cross = crossPoolOrder(pools, ctx.seedIndex);
        const qualified = cross.order.filter((id) => cross.tierOf.get(id)! < (per > 0 ? per : Infinity));
        rest = cross.order.filter((id) => !qualified.includes(id));
        const plan = buildBracket(qualified.length, data.config.integral, data.config.oddPolicy, classPools);
        seeds = avoidSamePool(qualified, plan.firstPairs, cross.poolOf, cross.tierOf);
      } else seeds = Array.from({ length: q }, () => undefined);
    }
    const plan = buildBracket(q, data.config.integral, data.config.oddPolicy, classPools);
    const { matches, resolveSrc } = computeBracket(ctx, plan, seeds);
    bracket = matches;
    bracketSeeds = { upper: seeds, lower: [] };
    if (seeds.every((s) => s !== undefined)) {
      const st = bracketStandings(plan, bracket, resolveSrc, 0);
      if (st) {
        rest.forEach((id, i) => st.push({ playerId: id, place: q + i + 1, placeTo: q + i + 1 }));
        standings = st;
      }
    }
  }

  const matches = [...pools.flatMap((p) => p.matches), ...barrages, ...bracket, ...(lowerPool?.matches ?? []), ...lower];
  for (const m of matches) {
    if (m.stale) ctx.issues.push({ level: 'error', matchId: m.id, message: `${m.label} : un score saisi n'est plus valable (les joueurs ont changé). Il est ignoré.` });
  }
  const known = new Set(matches.map((m) => m.id));
  for (const id of Object.keys(data.results)) {
    if (!known.has(id)) ctx.issues.push({ level: 'info', matchId: id, message: 'Un score saisi ne correspond plus à aucun match (tirage modifié) : il est ignoré.' });
  }
  if (isBarrageScheme(data.config) || (isFormulaScheme(data.config) && data.pools.length > 1)) for (const w of poolShapeWarnings(data.pools)) ctx.issues.push({ level: 'warning', message: w });
  const real = matches.filter((m) => m.status !== 'bye');
  const played = real.filter((m) => m.status === 'done' || m.status === 'walkover').length;
  return { pools, barrages, bracket, lower, lowerPool, classPools: ctx.classPools, bracketSeeds, structure, roles, matches, total: real.length, played, standings, complete: standings !== null, issues: ctx.issues };
}

// ------------------------------------------------------------------ actions (fonctions pures)

export function recordResult(data: TournamentData, matchId: string, r: Omit<MatchResult, 'at'>, at = Date.now()): TournamentData {
  const live = { ...data.live };
  delete live[matchId];
  return { ...data, results: { ...data.results, [matchId]: { ...r, at } }, live };
}

export function clearResult(data: TournamentData, matchId: string): TournamentData {
  const results = { ...data.results };
  delete results[matchId];
  return { ...data, results };
}

export function startMatch(data: TournamentData, matchId: string, table: number, at = Date.now()): TournamentData {
  return { ...data, live: { ...data.live, [matchId]: { table, startedAt: at } } };
}

export function stopMatch(data: TournamentData, matchId: string): TournamentData {
  const live = { ...data.live };
  delete live[matchId];
  return { ...data, live };
}

/** Matchs déjà joués qui dépendent (directement ou non) d'un match donné. */
export function dependentPlayedMatches(view: TournamentView, matchId: string): MatchView[] {
  const target = view.matches.find((m) => m.id === matchId);
  if (!target) return [];
  const out = new Set<string>();
  // une poule conditionne ses départages, les barrages et toute la suite ; un barrage conditionne
  // les tableaux et la poule inférieure ; un match de poule inférieure, ses départages
  const mainBarrage = (m: MatchView) => m.phase === 'pool_barrage' && (m.poolIndex ?? 0) < view.pools.length;
  const later = (m: MatchView) => (m.phase === 'pool' || mainBarrage(m) ? 0 : m.phase === 'barrage' ? 1 : 2);
  const roots = new Set([matchId]);
  const level = later(target);
  const classPoolTarget = target.phase === 'lower_pool' || (target.phase === 'pool_barrage' && !mainBarrage(target));
  for (const m of view.matches) {
    if (m.id === matchId) continue;
    if (level === 0 && ((mainBarrage(m) && m.poolIndex === target.poolIndex) || later(m) === 2)) roots.add(m.id);
    if (level === 1 && later(m) === 2) roots.add(m.id);
    // un match de poule inférieure ou de classement conditionne les départages de cette poule
    if (classPoolTarget && m.phase === 'pool_barrage' && !mainBarrage(m) && m.poolIndex === target.poolIndex) roots.add(m.id);
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const m of view.matches) {
      if (!roots.has(m.id) && m.deps.some((d) => roots.has(d))) {
        roots.add(m.id);
        grew = true;
      }
    }
  }
  roots.delete(matchId);
  for (const id of roots) {
    const m = view.matches.find((x) => x.id === id);
    if (m && m.status === 'done') out.add(id);
  }
  return view.matches.filter((m) => out.has(m.id));
}

/** Forfait / abandon d'un joueur : ses matchs restants sont perdus par forfait. */
export function withdraw(data: TournamentData, playerId: PlayerId, at = Date.now()): TournamentData {
  const live = Object.fromEntries(Object.entries(data.live).filter(([id]) => !id.includes(playerId)));
  return { ...data, withdrawn: { ...data.withdrawn, [playerId]: at }, live };
}

export function reinstate(data: TournamentData, playerId: PlayerId): TournamentData {
  const withdrawn = { ...data.withdrawn };
  delete withdrawn[playerId];
  return { ...data, withdrawn };
}

/** Retire un joueur avant le début (aucun score saisi) et refait le tirage. */
export function removeEntrant(data: TournamentData, playerId: PlayerId, rand: () => number = Math.random): TournamentData {
  return redraw({ ...data, entrants: data.entrants.filter((e) => e.id !== playerId) }, rand);
}

export function addEntrant(data: TournamentData, entrant: Entrant, rand: () => number = Math.random): TournamentData {
  const entrants = [...data.entrants, entrant];
  if (data.config.drawMode === 'snake') entrants.sort((a, b) => b.rating - a.rating);
  return redraw({ ...data, entrants }, rand);
}

/** Tranche une égalité par tirage au sort. */
export function drawTie(data: TournamentData, key: string, players: PlayerId[], rand: () => number = Math.random): TournamentData {
  return { ...data, tieDraws: { ...data.tieDraws, [key]: shuffle(players, rand) } };
}

/** Échange deux joueurs (entre poules, ou dans l'ordre du tableau). Les scores devenus invalides sont signalés. */
export function swapPlayers(data: TournamentData, x: PlayerId, y: PlayerId): TournamentData {
  const sw = (id: PlayerId) => (id === x ? y : id === y ? x : id);
  return { ...data, pools: data.pools.map((p) => p.map(sw)), bracketOrder: data.bracketOrder.map(sw) };
}

/** Taille minimale d'une poule après un déplacement manuel (2 barragistes + le 1er en « poules + tableau »). */
export const minPoolSizeFor = (c: TournamentConfig) => (isBarrageScheme(c) || (isFormulaScheme(c) && c.formula!.barrage) ? POOL_MIN : 2);

/**
 * Déplace un joueur dans une autre poule (modification manuelle du tirage). Renvoie null si la
 * poule de départ deviendrait trop petite. Une composition hors règle est acceptée (avertissement).
 */
export function movePlayer(data: TournamentData, playerId: PlayerId, toPool: number): TournamentData | null {
  const from = data.pools.findIndex((p) => p.includes(playerId));
  if (from < 0 || from === toPool || !data.pools[toPool]) return null;
  if (data.pools[from].length - 1 < minPoolSizeFor(data.config)) return null;
  const pools = data.pools.map((p, i) => (i === from ? p.filter((x) => x !== playerId) : i === toPool ? [...p, playerId] : p));
  return { ...data, pools };
}

export function hasAnyResult(data: TournamentData): boolean {
  return Object.keys(data.results).length > 0;
}

/** Supprime les résultats devenus invalides. */
export function purgeStale(data: TournamentData, view: TournamentView): TournamentData {
  const stale = new Set(view.matches.filter((m) => m.stale && !m.result).map((m) => m.id));
  const known = new Set(view.matches.map((m) => m.id));
  const results = Object.fromEntries(Object.entries(data.results).filter(([id]) => known.has(id) && !stale.has(id)));
  if (Object.keys(results).length === Object.keys(data.results).length) return data;
  return { ...data, results };
}

/** Classement d'une égalité choisi par le gérant (même effet qu'un tirage au sort). */
export function setTieOrder(data: TournamentData, key: string, order: PlayerId[]): TournamentData {
  return { ...data, tieDraws: { ...data.tieDraws, [key]: order } };
}

/**
 * Joueurs qu'on peut encore déplacer dans un tableau : placés comme têtes de série et n'ayant
 * encore ni joué ni commencé de match dans ce tableau.
 */
export function bracketSwapCandidates(view: TournamentView): { upper: PlayerId[]; lower: PlayerId[] } {
  const out = { upper: [] as PlayerId[], lower: [] as PlayerId[] };
  for (const tier of ['upper', 'lower'] as const) {
    const started = new Set(
      view.matches
        .filter((m) => (m.phase === 'bracket' || m.phase === 'prelim') && (m.tier ?? 'upper') === tier && (m.status === 'done' || m.status === 'live' || m.status === 'walkover'))
        .flatMap((m) => [m.a, m.b]),
    );
    out[tier] = view.bracketSeeds[tier].filter((id): id is PlayerId => !!id && !started.has(id));
  }
  return out;
}

/** Échange deux joueurs dans un tableau, avant leur premier match de tableau. */
export function swapBracketPlayers(data: TournamentData, x: PlayerId, y: PlayerId): TournamentData {
  if (data.config.format === 'bracket') return swapPlayers(data, x, y);
  return { ...data, bracketSwaps: [...(data.bracketSwaps ?? []), [x, y]] };
}

// ------------------------------------------------------------------ matchs amicaux

export function startFriendly(data: TournamentData, a: PlayerId, b: PlayerId, table: number, at = Date.now()): TournamentData {
  const f = { id: `am:${a}|${b}|${at}`, a, b, table, startedAt: at };
  return { ...data, friendlies: [...(data.friendlies ?? []), f] };
}

/** Termine un match amical, avec le vainqueur au score acquis (ou null). */
export function endFriendly(data: TournamentData, id: string, winner: PlayerId | null, at = Date.now()): TournamentData {
  return { ...data, friendlies: (data.friendlies ?? []).map((f) => (f.id === id ? { ...f, endedAt: at, winner } : f)) };
}
