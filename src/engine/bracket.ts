import type { OddPolicy } from './types';

/**
 * Structure statique d'un tableau. Les participants sont désignés par des « sources » :
 * tête de série n°k, vainqueur/perdant d'un match, ou exemption.
 * Le tableau à classement intégral fait rejouer les perdants de chaque tour pour
 * attribuer une place unique à chacun (3e place, places 5 à 8, etc.).
 */
export type Src = { t: 'seed'; seed: number } | { t: 'win'; m: string } | { t: 'lose'; m: string } | { t: 'bye' } | { t: 'pool'; g: string; rank: number };

/** Groupe de classement joué en poule (3 à 6 joueurs) à l'intérieur d'un tableau intégral. */
export interface PoolGroup {
  id: string;
  srcs: Src[];
  /** places structurelles occupées */
  lo: number;
  hi: number;
  depth: number;
}

/** Taille des groupes de classement joués en poule plutôt qu'en tableau. */
export const CLASS_POOL_MIN = 3;
export const CLASS_POOL_MAX = 6;

export interface BNode {
  id: string;
  a: Src;
  b: Src;
  kind: 'prelim' | 'bracket';
  /** profondeur (1 = premier tour joué) : sert à l'ordre de jeu */
  depth: number;
  /** plage de places structurelles en jeu */
  lo: number;
  hi: number;
  /** taille du (sous-)tableau dans lequel se joue le match */
  size: number;
  /** tableau principal (vers la 1re place) */
  main: boolean;
}

export interface Placement {
  src: Src;
  lo: number;
  hi: number;
}

export interface BracketPlan {
  n: number;
  nodes: BNode[];
  placements: Placement[];
  /** paires de têtes de série qui se rencontrent dès leur premier match */
  firstPairs: [number, number][];
  /** groupes de classement joués en poule */
  pools: PoolGroup[];
}

const isPow2 = (n: number) => n > 0 && (n & (n - 1)) === 0;
const pow2Floor = (n: number) => 2 ** Math.floor(Math.log2(n));

/** Placement standard des têtes de série : 1 et 2 dans des moitiés opposées, etc. ([1, 8, 4, 5, 2, 7, 3, 6] pour 8). */
export function seedPositions(size: number): number[] {
  let list = [1];
  while (list.length < size) {
    const s = list.length * 2;
    list = list.flatMap((x) => [x, s + 1 - x]);
  }
  return list;
}

/** Choix entre tours préliminaires et exemptions pour n joueurs non puissance de 2. */
export function prefersBarrage(n: number, policy: OddPolicy): boolean {
  if (isPow2(n)) return false;
  if (policy === 'barrage') return true;
  if (policy === 'byes') return false;
  const low = pow2Floor(n);
  return n - low <= low * 2 - n;
}

export function buildBracket(n: number, integral: boolean, policy: OddPolicy, classPools = false): BracketPlan {
  return build(n, { integral, policy, classPools });
}

interface BuildOpts {
  integral: boolean;
  policy: OddPolicy;
  /** têtes de série autorisées à être exemptées d'un tour (sinon : toutes) */
  eligible?: (seed: number) => boolean;
  /** en mode « éligibles » : utiliser des exemptions plutôt que des tours préliminaires quand c'est possible */
  preferByes?: boolean;
  /** groupes de classement (hors tableau principal) de 3 à 6 joueurs joués en poule */
  classPools?: boolean;
}

