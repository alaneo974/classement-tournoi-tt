import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { TTDatabase } from './db';

describe('mise à jour de la base (v1 → v2)', () => {
  it('sépare groupes et niveaux sans changer les tournois existants', async () => {
    const name = 'test-upgrade';
    const old = new Dexie(name);
    old.version(1).stores({ meta: 'key', groups: 'id, order', players: 'id, lastName, *groupIds', seasons: 'id, startDate', tournaments: 'id, seasonId, groupId, date, status' });
    await old.table('meta').put({ key: 'club', value: { name: 'C', createdAt: '2026-01-01', currentSeasonId: 's' } });
    await old.table('groups').put({ id: 'g', name: 'Adultes', levelName: 'Champions', order: 0, maxPoints: 1024, minPoints: 128, coefficient: 1, curve: 'wtt' });
    await old.table('tournaments').put({ id: 't', name: 'T', date: '2026-01-02', seasonId: 's', groupId: 'g', status: 'finished', data: {}, createdAt: '2026-01-02', standings: [] });
    old.close();

    const db = new TTDatabase(name);
    const t = (await db.tournaments.get('t'))!;
    expect(t.groupIds).toEqual(['g']);
    expect((await db.levels.get(t.levelId))!.name).toBe('Champions');
    expect(await db.levels.count()).toBe(5);
    expect(await db.groups.get('g')).toEqual({ id: 'g', name: 'Adultes', order: 0 });
    db.close();
  });
});
