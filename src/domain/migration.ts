import type { Curve } from '../engine/points';
import type { TournamentRecord } from './tournament';
import { DEFAULT_LEVELS, newId, type Group, type TournamentLevel } from './types';

/** Groupe de l'ancien format : il portait aussi le niveau et le barème. */
export interface LegacyGroup {
  id: string;
  name: string;
  order: number;
  levelName?: string;
  coefficient?: number;
  maxPoints?: number;
  minPoints?: number;
  curve?: Curve;
}

/** Les 5 niveaux de base, prêts à être enregistrés. */
export function defaultLevels(makeId: () => string = newId): TournamentLevel[] {
  return DEFAULT_LEVELS.map((l, order) => ({ ...l, id: makeId(), order }));
}

/**
 * Passage de l'ancien modèle (groupe = niveau + barème) au nouveau (groupes et niveaux séparés).
 * Chaque barème d'ancien groupe devient un niveau (un niveau de base s'il est identique),
 * chaque tournoi garde son groupe, prend ce niveau et le coefficient du groupe : les points ne changent pas.
 */
export function migrateLegacy(
  legacyGroups: LegacyGroup[],
  legacyTournaments: TournamentRecord[],
  makeId: () => string = newId,
): { groups: Group[]; levels: TournamentLevel[]; tournaments: TournamentRecord[] } {
  const levels = defaultLevels(makeId);
  const levelOf = new Map<string, { levelId: string; coefficient: number }>();
  const sorted = [...legacyGroups].sort((a, b) => a.order - b.order);
  for (const g of sorted) {
    if (g.maxPoints === undefined || g.minPoints === undefined) continue;
    const name = (g.levelName || g.name).trim() || g.name;
    const curve: Curve = g.curve ?? 'wtt';
    const same = (l: TournamentLevel) => l.maxPoints === g.maxPoints && l.minPoints === g.minPoints && l.curve === curve;
    let level = levels.find((l) => l.name.toLowerCase() === name.toLowerCase() && same(l));
    if (!level) {
      const taken = levels.some((l) => l.name.toLowerCase() === name.toLowerCase());
      level = { id: makeId(), name: taken ? `${name} (${g.name})` : name, order: levels.length, maxPoints: g.maxPoints, minPoints: g.minPoints, curve };
      levels.push(level);
    }
    levelOf.set(g.id, { levelId: level.id, coefficient: g.coefficient ?? 1 });
  }
  const groups: Group[] = sorted.map((g, order) => ({ id: g.id, name: g.name, order }));
  const tournaments = legacyTournaments.map((t) => {
    if (t.levelId && t.groupIds) return t;
    const gid = t.groupId ?? '';
    const lv = levelOf.get(gid);
    const { groupId: _old, ...rest } = t;
    void _old;
    return { ...rest, groupIds: gid ? [gid] : [], levelId: lv?.levelId ?? levels[0].id, coefficient: lv?.coefficient ?? 1 };
  });
  return { groups, levels, tournaments };
}
