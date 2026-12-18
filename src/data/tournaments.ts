import { awardPoints, computeView, createTournament, type Entrant, type TournamentConfig, type TournamentData } from '../engine';
import { tournamentScale, type TournamentRecord, type TournamentStatus } from '../domain/tournament';
import { newId } from '../domain/types';
import { db } from './db';

export async function createTournamentRecord(input: { name: string; date: string; groupIds: string[]; levelId: string; coefficient: number; seasonId: string; config: TournamentConfig; entrants: Entrant[] }): Promise<string> {
  const data = createTournament(input.config, input.entrants);
  const rec: TournamentRecord = {
    id: newId(),
    name: input.name.trim(),
    date: input.date,
    groupIds: input.groupIds,
    levelId: input.levelId,
    coefficient: input.coefficient,
    seasonId: input.seasonId,
    status: 'draft',
    data,
    createdAt: new Date().toISOString(),
  };
  await db.tournaments.add(rec);
  return rec.id;
}

export async function saveTournamentData(id: string, data: TournamentData): Promise<void> {
  const rec = await db.tournaments.get(id);
  if (!rec) return;
  const started = Object.keys(data.results).length > 0 || Object.keys(data.live).length > 0;
  const status: TournamentStatus = rec.status === 'finished' ? 'finished' : started ? 'running' : 'draft';
  await db.tournaments.update(id, { data, status });
}

export async function renameTournament(id: string, name: string, date: string): Promise<void> {
  await db.tournaments.update(id, { name: name.trim(), date });
}

/** Change le niveau ou le coefficient d'un tournoi non clôturé. */
export async function updateTournamentScale(id: string, levelId: string, coefficient: number): Promise<void> {
  await db.tournaments.update(id, { levelId, coefficient });
}

export async function deleteTournament(id: string): Promise<void> {
  await db.tournaments.delete(id);
}

/** Clôture : classement final et attribution des points selon le niveau du tournoi et son coefficient. */
export async function finalizeTournament(id: string): Promise<void> {
  const rec = await db.tournaments.get(id);
  if (!rec) throw new Error('Tournoi introuvable');
  const level = await db.levels.get(rec.levelId);
  if (!level) throw new Error('Niveau de tournoi introuvable');
  const data = rec.data as TournamentData;
  const view = computeView(data);
  if (!view.standings) throw new Error('Le tournoi n’est pas terminé.');
  const standings = awardPoints(view.standings, tournamentScale(rec, level), view, data.withdrawn);
  await db.tournaments.update(id, { status: 'finished', standings, finishedAt: new Date().toISOString(), data: { ...data, live: {} } });
}

/** Rouvre un tournoi clôturé (les points sont retirés du classement jusqu'à la nouvelle clôture). */
export async function reopenTournament(id: string): Promise<void> {
  await db.tournaments.update(id, { status: 'running', standings: undefined, finishedAt: undefined });
}