function build(n: number, opts: BuildOpts): BracketPlan {
  const { integral, policy } = opts;
  const nodes: BNode[] = [];
  const placements: Placement[] = [];
  const firstPairs: [number, number][] = [];
  const pools: PoolGroup[] = [];
  const byId = new Map<string, BNode>();

  /** source statiquement exemptée (connue dès la construction) */
  const byeSrc = (src: Src): boolean => {
    if (src.t === 'bye') return true;
    if (src.t !== 'win' && src.t !== 'lose') return false;
    const node = byId.get(src.m)!;
    const a = byeSrc(node.a);
    const b = byeSrc(node.b);
    return src.t === 'win' ? a && b : a || b;
  };

  /** groupe de classement de 3 à 6 joueurs réels : joué en poule. Renvoie true si c'est le cas. */
  const asPool = (entries: Src[], lo: number, path: string, depth: number, main: boolean): boolean => {
    if (!opts.classPools || !integral || main) return false;
    const real = entries.filter((x) => !byeSrc(x));
    if (real.length < CLASS_POOL_MIN || real.length > CLASS_POOL_MAX) return false;
    const id = `${path}P`;
    pools.push({ id, srcs: real, lo, hi: lo + entries.length - 1, depth });
    real.forEach((_, k) => placements.push({ src: { t: 'pool', g: id, rank: k + 1 }, lo: lo + k, hi: lo + k }));
    return true;
  };

  const add = (node: BNode) => {
    byId.set(node.id, node);
    nodes.push(node);
    if (node.a.t === 'seed' && node.b.t === 'seed') firstPairs.push([node.a.seed, node.b.seed]);
    return node.id;
  };

  /** classement d'entrées déjà positionnées (taille puissance de 2) */
  const arranged = (slots: Src[], lo: number, path: string, depth: number, main: boolean) => {
    const S = slots.length;
    if (S === 1) {
      placements.push({ src: slots[0], lo, hi: lo });
      return;
    }
    if (asPool(slots, lo, path, depth, main)) return;
    const winners: Src[] = [];
    const losers: Src[] = [];
    for (let i = 0; i < S / 2; i++) {
      const id = add({ id: `${path}.${i}`, a: slots[2 * i], b: slots[2 * i + 1], kind: 'bracket', depth, lo, hi: lo + S - 1, size: S, main });
      winners.push({ t: 'win', m: id });
      losers.push({ t: 'lose', m: id });
    }
    arranged(winners, lo, `${path}W`, depth + 1, main);
    if (integral) arranged(losers, lo + S / 2, `${path}L`, depth + 1, false);
    else for (const l of losers) placements.push({ src: l, lo: lo + S / 2, hi: lo + S - 1 });
  };

  /** tableau complété par des exemptions (les meilleures entrées sont exemptées) */
  const withByes = (entries: Src[], lo: number, path: string, depth: number, main: boolean) => {
    const m = entries.length;
    const S = isPow2(m) ? m : pow2Floor(m) * 2;
    const padded: Src[] = Array.from({ length: S }, (_, i) => entries[i] ?? { t: 'bye' });
    arranged(
      seedPositions(S).map((s) => padded[s - 1]),
      lo,
      path,
      depth,
      main,
    );
  };

  /**
   * Tour préliminaire : les entrées `skip` (indices) attendent, les autres s'affrontent
   * (la meilleure contre la moins bonne). Les vainqueurs rejoignent les exemptés, triés par force.
   */
  const reduce = (entries: Src[], skip: number[], lo: number, path: string, depth: number, main: boolean, eligibleMode: boolean) => {
    const m = entries.length;
    const skipSet = new Set(skip);
    const rest = entries.map((_, i) => i).filter((i) => !skipSet.has(i));
    const y = rest.length / 2;
    const next: { src: Src; rank: number }[] = skip.map((i) => ({ src: entries[i], rank: i }));
    const losers: Src[] = [];
    for (let j = 0; j < y; j++) {
      const id = add({ id: `${path}B.${j}`, a: entries[rest[j]], b: entries[rest[rest.length - 1 - j]], kind: 'prelim', depth, lo, hi: lo + m - 1, size: m, main });
      next.push({ src: { t: 'win', m: id }, rank: rest[j] });
      losers.push({ t: 'lose', m: id });
    }
    next.sort((x, z) => x.rank - z.rank);
    const nextSrc = next.map((x) => x.src);
    // le tour suivant ne réutilise le même chemin que s'il est complet (identifiants stables du tableau seul)
    const nextPath = isPow2(nextSrc.length) ? path : `${path}R`;
    place(nextSrc, eligibleMode ? nextSrc.map(() => true) : null, lo, nextPath, depth + 1, main);
    if (integral) place(losers, eligibleMode ? losers.map(() => true) : null, lo + nextSrc.length, `${path}BL`, depth + 1, false);
    else for (const l of losers) placements.push({ src: l, lo: lo + nextSrc.length, hi: lo + m - 1 });
  };

  /** classement de m entrées triées par force (m quelconque) ; `elig` : exemptions autorisées (mode « éligibles ») */
  const place = (entries: Src[], elig: boolean[] | null, lo: number, path: string, depth: number, main: boolean) => {
    const m = entries.length;
    if (m === 0) return;
    if (m === 1) {
      placements.push({ src: entries[0], lo, hi: lo });
      return;
    }
    if (asPool(entries, lo, path, depth, main)) return;
    if (isPow2(m)) return withByes(entries, lo, path, depth, main);
    const P = pow2Floor(m);
    const s = 2 * P - m; // entrées qui attendent le tour suivant
    if (!elig) {
      if (prefersBarrage(m, policy)) reduce(entries, Array.from({ length: s }, (_, i) => i), lo, path, depth, main, false);
      else withByes(entries, lo, path, depth, main);
      return;
    }
    const eligIdx = elig.flatMap((e, i) => (e ? [i] : []));
    if (eligIdx.length >= s) {
      if (opts.preferByes && elig.slice(0, s).every(Boolean)) withByes(entries, lo, path, depth, main);
      else reduce(entries, eligIdx.slice(0, s), lo, path, depth, main, true);
      return;
    }
    // pas assez d'entrées exemptables : un tour préliminaire plus large, puis on recommence
    let k = eligIdx.length;
    if ((m - k) % 2) k--;
    const skip = k >= 0 ? eligIdx.slice(0, k) : [0];
    reduce(entries, skip, lo, path, depth, main, true);
  };

  const seeds = Array.from({ length: n }, (_, i) => ({ t: 'seed', seed: i + 1 }) as Src);
  place(seeds, opts.eligible ? seeds.map((_, i) => opts.eligible!(i + 1)) : null, 1, 'T', 1, true);
  return { n, nodes, placements, firstPairs, pools };
}

