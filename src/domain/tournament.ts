/** Enregistrement d'un tournoi en base (l'état détaillé est défini par le moteur). */
import type { Scale } from '../engine/points';
import type { TournamentLevel } from './types';

export type TournamentStatus = 'draft' | 'running' | 'finished';

export interface FinalStanding {
  playerId: string;
  /** place (meilleure place en cas d'ex æquo) */
  place: number;
  /** dernière place couverte (≠ place si ex æquo) */
  placeTo: number;
  points: number;
}

export interface TournamentRecord {
  id: string;
  name: string;
  date: string;
  seasonId: string;
  /** groupes du club concernés par le tournoi (un ou plusieurs) */
  groupIds: string[];
  /** niveau du tournoi (barème de points) */
  levelId: string;
  /** multiplie les points du niveau (1 par défaut) */
  coefficient: number;
  /** @deprecated ancien format (un seul groupe) : lu seulement pour les données anciennes */
  groupId?: string;
  status: TournamentStatus;
  /** État du moteur (TournamentData), sérialisable en JSON */
  data: unknown;
  standings?: FinalStanding[];
  createdAt: string;
  finishedAt?: string;
}

/** Groupes d'un tournoi, y compris pour les données de l'ancien format. */
export function tournamentGroupIds(t: { groupIds?: string[]; groupId?: string }): string[] {
  return t.groupIds ?? (t.groupId ? [t.groupId] : []);
}

/** Barème appliqué à un tournoi : celui de son niveau, multiplié par son coefficient. */
export function tournamentScale(t: Pick<TournamentRecord, 'coefficient'>, level: Pick<TournamentLevel, 'maxPoints' | 'minPoints' | 'curve'>): Scale {
  return { maxPoints: level.maxPoints, minPoints: level.minPoints, curve: level.curve, coefficient: t.coefficient ?? 1 };
}

/** « Smash ×1,5 · Adultes + Jeunes » : niveau (et coefficient s'il n'est pas 1), puis groupes. */
export function tournamentLabel(
  t: { groupIds?: string[]; groupId?: string; levelId?: string; coefficient?: number },
  groups: { id: string; name: string }[],
  levels: { id: string; name: string }[] = [],
): string {
  const level = levels.find((l) => l.id === t.levelId)?.name;
  const coef = t.coefficient && t.coefficient !== 1 ? ` ×${t.coefficient.toLocaleString('fr-FR')}` : '';
  const gnames = tournamentGroupIds(t)
    .map((id) => groups.find((g) => g.id === id)?.name)
    .filter(Boolean)
    .join(' + ');
  return [level ? `${level}${coef}` : '', gnames].filter(Boolean).join(' · ');
}
