import type { CsvPlayerRow } from '../domain/csv';
import { defaultLevels } from '../domain/migration';
import { DEFAULT_LEVELS, newId, playerName, type Club, type Group, type Player, type Season, type TournamentLevel } from '../domain/types';
import { db, getClub } from './db';

const now = () => new Date().toISOString();
const today = () => now().slice(0, 10);

// ---------- Club & saisons ----------

export async function createClub(name: string): Promise<void> {
  const season: Season = { id: newId(), name: `Saison ${seasonLabel(new Date())}`, startDate: today(), archived: false };
  await db.transaction('rw', db.meta, db.seasons, db.levels, async () => {
    await db.seasons.add(season);
    await db.meta.put({ key: 'club', value: { name: name.trim(), createdAt: now(), currentSeasonId: season.id } satisfies Club });
    if ((await db.levels.count()) === 0) await db.levels.bulkAdd(defaultLevels());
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

export async function addGroup(name: string): Promise<Group> {
  const count = await db.groups.count();
  const g: Group = { id: newId(), name: name.trim(), order: count };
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
  const used = await db.tournaments.where('groupIds').equals(id).count();
  if (used > 0) throw new Error('Ce groupe a des tournois : il ne peut pas être supprimé.');
  await db.transaction('rw', db.groups, db.players, async () => {
    await db.groups.delete(id);
    const players = await db.players.where('groupIds').equals(id).toArray();
    await Promise.all(players.map((p) => db.players.update(p.id, { groupIds: p.groupIds.filter((g) => g !== id) })));
    const rest = await listGroups();
    await Promise.all(rest.map((g, order) => db.groups.update(g.id, { order })));
  });
}

export interface NewPlayerName {
  firstName: string;
  lastName: string;
}

/**
 * Fixe les membres d'un groupe : ajoute les joueurs choisis, retire les autres,
 * et crée les nouveaux joueurs (directement membres du groupe).
 */
export async function setGroupMembers(groupId: string, playerIds: string[], newPlayers: NewPlayerName[] = []): Promise<void> {
  const keep = new Set(playerIds);
  await db.transaction('rw', db.players, async () => {
    const all = await db.players.toArray();
    for (const p of all) {
      const has = p.groupIds.includes(groupId);
      if (keep.has(p.id) && (!has || p.archived)) await db.players.update(p.id, { groupIds: has ? p.groupIds : [...p.groupIds, groupId], archived: false });
      else if (!keep.has(p.id) && has) await db.players.update(p.id, { groupIds: p.groupIds.filter((g) => g !== groupId) });
    }
    for (const n of newPlayers) await addPlayer({ ...n, groupIds: [groupId] });
  });
}

/** Ajoute des joueurs existants à des groupes (sans les retirer d'ailleurs). */
export async function addPlayersToGroups(playerIds: string[], groupIds: string[]): Promise<void> {
  await db.transaction('rw', db.players, async () => {
    for (const id of playerIds) {
      const p = await db.players.get(id);
      if (!p) continue;
      const next = [...new Set([...p.groupIds, ...groupIds])];
      if (next.length !== p.groupIds.length || p.archived) await db.players.update(id, { groupIds: next, archived: false });
    }
  });
}

// ---------- Niveaux de tournoi ----------

export async function listLevels(): Promise<TournamentLevel[]> {
  return db.levels.orderBy('order').toArray();
}

export async function addLevel(input: Omit<TournamentLevel, 'id' | 'order'>): Promise<TournamentLevel> {
  const count = await db.levels.count();
  const l: TournamentLevel = { ...input, name: input.name.trim(), id: newId(), order: count };
  await db.levels.add(l);
  return l;
}

export async function updateLevel(id: string, patch: Partial<Omit<TournamentLevel, 'id'>>): Promise<void> {
  await db.levels.update(id, patch);
}

export async function moveLevel(id: string, delta: -1 | 1): Promise<void> {
  await db.transaction('rw', db.levels, async () => {
    const levels = await listLevels();
    const i = levels.findIndex((l) => l.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= levels.length) return;
    [levels[i], levels[j]] = [levels[j], levels[i]];
    await Promise.all(levels.map((l, order) => db.levels.update(l.id, { order })));
  });
}

export async function deleteLevel(id: string): Promise<void> {
  const used = await db.tournaments.where('levelId').equals(id).count();
  if (used > 0) throw new Error('Des tournois utilisent ce niveau : il ne peut pas être supprimé.');
  await db.transaction('rw', db.levels, async () => {
    await db.levels.delete(id);
    const rest = await listLevels();
    await Promise.all(rest.map((l, order) => db.levels.update(l.id, { order })));
  });
}

/** Recrée les niveaux de base manquants (Smash, Champions, Star Contender, Contender, Feeder). */
export async function restoreDefaultLevels(): Promise<number> {
  return db.transaction('rw', db.levels, async () => {
    const levels = await listLevels();
    const missing = DEFAULT_LEVELS.filter((d) => !levels.some((l) => l.name.toLowerCase() === d.name.toLowerCase()));
    for (const d of missing) await addLevel(d);
    return missing.length;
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

/** Tournois où ces joueurs se sont affrontés ou ont joué ensemble (fusion impossible). */
export async function sharedTournaments(playerIds: string[]): Promise<string[]> {
  const ts = await db.tournaments.toArray();
  return ts.filter((t) => ((t.data as { entrants?: { id: string }[] }).entrants ?? []).filter((e) => playerIds.includes(e.id)).length > 1).map((t) => t.name);
}

/**
 * Fusionne des joueurs en double : `keepId` récupère les groupes, la licence et tout l'historique
 * (tournois, résultats, points) des autres, qui sont ensuite supprimés.
 * Refusé si deux d'entre eux ont participé au même tournoi.
 */
export async function mergePlayers(keepId: string, otherIds: string[]): Promise<void> {
  const others = otherIds.filter((id) => id !== keepId);
  if (others.length === 0) return;
  const shared = await sharedTournaments([keepId, ...others]);
  if (shared.length) throw new Error(`Fusion impossible : ces joueurs ont participé ensemble à ${shared.map((n) => `« ${n} »`).join(', ')}. Donnez-leur plutôt des noms différents.`);
  await db.transaction('rw', db.players, db.tournaments, async () => {
    const keep = await db.players.get(keepId);
    if (!keep) throw new Error('Joueur introuvable');
    const merged = (await db.players.bulkGet(others)).filter((p): p is Player => !!p);
    const groupIds = [...new Set([...keep.groupIds, ...merged.flatMap((p) => p.groupIds)])];
    const licence = keep.licence ?? merged.find((p) => p.licence)?.licence;
    await db.players.update(keepId, { groupIds, licence, archived: false });
    const name = playerName(keep);
    for (const t of await db.tournaments.toArray()) {
      const json = JSON.stringify({ data: t.data, standings: t.standings });
      if (!others.some((id) => json.includes(id))) continue;
      // les identifiants sont des UUID : un remplacement textuel est sûr
      let next = json;
      for (const id of others) next = next.split(id).join(keepId);
      const { data, standings } = JSON.parse(next) as Pick<typeof t, 'data' | 'standings'>;
      const d = data as { entrants?: { id: string; name: string }[] };
      d.entrants = d.entrants?.map((e) => (e.id === keepId ? { ...e, name } : e));
      await db.tournaments.update(t.id, { data, standings });
    }
    await db.players.bulkDelete(others);
  });
}

/** Renomme plusieurs joueurs d'un coup (résolution d'un doublon). */
export async function renamePlayers(names: { id: string; firstName: string; lastName: string }[]): Promise<void> {
  await db.transaction('rw', db.players, db.tournaments, async () => {
    for (const n of names) await db.players.update(n.id, { firstName: n.firstName.trim(), lastName: n.lastName.trim() });
    // le nouveau nom apparaît aussi dans les tournois déjà joués
    const byId = new Map(names.map((n) => [n.id, playerName({ firstName: n.firstName.trim(), lastName: n.lastName.trim() })]));
    for (const t of await db.tournaments.toArray()) {
      const d = t.data as { entrants?: { id: string; name: string }[] };
      if (!d.entrants?.some((e) => byId.has(e.id))) continue;
      await db.tournaments.update(t.id, { data: { ...d, entrants: d.entrants.map((e) => (byId.has(e.id) ? { ...e, name: byId.get(e.id)! } : e)) } });
    }
  });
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