/** Nombre de matchs réellement joués d'un plan (hors exemptions). */
export function realMatchCount(plan: BracketPlan): number {
  const isBye = staticByes(plan);
  const poolMatches = plan.pools.reduce((acc, g) => acc + (g.srcs.length * (g.srcs.length - 1)) / 2, 0);
  return plan.nodes.filter((x) => !isBye(x.a) && !isBye(x.b)).length + poolMatches;
}

/**
 * Nombre minimal de matchs joués par un joueur (celui qui perd tout), d'après la structure seule.
 * Sert à prévenir quand un tableau ferait jouer un seul match à quelqu'un.
 */
export function minMatchesPerPlayer(plan: BracketPlan): number {
  if (plan.n < 2) return 0;
  const isBye = staticByes(plan);
  const same = (x: Src, y: Src) => JSON.stringify(x) === JSON.stringify(y);
  let min = Infinity;
  for (let seed = 1; seed <= plan.n; seed++) {
    let src: Src = { t: 'seed', seed };
    let count = 0;
    for (let guard = 0; guard < 64; guard++) {
      const node = plan.nodes.find((x) => same(x.a, src) || same(x.b, src));
      if (node) {
        const other = same(node.a, src) ? node.b : node.a;
        if (isBye(other)) src = { t: 'win', m: node.id };
        else {
          count++;
          src = { t: 'lose', m: node.id };
        }
        continue;
      }
      const pool = plan.pools.find((g) => g.srcs.some((x) => same(x, src)));
      if (pool) count += pool.srcs.length - 1;
      break;
    }
    min = Math.min(min, count);
  }
  return min;
}

/**
 * Tableau à classement intégral où seules certaines têtes de série peuvent être exemptées
 * (les qualifiés d'office, jamais un joueur qui sort d'un barrage). Entre tours préliminaires
 * et exemptions, retient la structure qui fait jouer le moins de matchs.
 */
export function buildClassification(n: number, eligible: (seed: number) => boolean, classPools = false): BracketPlan {
  const prelim = build(n, { integral: true, policy: 'barrage', eligible, classPools });
  const byes = build(n, { integral: true, policy: 'byes', eligible, preferByes: true, classPools });
  return realMatchCount(byes) < realMatchCount(prelim) ? byes : prelim;
}

/**
 * Tableau « par tours puis poules » : `rounds` tours où chaque groupe se coupe en deux (vainqueurs en haut,
 * perdants en bas, la meilleure tête de série contre la moins bonne), puis chaque groupe restant joue une poule
 * (ou un match s'il compte 2 joueurs). Tout le monde joue le même nombre de matchs :
 * `rounds + (taille du groupe final − 1)`. Avec n = 2^rounds, c'est un tableau à classement intégral complet ;
 * avec rounds = 0, une poule unique.
 */
export function buildSplit(n: number, rounds: number): BracketPlan {
  const nodes: BNode[] = [];
  const placements: Placement[] = [];
  const firstPairs: [number, number][] = [];
  const pools: PoolGroup[] = [];
  const pure = 2 ** rounds === n;
  const rec = (entries: Src[], lo: number, path: string, depth: number, main: boolean, left: number) => {
    const m = entries.length;
    if (m === 0) return;
    if (m === 1) {
      placements.push({ src: entries[0], lo, hi: lo });
      return;
    }
    if (left <= 0 && m >= 3) {
      const id = `${path}P`;
      pools.push({ id, srcs: entries, lo, hi: lo + m - 1, depth });
      entries.forEach((_, k) => placements.push({ src: { t: 'pool', g: id, rank: k + 1 }, lo: lo + k, hi: lo + k }));
      return;
    }
    const half = Math.floor(m / 2);
    const winners: Src[] = [];
    const losers: Src[] = [];
    for (let i = 0; i < half; i++) {
      const a = entries[i];
      const b = entries[m - 1 - i];
      const id = `${path}.${i}`;
      nodes.push({ id, a, b, kind: 'bracket', depth, lo, hi: lo + m - 1, size: m, main: main && pure });
      if (a.t === 'seed' && b.t === 'seed') firstPairs.push([a.seed, b.seed]);
      winners.push({ t: 'win', m: id });
      losers.push({ t: 'lose', m: id });
    }
    rec(winners, lo, `${path}W`, depth + 1, main, left - 1);
    rec(losers, lo + half, `${path}L`, depth + 1, false, left - 1);
  };
  rec(
    Array.from({ length: n }, (_, i) => ({ t: 'seed', seed: i + 1 }) as Src),
    1,
    'S',
    1,
    true,
    rounds,
  );
  return { n, nodes, placements, firstPairs, pools };
}

