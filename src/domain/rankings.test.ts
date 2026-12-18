import { describe, expect, it } from 'vitest';
import { computeRanking, playerHistory, seasonChain } from './rankings';
import type { TournamentRecord } from './tournament';
import type { Season } from './types';

const season = (id: string, carryOverFromId?: string): Season => ({ id, name: id, startDate: '2026-01-01', archived: false, carryOverFromId });
const tour = (id: string, seasonId: string, groupId: string, date: string, standings: [string, number][], status: TournamentRecord['status'] = 'finished'): TournamentRecord => ({
  id,
  name: id,
  date,
  seasonId,
  groupIds: [groupId],
  levelId: 'l',
  coefficient: 1,
  status,
  data: {},
  createdAt: date,
  standings: standings.map(([playerId, points], i) => ({ playerId, points, place: i + 1, placeTo: i + 1 })),
});

describe('classements', () => {
  const seasons = [season('s1'), season('s2', 's1'), season('s3')];
  const ts = [
    tour('t1', 's1', 'gA', '2026-01-10', [['a', 100], ['b', 50], ['c', 50]]),
    tour('t2', 's1', 'gB', '2026-01-20', [['a', 10], ['d', 60]]),
    tour('t3', 's2', 'gA', '2026-09-10', [['b', 100], ['a', 10]]),
    tour('t4', 's2', 'gA', '2026-09-20', [['c', 999]], 'running'),
  ];

  it('cumule les points de tous les groupes au général', () => {
    const r = computeRanking(ts, seasons, 's1');
    expect(r.map((x) => [x.playerId, x.points, x.rank])).toEqual([
      ['a', 110, 1],
      ['d', 60, 2],
      ['b', 50, 3],
      ['c', 50, 3],
    ]);
    expect(r.find((x) => x.playerId === 'b')!.tied).toBe(true);
  });

  it('classement par groupe', () => {
    expect(computeRanking(ts, seasons, 's1', { groupId: 'gB' }).map((x) => x.playerId)).toEqual(['d', 'a']);
  });

  it('égalité de points = ex æquo, sans départage', () => {
    const r = computeRanking([tour('x', 's1', 'g', '2026-01-01', [['p', 10], ['q', 10], ['r', 5]])], seasons, 's1');
    expect(r.map((x) => x.rank)).toEqual([1, 1, 3]);
  });

  it('report des points de la saison précédente, ou remise à zéro', () => {
    expect(seasonChain(seasons, 's2')).toEqual(['s2', 's1']);
    expect(computeRanking(ts, seasons, 's2').find((x) => x.playerId === 'b')!.points).toBe(150);
    expect(computeRanking(ts, seasons, 's3')).toEqual([]);
  });

  it('remise à zéro des points en cours de saison : seuls les tournois clôturés après comptent', () => {
    const withReset = [{ ...season('s1'), pointsResetAt: '2026-01-15' }, season('s2', 's1')];
    expect(computeRanking(ts, withReset, 's1').map((x) => [x.playerId, x.points])).toEqual([
      ['d', 60],
      ['a', 10],
    ]);
    // le report vers s2 n'apporte plus que ce qui a été gagné après la remise à zéro
    expect(computeRanking(ts, withReset, 's2').find((x) => x.playerId === 'a')!.points).toBe(20);
  });

  it('ignore les tournois non clôturés et inclut les joueurs demandés à zéro', () => {
    const r = computeRanking(ts, seasons, 's2', { playerIds: ['a', 'c', 'z'] });
    expect(r.find((x) => x.playerId === 'c')!.points).toBe(50);
    expect(r.find((x) => x.playerId === 'z')!.points).toBe(0);
  });

  it('historique et évolution du rang d’un joueur', () => {
    const h = playerHistory(ts, seasons, 's2', 'b');
    expect(h.map((x) => [x.tournamentId, x.points, x.total, x.rank])).toEqual([
      ['t1', 50, 50, 2],
      ['t3', 100, 150, 1],
    ]);
  });
});
