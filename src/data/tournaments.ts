import { awardPoints, computeView, createTournament, type Entrant, type TournamentConfig, type TournamentData } from '../engine';
import type { TournamentRecord, TournamentStatus } from '../domain/tournament';
import { newId } from '../domain/types';
import { db } from './db';

export async function createTournamentRecord(input: { name: string; date: string; groupId: string; seasonId: string; config: TournamentConfig; entrants: Entrant[] }): Promise<string> {
  const data = createTournament(input.config, input.entrants);
  const rec: TournamentRecord = {
    id: newId(),
    name: input.name.trim(),
    date: input.date,
    groupId: input.groupId,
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

export async function deleteTournament(id: string): Promise<void> {
  await db.tournaments.delete(id);
}

/** Clôture : classement final et attribution des points selon le barème du groupe. */
export async function finalizeTournament(id: string): Promise<void> {
  const rec = await db.tournaments.get(id);
  if (!rec) throw new Error('Tournoi introuvable');
  const group = await db.groups.get(rec.groupId);
  if (!group) throw new Error('Groupe introuvable');
  const data = rec.data as TournamentData;
  const view = computeView(data);
  if (!view.standings) throw new Error('Le tournoi n’est pas terminé.');
  const standings = awardPoints(view.standings, group, view, data.withdrawn);
  await db.tournaments.update(id, { status: 'finished', standings, finishedAt: new Date().toISOString(), data: { ...data, live: {} } });
}

/** Rouvre un tournoi clôturé (les points sont retirés du classement jusqu'à la nouvelle clôture). */
export async function reopenTournament(id: string): Promise<void> {
  await db.tournaments.update(id, { status: 'running', standings: undefined, finishedAt: undefined });
}
