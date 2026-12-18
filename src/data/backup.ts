import type { Club, Group, Player, Season, TournamentLevel } from '../domain/types';
import { migrateLegacy, type LegacyGroup } from '../domain/migration';
import type { TournamentRecord } from '../domain/tournament';
import { db, getClub } from './db';

export const BACKUP_APP = 'tournois-tt';
/** v2 : niveaux de tournoi séparés des groupes */
export const BACKUP_VERSION = 2;

export interface Backup {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  club: Club | null;
  groups: Group[];
  /** absent des sauvegardes v1 */
  levels?: TournamentLevel[];
  players: Player[];
  seasons: Season[];
  tournaments: TournamentRecord[];
}

export async function exportBackup(): Promise<Backup> {
  const [club, groups, levels, players, seasons, tournaments] = await Promise.all([
    getClub(),
    db.groups.toArray(),
    db.levels.toArray(),
    db.players.toArray(),
    db.seasons.toArray(),
    db.tournaments.toArray(),
  ]);
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), club: club ?? null, groups, levels, players, seasons, tournaments };
}

/** Vérifie la structure d'une sauvegarde ; renvoie un message d'erreur ou null. */
export function checkBackup(x: unknown): string | null {
  if (!x || typeof x !== 'object') return 'Fichier illisible.';
  const b = x as Partial<Backup>;
  if (b.app !== BACKUP_APP) return 'Ce fichier n’est pas une sauvegarde de Tournois TT.';
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION) return 'Sauvegarde d’une version plus récente de l’application.';
  for (const k of ['groups', 'players', 'seasons', 'tournaments'] as const) if (!Array.isArray(b[k])) return `Sauvegarde incomplète (${k}).`;
  return null;
}

/** Remplace toutes les données locales par celles de la sauvegarde. */
export async function restoreBackup(b: Backup): Promise<void> {
  const err = checkBackup(b);
  if (err) throw new Error(err);
  // ancienne sauvegarde (groupe = niveau + barème) : convertie au nouveau modèle
  const m = b.levels ? { groups: b.groups, levels: b.levels, tournaments: b.tournaments } : migrateLegacy(b.groups as LegacyGroup[], b.tournaments);
  await db.transaction('rw', [db.meta, db.groups, db.levels, db.players, db.seasons, db.tournaments], async () => {
    await Promise.all([db.meta.where('key').equals('club').delete(), db.groups.clear(), db.levels.clear(), db.players.clear(), db.seasons.clear(), db.tournaments.clear()]);
    if (b.club) await db.meta.put({ key: 'club', value: b.club });
    await db.groups.bulkAdd(m.groups);
    await db.levels.bulkAdd(m.levels);
    await db.players.bulkAdd(b.players);
    await db.seasons.bulkAdd(b.seasons);
    await db.tournaments.bulkAdd(m.tournaments);
  });
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  downloadBlob(filename, blob);
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
