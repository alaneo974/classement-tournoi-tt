import type { Group, Season, TournamentLevel } from './types';
import type { TournamentRecord } from './tournament';
import type { Backup } from '../data/backup';

/** Instantané publié pour la consultation par les joueurs (lecture seule, sans données personnelles superflues). */
export interface PublicSnapshot {
  app: 'tournois-tt-public';
  version: 1;
  publishedAt: string;
  clubName: string;
  currentSeasonId: string;
  seasons: Season[];
  groups: Group[];
  /** absent des instantanés publiés avant la séparation groupes / niveaux */
  levels?: TournamentLevel[];
  players: { id: string; firstName: string; lastName: string; groupIds: string[] }[];
  tournaments: TournamentRecord[];
}

export function buildSnapshot(b: Backup): PublicSnapshot {
  return {
    app: 'tournois-tt-public',
    version: 1,
    publishedAt: new Date().toISOString(),
    clubName: b.club?.name ?? 'Club',
    currentSeasonId: b.club?.currentSeasonId ?? '',
    seasons: b.seasons,
    groups: [...b.groups].sort((x, y) => x.order - y.order).map((g) => ({ id: g.id, name: g.name, order: g.order })),
    levels: [...(b.levels ?? [])].sort((x, y) => x.order - y.order),
    // pas de numéro de licence ni de joueurs archivés sans historique
    players: b.players
      .filter((p) => !p.archived || b.tournaments.some((t) => t.standings?.some((s) => s.playerId === p.id)))
      .map((p) => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, groupIds: p.groupIds })),
    // les tournois en préparation ne sont pas publiés ; l'état « en direct » n'est pas utile
    tournaments: b.tournaments.filter((t) => t.status !== 'draft').map((t) => ({ ...t, data: { ...(t.data as object), live: {} } })),
  };
}

export function isSnapshot(x: unknown): x is PublicSnapshot {
  const s = x as Partial<PublicSnapshot> | null;
  return !!s && s.app === 'tournois-tt-public' && Array.isArray(s.players) && Array.isArray(s.tournaments) && Array.isArray(s.groups) && Array.isArray(s.seasons);
}
