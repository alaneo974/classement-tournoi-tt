import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, getClub } from './db';
import {
  addGroup,
  addLevel,
  addPlayer,
  addPlayersToGroups,
  changePlayerGroup,
  createClub,
  createSeason,
  deleteGroup,
  deleteLevel,
  importPlayers,
  listGroups,
  listLevels,
  mergePlayers,
  renamePlayers,
  moveGroup,
  nextSeasonName,
  resetSeason,
  resetSeasonPoints,
  restoreDefaultLevels,
  setGroupMembers,
} from './repo';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});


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

  it('saison suivante : joueurs conservés, nom proposé', async () => {
    await createClub('C');
    const p = await addPlayer({ firstName: 'A', lastName: 'B', groupIds: [] });
    await createSeason(nextSeasonName('Saison 2025-2026'), true);
    expect(nextSeasonName('Saison 2025-2026')).toBe('Saison 2026-2027');
    expect(nextSeasonName('Été')).toMatch(/^Saison \d{4}-\d{4}$/);
    expect(await db.players.get(p.id)).toBeTruthy();
  });

  it('remise à zéro des points et réinitialisation de la saison', async () => {
    await createClub('C');
    const first = (await getClub())!.currentSeasonId!;
    const s2 = await createSeason('S2', false);
    await db.tournaments.add({ id: 't', name: 't', date: '2026-01-01', seasonId: s2.id, groupIds: ['g'], levelId: 'l', coefficient: 1, status: 'finished', data: {}, createdAt: '2026-01-01' });
    await resetSeasonPoints(s2.id);
    const after = (await db.seasons.get(s2.id))!;
    expect(after.pointsResetAt).toBeTruthy();
    expect(after.carryOverFromId).toBeUndefined();
    expect(await db.tournaments.count()).toBe(1);
    expect(await resetSeason(s2.id)).toBe(1);
    expect(await db.tournaments.count()).toBe(0);
    expect((await db.seasons.get(s2.id))!.pointsResetAt).toBeUndefined();
    expect(await db.seasons.get(first)).toBeTruthy();
  });

  it('ordonne et supprime les groupes', async () => {
    const a = await addGroup('A');
    const b = await addGroup('B');
    expect((await listGroups()).map((g) => g.id)).toEqual([a.id, b.id]);
    await moveGroup(b.id, -1);
    expect((await listGroups()).map((g) => g.id)).toEqual([b.id, a.id]);
    await moveGroup(b.id, 1);
    const p = await addPlayer({ firstName: 'X', lastName: 'Y', groupIds: [a.id, b.id] });
    await deleteGroup(a.id);
    expect((await db.players.get(p.id))!.groupIds).toEqual([b.id]);
    expect((await listGroups())[0]).toMatchObject({ id: b.id, order: 0 });
  });

  it('importe des joueurs sans doublon et change de groupe', async () => {
    const a = await addGroup('A');
    const b = await addGroup('B');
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

  it('crée le club avec les 5 niveaux WTT', async () => {
    await createClub('C');
    const levels = await listLevels();
    expect(levels.map((l) => [l.name, l.maxPoints, l.minPoints])).toEqual([
      ['Smash', 2048, 256],
      ['Champions', 1024, 128],
      ['Star Contender', 512, 64],
      ['Contender', 256, 32],
      ['Feeder', 128, 16],
    ]);
    expect(await restoreDefaultLevels()).toBe(0);
    await deleteLevel(levels[0].id);
    expect(await restoreDefaultLevels()).toBe(1);
  });

  it('niveau personnalisé, non supprimable s’il est utilisé', async () => {
    const l = await addLevel({ name: ' Interne ', maxPoints: 50, minPoints: 5, curve: 'linear' });
    expect(l.name).toBe('Interne');
    await db.tournaments.add({ id: 't', name: 't', date: '2026-01-01', seasonId: 's', groupIds: [], levelId: l.id, coefficient: 1, status: 'draft', data: {}, createdAt: '2026-01-01' });
    await expect(deleteLevel(l.id)).rejects.toThrow();
  });

  it('fixe les membres d’un groupe et crée les nouveaux joueurs', async () => {
    const a = await addGroup('A');
    const b = await addGroup('B');
    const p1 = await addPlayer({ firstName: 'Un', lastName: 'X', groupIds: [a.id, b.id] });
    const p2 = await addPlayer({ firstName: 'Deux', lastName: 'Y', groupIds: [] });
    await setGroupMembers(a.id, [p2.id], [{ firstName: 'Trois', lastName: 'Z' }]);
    expect((await db.players.get(p1.id))!.groupIds).toEqual([b.id]);
    expect((await db.players.get(p2.id))!.groupIds).toEqual([a.id]);
    const p3 = (await db.players.where('lastName').equals('Z').first())!;
    expect(p3.groupIds).toEqual([a.id]);
    await addPlayersToGroups([p2.id], [a.id, b.id]);
    expect((await db.players.get(p2.id))!.groupIds).toEqual([a.id, b.id]);
    await expect(deleteGroup(a.id)).resolves.toBeUndefined();
  });

  it('fusionne deux fiches d’un même joueur, historique compris', async () => {
    const a = await addGroup('A');
    const b = await addGroup('B');
    const keep = await addPlayer({ firstName: 'Léa', lastName: 'Petit', groupIds: [a.id] });
    const dup = await addPlayer({ firstName: 'Lea', lastName: 'PETIT', groupIds: [b.id], licence: '42' });
    await db.tournaments.add({
      id: 't', name: 'T', date: '2026-01-01', seasonId: 's', groupIds: [b.id], levelId: 'l', coefficient: 1, status: 'finished', createdAt: '2026-01-01',
      data: { entrants: [{ id: dup.id, name: 'Lea PETIT', rating: 0 }, { id: 'x', name: 'X', rating: 0 }], results: { m: { a: dup.id, b: 'x', setsA: 3, setsB: 0 } } },
      standings: [{ playerId: dup.id, place: 1, placeTo: 1, points: 100 }, { playerId: 'x', place: 2, placeTo: 2, points: 10 }],
    });
    await mergePlayers(keep.id, [keep.id, dup.id]);
    expect(await db.players.get(dup.id)).toBeUndefined();
    expect(await db.players.get(keep.id)).toMatchObject({ groupIds: [a.id, b.id], licence: '42' });
    const t = (await db.tournaments.get('t'))!;
    expect(t.standings![0].playerId).toBe(keep.id);
    expect(JSON.stringify(t.data)).not.toContain(dup.id);
    expect((t.data as { entrants: { id: string; name: string }[] }).entrants[0]).toMatchObject({ id: keep.id, name: 'Léa Petit' });
  });

  it('refuse de fusionner des joueurs qui ont joué ensemble, et renomme', async () => {
    const p1 = await addPlayer({ firstName: 'Jean', lastName: 'Dupont', groupIds: [] });
    const p2 = await addPlayer({ firstName: 'Jean', lastName: 'Dupont', groupIds: [] });
    await db.tournaments.add({
      id: 't', name: 'Open', date: '2026-01-01', seasonId: 's', groupIds: [], levelId: 'l', coefficient: 1, status: 'running', createdAt: '2026-01-01',
      data: { entrants: [{ id: p1.id, name: 'Jean Dupont', rating: 0 }, { id: p2.id, name: 'Jean Dupont', rating: 0 }] },
    });
    await expect(mergePlayers(p1.id, [p2.id])).rejects.toThrow(/Open/);
    await renamePlayers([{ id: p2.id, firstName: 'Jean', lastName: 'Dupont Jr' }]);
    expect((await db.players.get(p2.id))!.lastName).toBe('Dupont Jr');
    const entrants = ((await db.tournaments.get('t'))!.data as { entrants: { id: string; name: string }[] }).entrants;
    expect(entrants.find((e) => e.id === p2.id)!.name).toBe('Jean Dupont Jr');
  });
});
