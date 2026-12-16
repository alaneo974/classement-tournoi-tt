import Dexie, { type EntityTable } from 'dexie';
import type { Club, Group, Player, Season } from '../domain/types';
import type { TournamentRecord } from '../domain/tournament';

export interface MetaRow {
  key: string;
  value: unknown;
}

export class TTDatabase extends Dexie {
  meta!: EntityTable<MetaRow, 'key'>;
  groups!: EntityTable<Group, 'id'>;
  players!: EntityTable<Player, 'id'>;
  seasons!: EntityTable<Season, 'id'>;
  tournaments!: EntityTable<TournamentRecord, 'id'>;

  constructor(name = 'tournois-tt') {
    super(name);
    this.version(1).stores({
      meta: 'key',
      groups: 'id, order',
      players: 'id, lastName, *groupIds',
      seasons: 'id, startDate',
      tournaments: 'id, seasonId, groupId, date, status',
    });
  }
}

export const db = new TTDatabase();

export async function getClub(): Promise<Club | undefined> {
  return (await db.meta.get('club'))?.value as Club | undefined;
}
