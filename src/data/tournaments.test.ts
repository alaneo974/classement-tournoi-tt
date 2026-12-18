import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearResult, computeView, DEFAULT_CONFIG, recordResult, type TournamentData } from '../engine';
import { makeEntrants } from '../engine/testing';
import { db } from './db';
import { addLevel } from './repo';
import { createTournamentRecord, finalizeTournament, saveTournamentData, updateTournamentMeta } from './tournaments';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

/** Poule unique de 3 : le premier joueur de chaque match gagne 3-0. */
async function finishedTournament() {
  const level = await addLevel({ name: 'Test', maxPoints: 100, minPoints: 10, curve: 'linear' });
  const id = await createTournamentRecord({
    name: 'T',
    date: '2026-01-01',
    groupIds: ['g'],
    levelId: level.id,
    coefficient: 1,
    seasonId: 's',
    config: { ...DEFAULT_CONFIG, format: 'pools', poolCount: 1, drawMode: 'random' },
    entrants: makeEntrants(3),
  });
  let data = (await db.tournaments.get(id))!.data as TournamentData;
  for (const m of computeView(data).matches) data = recordResult(data, m.id, { a: m.a!, b: m.b!, setsA: 3, setsB: 0 });
  await saveTournamentData(id, data);
  await finalizeTournament(id);
  return { id, level };
}

const pointsOf = async (id: string) => Object.fromEntries((await db.tournaments.get(id))!.standings!.map((s) => [s.playerId, s.points]));

describe('correction d’un tournoi clôturé', () => {
  it('recalcule les points après correction d’un score', async () => {
    const { id } = await finishedTournament();
    const before = await pointsOf(id);
    const rec = (await db.tournaments.get(id))!;
    let data = rec.data as TournamentData;
    // inverse tous les résultats : le classement s'inverse
    for (const m of computeView(data).matches) data = recordResult(data, m.id, { a: m.a!, b: m.b!, setsA: 0, setsB: 3 });
    expect(await saveTournamentData(id, data)).toBe('recomputed');
    const after = (await db.tournaments.get(id))!;
    expect(after.status).toBe('finished');
    expect(after.finishedAt).toBe(rec.finishedAt);
    expect(await pointsOf(id)).not.toEqual(before);
    expect(Object.values(await pointsOf(id)).sort((a, b) => b - a)).toEqual([100, 55, 10]);
  });

  it('repasse en cours si un score est effacé', async () => {
    const { id } = await finishedTournament();
    const data = (await db.tournaments.get(id))!.data as TournamentData;
    const m = computeView(data).matches[0];
    expect(await saveTournamentData(id, clearResult(data, m.id))).toBe('reopened');
    const rec = (await db.tournaments.get(id))!;
    expect(rec.status).toBe('running');
    expect(rec.standings).toBeUndefined();
  });

  it('modifie nom, coefficient, niveau et groupes après la clôture', async () => {
    const { id, level } = await finishedTournament();
    await updateTournamentMeta(id, { name: ' Nouveau ', date: '2026-02-02', groupIds: ['g', 'h'], levelId: level.id, coefficient: 2 });
    let rec = (await db.tournaments.get(id))!;
    expect(rec).toMatchObject({ name: 'Nouveau', date: '2026-02-02', groupIds: ['g', 'h'], coefficient: 2, status: 'finished' });
    expect(Object.values(await pointsOf(id)).sort((a, b) => b - a)).toEqual([200, 110, 20]);
    const other = await addLevel({ name: 'Autre', maxPoints: 50, minPoints: 0, curve: 'linear' });
    await updateTournamentMeta(id, { name: 'Nouveau', date: '2026-02-02', groupIds: ['g'], levelId: other.id, coefficient: 1 });
    rec = (await db.tournaments.get(id))!;
    expect(rec.levelId).toBe(other.id);
    expect(Object.values(await pointsOf(id)).sort((a, b) => b - a)).toEqual([50, 25, 0]);
    await expect(updateTournamentMeta(id, { name: 'X', date: '2026-02-02', groupIds: [], levelId: other.id, coefficient: 1 })).rejects.toThrow();
  });
});
