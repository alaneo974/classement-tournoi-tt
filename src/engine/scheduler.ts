import type { Friendly, MatchView, PlayerId, TournamentView } from './types';

export interface Assignment {
  table: number;
  match: MatchView;
  /** matchs amicaux à arrêter avant de lancer ce match (joueur ou table pris) */
  friendlies: Friendly[];
}

/** Match amical proposé à des joueurs en attente, sur une table libre. */
export interface FriendlySuggestion {
  a: PlayerId;
  b: PlayerId;
  table: number;
}

/** Données utiles aux matchs amicaux. */
export interface QueueExtra {
  friendlies?: Friendly[];
  /** tous les participants */
  players?: PlayerId[];
  withdrawn?: Record<PlayerId, number>;
}

export interface Queue {
  /** matchs en cours, par table */
  live: MatchView[];
  /** matchs à annoncer maintenant sur les tables libres (le premier = prochain match à annoncer) */
  toAnnounce: Assignment[];
  /** matchs prêts suivants, dans l'ordre conseillé */
  upcoming: { match: MatchView; busy: PlayerId[]; resting: PlayerId[] }[];
  /** matchs dont les joueurs ne sont pas encore connus */
  waiting: MatchView[];
  /** matchs terminés, du plus récent au plus ancien */
  done: MatchView[];
  freeTables: number[];
  /** matchs amicaux en cours */
  friendlies: Friendly[];
  /** matchs amicaux proposés (tables libres, joueurs en attente) */
  suggestions: FriendlySuggestion[];
}

const players = (m: MatchView) => [m.a, m.b].filter((x): x is PlayerId => !!x);

/**
 * Propose l'ordre des matchs pour finir le plus vite possible :
 * - remplit toutes les tables libres en parallèle ;
 * - n'appelle jamais un joueur déjà sur une table ;
 * - évite qu'un joueur qui vient de finir rejoue aussitôt (s'il y a une alternative) ;
 * - fait passer les barrages en premier (ils débloquent les tableaux), puis les joueurs qui ont le plus
 *   de matchs restants, puis les tours des tableaux dans l'ordre.
 */
