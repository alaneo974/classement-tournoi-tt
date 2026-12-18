import { describe, expect, it } from 'vitest';
import { migrateLegacy } from './migration';
import type { TournamentRecord } from './tournament';
import { splitName, matchesPlayer } from './types';

let n = 0;
const id = () => `id${++n}`;
const t = (tid: string, groupId: string) => ({ id: tid, name: tid, date: '2026-01-01', seasonId: 's', groupId, status: 'finished', data: {}, createdAt: '2026-01-01' }) as unknown as TournamentRecord;

describe('migration groupes → niveaux', () => {
  it('réutilise un niveau de base identique et crée les barèmes différents', () => {
    const m = migrateLegacy(
      [
        { id: 'a', name: 'Adultes', levelName: 'Smash', order: 0, maxPoints: 2048, minPoints: 256, coefficient: 1, curve: 'wtt' },
        { id: 'b', name: 'Jeunes', levelName: 'Finals', order: 1, maxPoints: 300, minPoints: 30, coefficient: 2, curve: 'linear' },
      ],
      [t('t1', 'a'), t('t2', 'b')],
      id,
    );
    expect(m.groups).toEqual([
      { id: 'a', name: 'Adultes', order: 0 },
      { id: 'b', name: 'Jeunes', order: 1 },
    ]);
    expect(m.levels).toHaveLength(6);
    const [t1, t2] = m.tournaments;
    expect(m.levels.find((l) => l.id === t1.levelId)!.name).toBe('Smash');
    expect(t1).toMatchObject({ groupIds: ['a'], coefficient: 1 });
    expect(t1.groupId).toBeUndefined();
    expect(m.levels.find((l) => l.id === t2.levelId)).toMatchObject({ name: 'Finals', maxPoints: 300, minPoints: 30, curve: 'linear' });
    expect(t2.coefficient).toBe(2);
  });
});

describe('saisie des noms', () => {
  it('découpe « Prénom Nom »', () => {
    expect(splitName('  Jean  de la Fontaine ')).toEqual({ firstName: 'Jean', lastName: 'de la Fontaine' });
    expect(splitName('Dupont')).toEqual({ firstName: '', lastName: 'Dupont' });
  });
  it('recherche sans accents, dans les deux sens', () => {
    const p = { firstName: 'Léa', lastName: 'Pétit' };
    expect(matchesPlayer(p, 'lea pe')).toBe(true);
    expect(matchesPlayer(p, 'petit lea')).toBe(true);
    expect(matchesPlayer(p, 'paul')).toBe(false);
  });
});

describe('doublons de prénoms', () => {
  it('repère prénoms et joueurs en double parmi les actifs', async () => {
    const { findDuplicates, sameFirstName } = await import('./types');
    const ps = [
      { id: '1', firstName: 'Jean', lastName: 'Dupont' },
      { id: '2', firstName: 'jean ', lastName: 'Martin' },
      { id: '3', firstName: 'Léa', lastName: 'Petit' },
      { id: '4', firstName: 'Lea', lastName: 'petit' },
      { id: '5', firstName: 'Jean', lastName: 'Archivé', archived: true },
      { id: '6', firstName: 'Paul', lastName: 'Durand' },
    ];
    const d = findDuplicates(ps);
    expect(d.firstNames.map((g) => g.map((p) => p.id))).toEqual([['1', '2'], ['3', '4']]);
    expect(d.fullNames.map((g) => g.map((p) => p.id))).toEqual([['3', '4']]);
    expect(sameFirstName(ps, 'JEAN', '1').map((p) => p.id)).toEqual(['2']);
    expect(sameFirstName(ps, 'Paul', '6')).toEqual([]);
  });
});