/** Plage [min, max] du nombre de matchs joués par un joueur du tableau, quels que soient sa tête de série et ses résultats. */
export function matchesRange(plan: BracketPlan): [number, number] {
  if (plan.n < 2) return [0, 0];
  const isBye = staticByes(plan);
  const key = (s: Src) => JSON.stringify(s);
  const nodeOf = new Map<string, BNode>();
  for (const x of plan.nodes) {
    nodeOf.set(key(x.a), x);
    nodeOf.set(key(x.b), x);
  }
  const poolOf = new Map<string, PoolGroup>();
  for (const g of plan.pools) for (const s of g.srcs) poolOf.set(key(s), g);
  let lo = Infinity;
  let hi = 0;
  const walk = (src: Src, count: number): void => {
    const node = nodeOf.get(key(src));
    if (node) {
      const other = key(node.a) === key(src) ? node.b : node.a;
      if (isBye(other)) return walk({ t: 'win', m: node.id }, count);
      walk({ t: 'win', m: node.id }, count + 1);
      walk({ t: 'lose', m: node.id }, count + 1);
      return;
    }
    const pool = poolOf.get(key(src));
    const total = pool ? count + pool.srcs.length - 1 : count;
    lo = Math.min(lo, total);
    hi = Math.max(hi, total);
  };
  for (let seed = 1; seed <= plan.n; seed++) walk({ t: 'seed', seed }, 0);
  return [lo, hi];
}

/** Sources qui sont statiquement des exemptions (connues sans aucun résultat). */
export function staticByes(plan: BracketPlan): (src: Src) => boolean {
  const byId = new Map(plan.nodes.map((n) => [n.id, n]));
  const memo = new Map<string, boolean>();
  const isBye = (src: Src): boolean => {
    if (src.t === 'bye') return true;
    if (src.t === 'seed' || src.t === 'pool') return false;
    const key = `${src.t}:${src.m}`;
    if (memo.has(key)) return memo.get(key)!;
    const node = byId.get(src.m)!;
    const a = isBye(node.a);
    const b = isBye(node.b);
    const v = src.t === 'win' ? a && b : a || b;
    memo.set(key, v);
    return v;
  };
  return isBye;
}

/**
 * Convertit les places structurelles (avec exemptions) en places réelles 1..n.
 * Renvoie une fonction : plage structurelle d'un placement → plage réelle.
 */
export function compressPlaces(plan: BracketPlan): Map<Placement, { lo: number; hi: number }> {
  const isBye = staticByes(plan);
  const groups = new Map<string, Placement[]>();
  for (const p of plan.placements) {
    const k = `${p.lo}-${p.hi}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(p);
  }
  const keys = [...groups.keys()].sort((x, y) => Number(x.split('-')[0]) - Number(y.split('-')[0]));
  const out = new Map<Placement, { lo: number; hi: number }>();
  let rank = 0;
  for (const k of keys) {
    const real = groups.get(k)!.filter((p) => !isBye(p.src));
    for (const p of real) out.set(p, { lo: rank + 1, hi: rank + real.length });
    rank += real.length;
  }
  return out;
}

export const ROUND_NAMES: Record<number, string> = { 2: 'Finale', 4: 'Demi-finale', 8: 'Quart de finale', 16: '8e de finale', 32: '16e de finale', 64: '32e de finale' };

/** Libellé lisible d'un match, à partir des places réelles en jeu. */
export function nodeLabel(node: BNode, realLo: number, realHi: number): string {
  if (node.kind === 'prelim') return node.main ? 'Tour préliminaire' : `Préliminaire places ${realLo} à ${realHi}`;
  if (node.main) return ROUND_NAMES[node.size] ?? `Tour de ${node.size}`;
  if (realHi - realLo === 1) return realLo === 3 ? 'Match pour la 3e place' : `Places ${realLo}-${realHi}`;
  return `Places ${realLo} à ${realHi}`;
}
