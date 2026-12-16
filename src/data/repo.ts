import type { CsvPlayerRow } from '../domain/csv';
import { newId, type Club, type Group, type Player, type Season } from '../domain/types';
import { db, getClub } from './db';

const now = () => new Date().toISOString();
const today = () => now().slice(0, 10);

// ---------- Club & saisons ----------

export async function createClub(name: string): Promise<void> {
  const season: Season = { id: newId(), name: `Saison ${seasonLabel(new Date())}`, startDate: today(), archived: false };
  await db.transaction('rw', db.meta, db.seasons, async () => {
    await db.seasons.add(season);
    await db.meta.put({ key: 'club', value: { name: name.trim(), createdAt: now(), currentSeasonId: season.id } satisfies Club });
  });
}

export function seasonLabel(d: Date): string {
  const y = d.getFullYear();
  return d.getMonth() >= 7 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

export async function updateClub(patch: Partial<Club>): Promise<void> {
  const club = await getClub();
  if (!club) throw new Error('Aucun club');
  await db.meta.put({ key: 'club', value: { ...club, ...patch } });
}

/** Passe à une nouvelle saison et archive la précédente. Joueurs et groupes sont conservés ; sans remise à zéro, les points sont reportés. */
export async function createSeason(name: string, resetPoints: boolean): Promise<Season> {
  const club = await getClub();
  const prevId = club?.currentSeasonId;
  const season: Season = { id: newId(), name: name.trim(), startDate: today(), archived: false, carryOverFromId: resetPoints ? undefined : prevId };
  await db.transaction('rw', db.meta, db.seasons, async () => {
    if (prevId) await db.seasons.update(prevId, { archived: true, endDate: today() });
    await db.seasons.add(season);
    await updateClub({ currentSeasonId: season.id });
  });
  return season;
}

/** Nom proposé pour la saison suivante : « Saison 2025-2026 » → « Saison 2026-2027 ». */
export function nextSeasonName(current?: string): string {
  const m = current?.match(/(\d{4})\s*-\s*(\d{4})/);
  if (m && current) {
    const a = Number(m[1]) + 1;
    const b = Number(m[2]) + 1;
    return current.replace(m[0], `${a}-${b}`);
  }
  return `Saison ${seasonLabel(new Date())}`;
}

/**
 * Remet les points de la saison à zéro : les tournois déjà clôturés restent consultables
 * mais ne comptent plus au classement, et le report de la saison précédente est annulé.
 */
export async function resetSeasonPoints(seasonId: string): Promise<void> {
  await db.seasons.update(seasonId, { pointsResetAt: now(), carryOverFromId: undefined });
}

/**
 * Réinitialise la saison : supprime tous ses tournois et remet ses points à zéro.
 * Joueurs et groupes sont conservés.
 */
export async function resetSeason(seasonId: string): Promise<number> {
  return db.transaction('rw', db.seasons, db.tournaments, async () => {
    const n = await db.tournaments.where('seasonId').equals(seasonId).delete();
    await db.seasons.update(seasonId, { pointsResetAt: undefined, carryOverFromId: undefined });
    return n;
  });
}

// ---------- Groupes ----------

export const DEFAULT_GROUP_SCALE = { coefficient: 1, curve: 'wtt' as const };

export async function addGroup(input: Omit<Group, 'id' | 'order'>): Promise<Group> {
  const count = await db.groups.count();
  const g: Group = { ...input, id: newId(), order: count };
  await db.groups.add(g);
  return g;
}

export async function updateGroup(id: string, patch: Partial<Omit<Group, 'id'>>): Promise<void> {
  await db.groups.update(id, patch);
}

export async function listGroups(): Promise<Group[]> {
  return db.groups.orderBy('order').toArray();
}

/** Déplace un groupe d'un cran (vers le plus fort : -1, vers le plus faible : +1). */
export async function moveGroup(id: string, delta: -1 | 1): Promise<void> {
  await db.transaction('rw', db.groups, async () => {
    const groups = await listGroups();
    const i = groups.findIndex((g) => g.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= groups.length) return;
    [groups[i], groups[j]] = [groups[j], groups[i]];
    await Promise.all(groups.map((g, order) => db.groups.update(g.id, { order })));
  });
}

export async function deleteGroup(id: string): Promise<void> {
  const used = await db.tournaments.where('groupId').equals(id).count();
  if (used > 0) throw new Error('Ce groupe a des tournois : il ne peut pas être supprimé.');
  await db.transaction('rw', db.groups, db.players, async () => {
    await db.groups.delete(id);
    const players = await db.players.where('groupIds').equals(id).toArray();
    await Promise.all(players.map((p) => db.players.update(p.id, { groupIds: p.groupIds.filter((g) => g !== id) })));
    const rest = await listGroups();
    await Promise.all(rest.map((g, order) => db.groups.update(g.id, { order })));
  });
}

// ---------- Joueurs ----------

export async function addPlayer(input: Omit<Player, 'id' | 'createdAt'>): Promise<Player> {
  const p: Player = { ...input, firstName: input.firstName.trim(), lastName: input.lastName.trim(), id: newId(), createdAt: now() };
  await db.players.add(p);
  return p;
}

export async function updatePlayer(id: string, patch: Partial<Omit<Player, 'id'>>): Promise<void> {
  await db.players.update(id, patch);
}

export async function deletePlayer(id: string): Promise<void> {
  const tournaments = await db.tournaments.toArray();
  const used = tournaments.some((t) => JSON.stringify(t.data).includes(id));
  if (used) {
    // conserve l'historique : on archive plutôt que de supprimer
    await db.players.update(id, { archived: true, groupIds: [] });
  } else {
    await db.players.delete(id);
  }
}

export async function importPlayers(rows: CsvPlayerRow[]): Promise<{ added: number; updated: number }> {
  let added = 0;
  let updated = 0;
  await db.transaction('rw', db.players, async () => {
    const existing = await db.players.toArray();
    const key = (f: string, l: string) => `${f}|${l}`.toLowerCase();
    const byName = new Map(existing.map((p) => [key(p.firstName, p.lastName), p]));
    for (const r of rows) {
      const found = byName.get(key(r.firstName, r.lastName));
      if (found) {
        const groupIds = [...new Set([...found.groupIds, ...r.groupIds])];
        await db.players.update(found.id, { groupIds, licence: r.licence ?? found.licence, archived: false });
        updated++;
      } else {
        const p = await addPlayer({ firstName: r.firstName, lastName: r.lastName, groupIds: r.groupIds, licence: r.licence });
        byName.set(key(p.firstName, p.lastName), p);
        added++;
      }
    }
  });
  return { added, updated };
}

export type GroupChangeMode = 'move' | 'add' | 'remove';

/** Action manuelle « Changer de groupe / monter d'un groupe ». */
export async function changePlayerGroup(playerId: string, mode: GroupChangeMode, fromGroupId?: string, toGroupId?: string): Promise<void> {
  const p = await db.players.get(playerId);
  if (!p) throw new Error('Joueur introuvable');
  let groupIds = [...p.groupIds];
  if ((mode === 'move' || mode === 'remove') && fromGroupId) groupIds = groupIds.filter((g) => g !== fromGroupId);
  if ((mode === 'move' || mode === 'add') && toGroupId && !groupIds.includes(toGroupId)) groupIds.push(toGroupId);
  await db.players.update(playerId, { groupIds });
}
