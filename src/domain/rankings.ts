import type { Season } from './types';
import type { TournamentRecord } from './tournament';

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

/**
 * Classement par points cumulés sur la saison (général, ou d'un groupe).
 * Égalité de points = ex æquo, sans départage.
 */
export function computeRanking(tournaments: TournamentRecord[], seasons: Season[], seasonId: string, opts: { groupId?: string; playerIds?: string[] } = {}): RankingRow[] {
  const chain = new Set(seasonChain(seasons, seasonId));
  const pts = new Map<string, { points: number; tournaments: number }>();
  for (const id of opts.playerIds ?? []) pts.set(id, { points: 0, tournaments: 0 });
  for (const t of tournaments) {
    if (t.status !== 'finished' || !t.standings || !chain.has(t.seasonId)) continue;
    if (opts.groupId && t.groupId !== opts.groupId) continue;
    for (const s of t.standings) {
      if (opts.playerIds && !opts.playerIds.includes(s.playerId)) continue;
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
