import { buildBracket, compressPlaces, nodeLabel, staticByes, type BracketPlan, type Src } from './bracket';
import { orient, walkoverResult, winnerOf } from './match';
import { bracketPoolSizes, POOL_MIN, poolBarrageId, poolMatchId, poolRows, poolSizes, randomDraw, rankPool, roundRobinPairs, snakeDraw, tieKey, tieRemedy } from './pools';
import { shuffle } from './rng';
import type { BestOf, Entrant, Issue, MatchResult, MatchView, PlayerId, PoolView, Standing, TournamentConfig, TournamentData, TournamentView } from './types';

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
};

export const hasPools = (c: TournamentConfig) => c.format !== 'bracket';
export const hasBracket = (c: TournamentConfig) => c.format !== 'pools';
/** format « poules + tableau » avec barrages et tableaux supérieur / inférieur */
export const isBarrageScheme = (c: TournamentConfig) => c.format === 'pools_bracket' && c.scheme === 'barrages';

/** Tailles des poules selon le format (règle des 4 poules pour « poules + tableau »). */
export function poolSizesFor(config: TournamentConfig, n: number): number[] {
  return isBarrageScheme(config) ? bracketPoolSizes(n, config.poolCount) : poolSizes(n, config.poolCount);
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
  const sizes = poolSizesFor(data.config, ids.length);
  const pools = hasPools(data.config) ? (data.config.drawMode === 'random' ? randomDraw(ids, sizes, rand) : snakeDraw(ids, sizes)) : [];
  return { ...data, pools, bracketOrder: hasBracket(data.config) && !hasPools(data.config) ? ids : [], results: {}, tieDraws: {}, live: {} };
}

// ------------------------------------------------------------------ calcul de l'état

interface Ctx {
  data: TournamentData;
  issues: Issue[];
  seedIndex: Map<PlayerId, number>;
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

function computePools(ctx: Ctx): PoolView[] {
  const { data } = ctx;
  return data.pools.map((players, index) => {
    const bestOf = bestOfFor(data, 'pool');
    const matches: MatchView[] = roundRobinPairs(players.length).map(([i, j], order) => {
      const m: MatchView = { id: poolMatchId(players[i], players[j]), phase: 'pool', label: `Poule ${POOL_NAMES[index]}`, poolIndex: index, order, bestOf, a: players[i], b: players[j], status: 'pending', deps: [] };
      settle(ctx, m);
      return m;
    });
    const complete = matches.every((m) => m.status === 'done' || m.status === 'walkover');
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
          label: `Barrage poule ${POOL_NAMES[index]}`,
          poolIndex: index,
          order: 1000,
          bestOf,
          a: tied[0],
          b: tied[1],
          status: 'pending',
          deps: matches.map((x) => x.id),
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
            ? `Poule ${POOL_NAMES[index]} : égalité parfaite entre 2 joueurs, match de barrage à jouer (ou tirage au sort).`
            : `Poule ${POOL_NAMES[index]} : égalité parfaite entre ${t.players.length} joueurs. Saisissez le détail des points des manches ou faites un tirage au sort.`,
      });
    }
    return {
      index,
      name: POOL_NAMES[index],
      players,
      matches: [...matches, ...barrages],
      rows: poolRows(ranking.order, ranking.stats, data.withdrawn),
      complete,
      resolved: complete && ties.length === 0,
      ties,
    };
  });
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

