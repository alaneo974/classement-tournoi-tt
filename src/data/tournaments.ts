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

/** Résultat d'un enregistrement : le tournoi clôturé a-t-il dû être rouvert (classement redevenu incomplet) ? */
export type SaveOutcome = 'ok' | 'recomputed' | 'reopened';

/**
 * Classement et points d'un tournoi clôturé, recalculés après une correction.
 * Si le classement n'est plus complet (score effacé…), le tournoi repasse « en cours ».
 */
async function refreshFinished(rec: TournamentRecord, data: TournamentData, levelId: string, coefficient: number): Promise<Partial<TournamentRecord>> {
  const level = await db.levels.get(levelId);
  const view = computeView(data);
  if (!level || !view.standings) return { status: 'running', standings: undefined, finishedAt: undefined };
  const standings = awardPoints(view.standings, tournamentScale({ coefficient }, level), view, data.withdrawn);
  return { status: 'finished', standings, finishedAt: rec.finishedAt ?? new Date().toISOString() };
}

export async function saveTournamentData(id: string, data: TournamentData): Promise<SaveOutcome> {
  const rec = await db.tournaments.get(id);
  if (!rec) return 'ok';
  if (rec.status === 'finished') {
    const patch = await refreshFinished(rec, data, rec.levelId, rec.coefficient ?? 1);
    await db.tournaments.update(id, { ...patch, data });
    return patch.status === 'finished' ? 'recomputed' : 'reopened';
  }
  const started = Object.keys(data.results).length > 0 || Object.keys(data.live).length > 0;
  const status: TournamentStatus = started ? 'running' : 'draft';
  await db.tournaments.update(id, { data, status });
  return 'ok';
}

export interface TournamentMeta {
  name: string;
  date: string;
  groupIds: string[];
  levelId: string;
  coefficient: number;
}

/**
 * Modifie nom, date, groupes, niveau et coefficient, y compris d'un tournoi clôturé :
 * ses points sont alors recalculés.
 */
export async function updateTournamentMeta(id: string, meta: TournamentMeta): Promise<void> {
  const rec = await db.tournaments.get(id);
  if (!rec) throw new Error('Tournoi introuvable');
  if (!(meta.coefficient > 0)) throw new Error('Coefficient invalide');
  if (meta.groupIds.length === 0) throw new Error('Choisissez au moins un groupe');
  const patch: Partial<TournamentRecord> = { name: meta.name.trim() || rec.name, date: meta.date, groupIds: meta.groupIds, levelId: meta.levelId, coefficient: meta.coefficient };
  if (rec.status === 'finished' && (meta.levelId !== rec.levelId || meta.coefficient !== rec.coefficient)) {
    Object.assign(patch, await refreshFinished(rec, rec.data as TournamentData, meta.levelId, meta.coefficient));
  }
  await db.tournaments.update(id, patch);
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

/** Retire un tournoi clôturé des classements (ses points comptent de nouveau à la prochaine clôture). */
export async function reopenTournament(id: string): Promise<void> {
  await db.tournaments.update(id, { status: 'running', standings: undefined, finishedAt: undefined });
}
