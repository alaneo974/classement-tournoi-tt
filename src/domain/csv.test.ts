import { describe, expect, it } from 'vitest';
import { parsePlayersCsv } from './csv';

const groups = [
  { id: 'g1', name: 'Adultes compétiteurs' },
  { id: 'g2', name: 'Jeunes loisirs' },
];

describe('import CSV des joueurs', () => {
  it('lit un CSV avec en-tête et séparateur point-virgule', () => {
    const r = parsePlayersCsv('Nom;Prénom;Groupes;Licence\nDupont;Jean;Adultes compétiteurs;123\nMartin;Léa;jeunes loisirs|Adultes competiteurs;', groups);
    expect(r.errors).toEqual([]);
    expect(r.rows).toEqual([
      { line: 2, firstName: 'Jean', lastName: 'Dupont', groupIds: ['g1'], licence: '123' },
      { line: 3, firstName: 'Léa', lastName: 'Martin', groupIds: ['g2', 'g1'], licence: undefined },
    ]);
  });

  it('accepte l’ordre des colonnes de l’en-tête', () => {
    const r = parsePlayersCsv('prenom,nom\nAnna,Petit', groups);
    expect(r.rows[0]).toMatchObject({ firstName: 'Anna', lastName: 'Petit', groupIds: [] });
  });

  it('sans en-tête : nom ; prénom ; groupe', () => {
    const r = parsePlayersCsv('\uFEFFDurand;Paul;Jeunes loisirs\n\n', groups);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ lastName: 'Durand', firstName: 'Paul', groupIds: ['g2'] });
  });

  it('gère les guillemets et signale les erreurs', () => {
    const r = parsePlayersCsv('Nom;Prénom;Groupe\n"De la Tour; fils";Henri;Inconnu\n;;', groups);
    expect(r.rows[0].lastName).toBe('De la Tour; fils');
    expect(r.errors).toHaveLength(2);
  });
});
