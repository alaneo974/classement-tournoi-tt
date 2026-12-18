import type { Curve } from '../engine/points';

export interface Club {
  name: string;
  createdAt: string;
  currentSeasonId?: string;
}

/** Un groupe du club : un nom et ses joueurs. Le barème de points dépend du niveau du tournoi, pas du groupe. */
export interface Group {
  id: string;
  name: string;
  /** 0 = groupe le plus fort */
  order: number;
}

/** Niveau de tournoi (façon WTT : Smash, Champions…) et son barème de points. */
export interface TournamentLevel {
  id: string;
  name: string;
  /** 0 = niveau le plus haut */
  order: number;
  /** points du vainqueur */
  maxPoints: number;
  /** points du dernier */
  minPoints: number;
  curve: Curve;
}

/** Les 5 niveaux de base, du plus haut au plus bas. */
export const DEFAULT_LEVELS: Omit<TournamentLevel, 'id' | 'order'>[] = [
  { name: 'Smash', maxPoints: 2048, minPoints: 256, curve: 'wtt' },
  { name: 'Champions', maxPoints: 1024, minPoints: 128, curve: 'wtt' },
  { name: 'Star Contender', maxPoints: 512, minPoints: 64, curve: 'wtt' },
  { name: 'Contender', maxPoints: 256, minPoints: 32, curve: 'wtt' },
  { name: 'Feeder', maxPoints: 128, minPoints: 16, curve: 'wtt' },
];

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

/** « Prénom Nom » saisi dans une recherche → prénom (premier mot) et nom (le reste). */
export function splitName(text: string): { firstName: string; lastName: string } {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { firstName: '', lastName: parts[0] ?? '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

/** Recherche sans accents ni casse, sur « prénom nom » et « nom prénom ». */
export function matchesPlayer(p: Pick<Player, 'firstName' | 'lastName'>, query: string): boolean {
  const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const q = norm(query);
  if (!q) return false;
  return norm(`${p.firstName} ${p.lastName}`).includes(q) || norm(`${p.lastName} ${p.firstName}`).includes(q);
}

export function playerName(p: Pick<Player, 'firstName' | 'lastName'>): string {
  return `${p.firstName} ${p.lastName}`.trim();
}

export function newId(): string {
  return crypto.randomUUID();
}
