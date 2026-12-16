import type { Curve } from '../engine/points';

export interface Club {
  name: string;
  createdAt: string;
  currentSeasonId?: string;
}

/** Un groupe = un niveau de tournoi (Smash, Champions, Star Contender…), avec son barème. */
export interface Group {
  id: string;
  name: string;
  levelName: string;
  /** 0 = groupe le plus fort */
  order: number;
  coefficient: number;
  maxPoints: number;
  minPoints: number;
  curve: Curve;
}

export interface Player {
  id: string;
  firstName: string;
  lastName: string;
  groupIds: string[];
  licence?: string;
  archived?: boolean;
  createdAt: string;
}

export interface Season {
  id: string;
  name: string;
  startDate: string;
  endDate?: string;
  archived: boolean;
  /** Si défini, les points de cette saison précédente sont reportés (pas de remise à zéro). */
  carryOverFromId?: string;
  /** Points remis à zéro à cette date (ISO) : seuls les tournois clôturés après comptent. */
  pointsResetAt?: string;
}

export const LEVEL_SUGGESTIONS = ['Smash', 'Finals', 'Champions', 'Star Contender', 'Contender', 'Feeder', 'Youth Star', 'Youth Contender'];

export function playerName(p: Pick<Player, 'firstName' | 'lastName'>): string {
  return `${p.firstName} ${p.lastName}`.trim();
}

export function newId(): string {
  return crypto.randomUUID();
}
