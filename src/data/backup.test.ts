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
    const g = await addGroup({ name: 'G', levelName: 'Smash', maxPoints: 100, minPoints: 10, coefficient: 1, curve: 'wtt' });
    await addPlayer({ firstName: 'Léa', lastName: 'Petit', groupIds: [g.id], licence: '123' });
    const backup = JSON.parse(JSON.stringify(await exportBackup()));
    expect(checkBackup(backup)).toBeNull();
    await Promise.all(db.tables.map((t) => t.clear()));
    await createClub('Autre');
    await restoreBackup(backup);
    expect((await getClub())!.name).toBe('Club A');
    expect(await db.players.count()).toBe(1);
    expect(await db.seasons.count()).toBe(1);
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
