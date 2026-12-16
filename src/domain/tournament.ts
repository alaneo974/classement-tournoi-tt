/** Enregistrement d'un tournoi en base (l'état détaillé est défini par le moteur). */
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
  groupId: string;
  status: TournamentStatus;
  /** État du moteur (TournamentData), sérialisable en JSON */
  data: unknown;
  standings?: FinalStanding[];
  createdAt: string;
  finishedAt?: string;
}