function computeBracket(ctx: Ctx, plan: BracketPlan, seeds: (PlayerId | undefined)[]): { matches: MatchView[]; resolveSrc: (s: Src) => PlayerId | null | undefined } {
  const byId = new Map<string, MatchView>();
  const isBye = staticByes(plan);
  const compressed = compressPlaces(plan);
  const resolveSrc = (s: Src): PlayerId | null | undefined => {
    if (s.t === 'bye') return null;
    if (s.t === 'seed') return seeds[s.seed - 1];
    const m = byId.get(s.m)!;
    return s.t === 'win' ? m.winner : m.loser;
  };
  const matches: MatchView[] = [];
  for (const node of plan.nodes) {
    const inRange = plan.placements.filter((p) => p.lo >= node.lo && p.hi <= node.hi && compressed.has(p)).map((p) => compressed.get(p)!);
    const realLo = Math.min(...inRange.map((r) => r.lo));
    const realHi = Math.max(...inRange.map((r) => r.hi));
    const deps = [node.a, node.b].flatMap((s) => (s.t === 'win' || s.t === 'lose' ? [s.m] : []));
    const m: MatchView = {
      id: `br:${node.id}`,
      phase: node.kind === 'prelim' ? 'prelim' : 'bracket',
      main: node.main,
      label: nodeLabel(node, realLo, realHi),
      order: node.depth,
      bestOf: bestOfFor(ctx.data, 'bracket'),
      a: resolveSrc(node.a),
      b: resolveSrc(node.b),
      status: 'pending',
      deps: deps.map((d) => `br:${d}`),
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
  // les identifiants des sources pointent vers les nœuds bruts
  return {
    matches,
    resolveSrc,
  };
}

/** Calcule l'état complet (poules, tableau, classement final) à partir des données. */
export function computeView(data: TournamentData): TournamentView {
  const ctx: Ctx = { data, issues: [], seedIndex: new Map(data.entrants.map((e, i) => [e.id, i])) };
  const pools = hasPools(data.config) ? computePools(ctx) : [];
  let bracket: MatchView[] = [];
  let standings: Standing[] | null = null;

  if (data.config.format === 'pools') {
    if (pools.every((p) => p.resolved)) {
      standings = crossPoolOrder(pools, ctx.seedIndex).order.map((playerId, i) => ({ playerId, place: i + 1, placeTo: i + 1 }));
    }
  } else {
    let seeds: (PlayerId | undefined)[];
    let rest: PlayerId[] = [];
    let q: number;
    if (data.config.format === 'bracket') {
      seeds = data.bracketOrder;
      q = seeds.length;
    } else {
      const per = data.config.qualifiersPerPool;
      q = pools.reduce((acc, p) => acc + (per > 0 ? Math.min(per, p.players.length) : p.players.length), 0);
      if (pools.every((p) => p.resolved)) {
        const cross = crossPoolOrder(pools, ctx.seedIndex);
        const qualified = cross.order.filter((id) => cross.tierOf.get(id)! < (per > 0 ? per : Infinity));
        rest = cross.order.filter((id) => !qualified.includes(id));
        const plan = buildBracket(qualified.length, data.config.integral, data.config.oddPolicy);
        seeds = avoidSamePool(qualified, plan.firstPairs, cross.poolOf, cross.tierOf);
      } else seeds = Array.from({ length: q }, () => undefined);
    }
    const plan = buildBracket(q, data.config.integral, data.config.oddPolicy);
    const compressed = compressPlaces(plan);
    const { matches, resolveSrc } = computeBracket(ctx, plan, seeds);
    bracket = matches;
    const done = bracket.every((m) => m.status === 'done' || m.status === 'walkover' || m.status === 'bye');
    if (done && seeds.every((s) => s !== undefined)) {
      const st: Standing[] = [];
      for (const p of plan.placements) {
        const who = resolveSrc(p.src);
        const range = compressed.get(p);
        if (who && range) st.push({ playerId: who, place: range.lo, placeTo: range.hi });
      }
      st.sort((x, y) => x.place - y.place);
      rest.forEach((id, i) => st.push({ playerId: id, place: q + i + 1, placeTo: q + i + 1 }));
      standings = st;
    }
  }

  const matches = [...pools.flatMap((p) => p.matches), ...bracket];
  for (const m of matches) {
    if (m.stale) ctx.issues.push({ level: 'error', matchId: m.id, message: `${m.label} : un score saisi n'est plus valable (les joueurs ont changé). Il est ignoré.` });
  }
  const known = new Set(matches.map((m) => m.id));
  for (const id of Object.keys(data.results)) {
    if (!known.has(id)) ctx.issues.push({ level: 'info', matchId: id, message: 'Un score saisi ne correspond plus à aucun match (tirage modifié) : il est ignoré.' });
  }
  const real = matches.filter((m) => m.status !== 'bye');
  const played = real.filter((m) => m.status === 'done' || m.status === 'walkover').length;
  return { pools, bracket, matches, total: real.length, played, standings, complete: standings !== null, issues: ctx.issues };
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
  // les matchs de poule conditionnent barrages de poule et tout le tableau (formats poules + tableau)
  const roots = new Set([matchId]);
  if (target.phase === 'pool' || target.phase === 'pool_barrage') {
    for (const m of view.matches) {
      if ((m.phase === 'pool_barrage' && m.poolIndex === target.poolIndex && m.id !== matchId) || m.phase === 'bracket' || m.phase === 'prelim') roots.add(m.id);
    }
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
export const minPoolSizeFor = (c: TournamentConfig) => (isBarrageScheme(c) ? POOL_MIN : 2);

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
