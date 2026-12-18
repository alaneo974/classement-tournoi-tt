import type { Season } from './types';
import { tournamentGroupIds, type TournamentRecord } from './tournament';

export interface RankingRow {
  playerId: string;
  points: number;
  /** rang avec ex æquo (1, 2, 2, 4…) */
  rank: number;
  tied: boolean;
  tournaments: number;
}

/** Saisons dont les points comptent : la saison + celles reportées (sans remise à zéro). */
export function seasonChain(seasons: Season[], seasonId: string): string[] {
  const chain: string[] = [];
  let cur = seasons.find((s) => s.id === seasonId);
  while (cur && !chain.includes(cur.id)) {
    chain.push(cur.id);
    cur = cur.carryOverFromId ? seasons.find((s) => s.id === cur!.carryOverFromId) : undefined;
  }
  return chain;
}

/** Un tournoi clôturé compte-t-il pour sa saison (pas annulé par une remise à zéro des points) ? */
export function countsForSeason(t: TournamentRecord, seasons: Season[]): boolean {
  const resetAt = seasons.find((s) => s.id === t.seasonId)?.pointsResetAt;
  return !resetAt || (t.finishedAt ?? t.createdAt) > resetAt;
}

/**
 * Classement par points cumulés sur la saison (général, ou d'un groupe).
 * Égalité de points = ex æquo, sans départage.
 * Classement d'un groupe : les tournois de ce groupe ; si un tournoi réunit plusieurs groupes
 * et que `members` (joueurs du groupe) est fourni, seuls ces joueurs y marquent des points pour ce groupe.
 */
export function computeRanking(
  tournaments: TournamentRecord[],
  seasons: Season[],
  seasonId: string,
  opts: { groupId?: string; playerIds?: string[]; members?: string[] } = {},
): RankingRow[] {
  const chain = new Set(seasonChain(seasons, seasonId));
  const pts = new Map<string, { points: number; tournaments: number }>();
  for (const id of opts.playerIds ?? []) pts.set(id, { points: 0, tournaments: 0 });
  for (const t of tournaments) {
    if (t.status !== 'finished' || !t.standings || !chain.has(t.seasonId) || !countsForSeason(t, seasons)) continue;
    if (opts.groupId && !tournamentGroupIds(t).includes(opts.groupId)) continue;
    const shared = !!opts.groupId && !!opts.members && tournamentGroupIds(t).length > 1;
    for (const s of t.standings) {
      if (opts.playerIds && !opts.playerIds.includes(s.playerId)) continue;
      if (shared && !opts.members!.includes(s.playerId)) continue;
      const cur = pts.get(s.playerId) ?? { points: 0, tournaments: 0 };
      cur.points += s.points;
      cur.tournaments += 1;
      pts.set(s.playerId, cur);
    }
  }
  const rows = [...pts.entries()].map(([playerId, v]) => ({ playerId, ...v })).sort((a, b) => b.points - a.points);
  return rows.map((r) => {
    const rank = rows.findIndex((x) => x.points === r.points) + 1;
    const tied = rows.filter((x) => x.points === r.points).length > 1;
    return { ...r, rank, tied };
  });
}

export interface HistoryPoint {
  tournamentId: string;
  date: string;
  name: string;
  groupIds: string[];
  levelId: string;
  coefficient: number;
  place: number;
  placeTo: number;
  points: number;
  /** total de la saison après ce tournoi */
  total: number;
  /** rang au classement général après ce tournoi */
  rank: number;
}

/** Historique d'un joueur sur une saison (avec reports) : résultats et évolution au classement général. */
export function playerHistory(tournaments: TournamentRecord[], seasons: Season[], seasonId: string, playerId: string): HistoryPoint[] {
  const chain = new Set(seasonChain(seasons, seasonId));
  const done = tournaments
    .filter((t) => t.status === 'finished' && t.standings && chain.has(t.seasonId) && countsForSeason(t, seasons))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.finishedAt ?? '').localeCompare(b.finishedAt ?? ''));
  const out: HistoryPoint[] = [];
  for (let i = 0; i < done.length; i++) {
    const t = done[i];
    const s = t.standings!.find((x) => x.playerId === playerId);
    if (!s) continue;
    const upTo = done.slice(0, i + 1);
    const ranking = computeRanking(upTo, seasons, seasonId);
    const row = ranking.find((r) => r.playerId === playerId)!;
    out.push({ tournamentId: t.id, date: t.date, name: t.name, groupIds: tournamentGroupIds(t), levelId: t.levelId, coefficient: t.coefficient ?? 1, place: s.place, placeTo: s.placeTo, points: s.points, total: row.points, rank: row.rank });
  }
  return out;
}
