import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, getClub } from './db';
import { addGroup, addPlayer, autoFixGroupScales, changePlayerGroup, createClub, createSeason, deleteGroup, importPlayers, listGroups, moveGroup } from './repo';
import { validateScales } from '../engine/points';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

const grp = (name: string, maxPoints: number, minPoints: number) => ({ name, levelName: name, maxPoints, minPoints, coefficient: 1, curve: 'wtt' as const });

describe('stockage local', () => {
  it('crée le club avec une saison courante', async () => {
    await createClub('  TT Club  ');
    const club = await getClub();
    expect(club?.name).toBe('TT Club');
    expect(await db.seasons.get(club!.currentSeasonId!)).toBeTruthy();
  });

  it('nouvelle saison : archive l’ancienne, report des points selon l’option', async () => {
    await createClub('C');
    const first = (await getClub())!.currentSeasonId!;
    const s2 = await createSeason('S2', false);
    expect(s2.carryOverFromId).toBe(first);
    expect((await db.seasons.get(first))!.archived).toBe(true);
    const s3 = await createSeason('S3', true);
    expect(s3.carryOverFromId).toBeUndefined();
    expect((await getClub())!.currentSeasonId).toBe(s3.id);
  });

  it('ordonne, corrige et supprime les groupes', async () => {
    const a = await addGroup(grp('A', 1000, 300));
    const b = await addGroup(grp('B', 500, 100));
    expect((await listGroups()).map((g) => g.id)).toEqual([a.id, b.id]);
    await moveGroup(b.id, -1);
    expect((await listGroups()).map((g) => g.id)).toEqual([b.id, a.id]);
    await moveGroup(b.id, 1);
    await autoFixGroupScales();
    expect(validateScales(await listGroups())).toEqual([]);
    const p = await addPlayer({ firstName: 'X', lastName: 'Y', groupIds: [a.id, b.id] });
    await deleteGroup(a.id);
    expect((await db.players.get(p.id))!.groupIds).toEqual([b.id]);
    expect((await listGroups())[0]).toMatchObject({ id: b.id, order: 0 });
  });

  it('importe des joueurs sans doublon et change de groupe', async () => {
    const a = await addGroup(grp('A', 1000, 600));
    const b = await addGroup(grp('B', 500, 100));
    const r1 = await importPlayers([{ line: 1, firstName: 'Jean', lastName: 'Dupont', groupIds: [b.id] }]);
    const r2 = await importPlayers([{ line: 1, firstName: 'jean', lastName: 'dupont', groupIds: [a.id] }]);
    expect(r1).toEqual({ added: 1, updated: 0 });
    expect(r2).toEqual({ added: 0, updated: 1 });
    const p = (await db.players.toArray())[0];
    expect(p.groupIds).toEqual([b.id, a.id]);
    await changePlayerGroup(p.id, 'remove', a.id);
    await changePlayerGroup(p.id, 'move', b.id, a.id);
    expect((await db.players.get(p.id))!.groupIds).toEqual([a.id]);
  });
});
