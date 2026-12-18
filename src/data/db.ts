import Dexie, { type EntityTable } from 'dexie';
import type { Club, Group, Player, Season, TournamentLevel } from '../domain/types';
import type { TournamentRecord } from '../domain/tournament';
import { migrateLegacy, type LegacyGroup } from '../domain/migration';

export interface MetaRow {
  key: string;
  value: unknown;
}

export class TTDatabase extends Dexie {
  meta!: EntityTable<MetaRow, 'key'>;
  groups!: EntityTable<Group, 'id'>;
  levels!: EntityTable<TournamentLevel, 'id'>;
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
    // v2 : groupes et niveaux de tournoi séparés ; un tournoi peut réunir plusieurs groupes
    this.version(2)
      .stores({
        levels: 'id, order',
        tournaments: 'id, seasonId, *groupIds, levelId, date, status',
      })
      .upgrade(async (tx) => {
        const groups = (await tx.table('groups').toArray()) as LegacyGroup[];
        const tournaments = (await tx.table('tournaments').toArray()) as TournamentRecord[];
        const club = await tx.table('meta').get('club');
        // base vide (pas encore de club) : les niveaux de base sont créés avec le club
        if (!club && groups.length === 0 && tournaments.length === 0) return;
        const m = migrateLegacy(groups, tournaments);
        await tx.table('groups').bulkPut(m.groups);
        await tx.table('levels').bulkPut(m.levels);
        await tx.table('tournaments').bulkPut(m.tournaments);
      });
  }
}

export const db = new TTDatabase();

export async function getClub(): Promise<Club | undefined> {
  return (await db.meta.get('club'))?.value as Club | undefined;
}
