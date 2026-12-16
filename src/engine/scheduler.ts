import type { MatchView, PlayerId, TournamentView } from './types';

export interface Assignment {
  table: number;
  match: MatchView;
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
export function buildQueue(view: TournamentView, tables: number): Queue {
  const nTables = Math.max(1, tables);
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
  for (const table of freeTables) {
    const m = sorted.find((c) => !assigned.has(c.id) && players(c).every((p) => !taken.has(p)));
    if (!m) break;
    assigned.add(m.id);
    players(m).forEach((p) => taken.add(p));
    toAnnounce.push({ table, match: m });
  }
  const upcoming = sorted
    .filter((m) => !assigned.has(m.id))
    .map((match) => ({ match, busy: players(match).filter((p) => taken.has(p)), resting: players(match).filter((p) => resting.has(p)) }));
  const waiting = view.matches.filter((m) => m.status === 'pending');
  return { live, toAnnounce, upcoming, waiting, done, freeTables };
}
