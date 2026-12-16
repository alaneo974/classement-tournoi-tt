import type { Group } from './types';

export interface CsvPlayerRow {
  line: number;
  firstName: string;
  lastName: string;
  groupIds: string[];
  licence?: string;
}

export interface CsvResult {
  rows: CsvPlayerRow[];
  errors: string[];
}

function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      out.push(cur.trim());
      cur = '';
    } else cur += c;
  }
  out.push(cur.trim());
  return out;
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/**
 * Lit un CSV de joueurs. Colonnes reconnues (en-tête facultatif) : nom ; prénom ; groupe(s) ; licence.
 * Séparateur « ; » ou « , ». Plusieurs groupes séparés par « | » ou « + ».
 */
export function parsePlayersCsv(text: string, groups: Pick<Group, 'id' | 'name'>[]): CsvResult {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const firstNonEmpty = lines.find((l) => l.trim()) ?? '';
  const sep = (firstNonEmpty.match(/;/g)?.length ?? 0) >= (firstNonEmpty.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: CsvPlayerRow[] = [];
  const errors: string[] = [];
  let cols = { last: 0, first: 1, groups: 2, licence: 3 };
  let headerDone = false;
  lines.forEach((raw, idx) => {
    const lineNo = idx + 1;
    if (!raw.trim()) return;
    const cells = splitLine(raw, sep);
    if (!headerDone) {
      headerDone = true;
      const n = cells.map(norm);
      if (n.some((c) => c === 'nom' || c === 'prenom' || c.startsWith('groupe'))) {
        const find = (pred: (c: string) => boolean, fallback: number) => {
          const i = n.findIndex(pred);
          return i === -1 ? fallback : i;
        };
        cols = {
          last: find((c) => c === 'nom' || c === 'nom de famille', -1),
          first: find((c) => c === 'prenom', -1),
          groups: find((c) => c.startsWith('groupe'), -1),
          licence: find((c) => c.startsWith('licence'), -1),
        };
        return;
      }
    }
    const get = (i: number) => (i >= 0 ? (cells[i] ?? '').trim() : '');
    const lastName = get(cols.last);
    const firstName = get(cols.first);
    if (!lastName && !firstName) {
      errors.push(`Ligne ${lineNo} : nom et prénom manquants.`);
      return;
    }
    const groupIds: string[] = [];
    for (const gname of get(cols.groups).split(/[|+]/).map((s) => s.trim()).filter(Boolean)) {
      const g = groups.find((x) => norm(x.name) === norm(gname));
      if (g) {
        if (!groupIds.includes(g.id)) groupIds.push(g.id);
      } else errors.push(`Ligne ${lineNo} : groupe « ${gname} » inconnu (ignoré).`);
    }
    const licence = get(cols.licence) || undefined;
    rows.push({ line: lineNo, firstName, lastName, groupIds, licence });
  });
  return { rows, errors };
}
