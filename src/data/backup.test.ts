import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { checkBackup, exportBackup, restoreBackup } from './backup';
import { db, getClub } from './db';
import { addGroup, addPlayer, createClub } from './repo';
import { buildSnapshot, isSnapshot } from '../domain/snapshot';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('sauvegarde et restauration', () => {
  it('exporte puis restaure toutes les données à l’identique', async () => {
    await createClub('Club A');
    const g = await addGroup('G');
    await addPlayer({ firstName: 'Léa', lastName: 'Petit', groupIds: [g.id], licence: '123' });
    const backup = JSON.parse(JSON.stringify(await exportBackup()));
    expect(checkBackup(backup)).toBeNull();
    await Promise.all(db.tables.map((t) => t.clear()));
    await createClub('Autre');
    await restoreBackup(backup);
    expect((await getClub())!.name).toBe('Club A');
    expect(await db.players.count()).toBe(1);
    expect(await db.seasons.count()).toBe(1);
    expect(await db.levels.count()).toBe(5);
  });

  it('restaure une ancienne sauvegarde (groupe = niveau) en séparant groupes et niveaux', async () => {
    const legacy = {
      app: 'tournois-tt',
      version: 1,
      exportedAt: '2026-01-01',
      club: { name: 'Vieux club', createdAt: '2026-01-01', currentSeasonId: 's' },
      groups: [{ id: 'g', name: 'Adultes', levelName: 'Smash', order: 0, maxPoints: 1000, minPoints: 400, coefficient: 1.5, curve: 'wtt' }],
      players: [],
      seasons: [{ id: 's', name: 'S', startDate: '2026-01-01', archived: false }],
      tournaments: [{ id: 't', name: 'T', date: '2026-01-02', seasonId: 's', groupId: 'g', status: 'draft', data: {}, createdAt: '2026-01-02' }],
    };
    await restoreBackup(legacy as never);
    const g = (await db.groups.get('g'))!;
    expect(g).toEqual({ id: 'g', name: 'Adultes', order: 0 });
    const t = (await db.tournaments.get('t'))!;
    expect(t.groupIds).toEqual(['g']);
    expect(t.coefficient).toBe(1.5);
    const level = (await db.levels.get(t.levelId))!;
    expect(level).toMatchObject({ maxPoints: 1000, minPoints: 400, curve: 'wtt' });
    expect(level.name).toBe('Smash (Adultes)');
    expect(await db.tournaments.where('groupIds').equals('g').count()).toBe(1);
  });

  it('refuse un fichier étranger', () => {
    expect(checkBackup({ foo: 1 })).not.toBeNull();
    expect(checkBackup(null)).not.toBeNull();
    expect(checkBackup({ app: 'tournois-tt', version: 99, groups: [], players: [], seasons: [], tournaments: [] })).not.toBeNull();
  });

  it('l’instantané public ne contient pas les numéros de licence', async () => {
    await createClub('Club A');
    await addPlayer({ firstName: 'Léa', lastName: 'Petit', groupIds: [], licence: 'LIC-XYZ-987' });
    const snap = buildSnapshot(await exportBackup());
    expect(isSnapshot(snap)).toBe(true);
    expect(JSON.stringify(snap)).not.toContain('LIC-XYZ-987');
  });
});