export function buildQueue(view: TournamentView, tables: number, extra: QueueExtra = {}): Queue {
  const nTables = Math.max(1, tables);
  const friendlies = (extra.friendlies ?? []).filter((f) => f.endedAt === undefined);
  const friendlyTable = new Set(friendlies.map((f) => f.table));
  const live = view.matches.filter((m) => m.status === 'live').sort((a, b) => (a.live?.table ?? 0) - (b.live?.table ?? 0));
  const used = new Set(live.map((m) => m.live!.table));
  const freeTables = Array.from({ length: nTables }, (_, i) => i + 1).filter((t) => !used.has(t));
  const busy = new Set(live.flatMap(players));

  const done = view.matches
    .filter((m) => (m.status === 'done' || m.status === 'walkover') && m.result)
    .sort((a, b) => b.result!.at - a.result!.at);
  // joueurs sortis de table « à l'instant » : les derniers matchs terminés (une rotation de tables)
  const resting = new Set(
    done
      .filter((m) => m.status === 'done' && !m.result!.walkover)
      .slice(0, Math.max(1, Math.floor(nTables / 2)))
      .flatMap(players),
  );

  const ready = view.matches.filter((m) => m.status === 'ready');
  const remaining = new Map<PlayerId, number>();
  for (const m of view.matches) {
    if (m.status === 'ready' || m.status === 'live' || (m.status === 'pending' && m.a && m.b)) for (const p of players(m)) remaining.set(p, (remaining.get(p) ?? 0) + 1);
  }
  const isBracket = (m: MatchView) => m.phase === 'bracket' || m.phase === 'prelim';
  // les barrages débloquent les deux tableaux : ils passent avant les matchs de poule restants
  const stage = (m: MatchView) => (m.phase === 'barrage' ? -1 : isBracket(m) ? m.order : 0);
  const key = (m: MatchView) => {
    const ps = players(m);
    const rest = ps.filter((p) => resting.has(p)).length;
    const load = ps.reduce((acc, p) => acc + (remaining.get(p) ?? 0), 0);
    return [rest, stage(m), -load, m.order, m.poolIndex ?? 0];
  };
  const sorted = [...ready].sort((x, y) => {
    const kx = key(x);
    const ky = key(y);
    for (let i = 0; i < kx.length; i++) if (kx[i] !== ky[i]) return kx[i] - ky[i];
    return x.id < y.id ? -1 : 1;
  });

  const toAnnounce: Assignment[] = [];
  const taken = new Set(busy);
  const assigned = new Set<string>();
  // les matchs officiels passent avant les amicaux : tables sans amical d'abord, puis tables d'amicaux
  const tableOrder = [...freeTables.filter((t) => !friendlyTable.has(t)), ...freeTables.filter((t) => friendlyTable.has(t))];
  for (const table of tableOrder) {
    const m = sorted.find((c) => !assigned.has(c.id) && players(c).every((p) => !taken.has(p)));
    if (!m) break;
    assigned.add(m.id);
    players(m).forEach((p) => taken.add(p));
    const ps = players(m);
    toAnnounce.push({ table, match: m, friendlies: friendlies.filter((f) => f.table === table || ps.includes(f.a) || ps.includes(f.b)) });
  }
  const upcoming = sorted
    .filter((m) => !assigned.has(m.id))
    .map((match) => ({ match, busy: players(match).filter((p) => taken.has(p)), resting: players(match).filter((p) => resting.has(p)) }));
  const waiting = view.matches.filter((m) => m.status === 'pending');

  // ---- matchs amicaux : joueurs en attente sur les tables qui restent libres
  const usedTables = new Set([...toAnnounce.map((a) => a.table), ...friendlyTable]);
  const spare = freeTables.filter((t) => !usedTables.has(t));
  const inFriendly = new Set(friendlies.flatMap((f) => [f.a, f.b]));
  const lastActive = new Map<PlayerId, number>();
  const touch = (p: PlayerId, at: number) => lastActive.set(p, Math.max(lastActive.get(p) ?? 0, at));
  for (const m of done) for (const p of players(m)) touch(p, m.result!.at);
  for (const f of extra.friendlies ?? []) for (const p of [f.a, f.b]) touch(p, f.endedAt ?? f.startedAt);
  const idle = (extra.players ?? [])
    .filter((p) => !taken.has(p) && !inFriendly.has(p) && !(p in (extra.withdrawn ?? {})))
    .sort((x, y) => (lastActive.get(x) ?? 0) - (lastActive.get(y) ?? 0));
  // jamais deux joueurs qui se sont déjà affrontés (match officiel ou amical) ou qui doivent encore se rencontrer :
  // l'amical sert à changer d'adversaire
  const pairKey = (x: PlayerId, y: PlayerId) => (x < y ? `${x}|${y}` : `${y}|${x}`);
  const met = new Set((extra.friendlies ?? []).map((f) => pairKey(f.a, f.b)));
  for (const m of view.matches) if (m.a && m.b && m.status !== 'bye') met.add(pairKey(m.a, m.b));
  const suggestions: FriendlySuggestion[] = [];
  const pool = [...idle];
  for (const table of spare) {
    let pair: [PlayerId, PlayerId] | null = null;
    for (let i = 0; i < pool.length && !pair; i++) {
      const j = pool.findIndex((b, k) => k > i && !met.has(pairKey(pool[i], b)));
      if (j >= 0) pair = [pool[i], pool[j]];
    }
    if (!pair) break;
    const [a, b] = pair;
    pool.splice(pool.indexOf(a), 1);
    pool.splice(pool.indexOf(b), 1);
    suggestions.push({ a, b, table });
  }
  return { live, toAnnounce, upcoming, waiting, done, freeTables, friendlies, suggestions };
}
