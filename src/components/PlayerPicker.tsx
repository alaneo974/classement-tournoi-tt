import { useId, useState } from 'react';
import type { NewPlayerName } from '../data/repo';
import { matchesPlayer, sameFirstName, splitName, type Player } from '../domain/types';
import { Input } from '../ui/kit';

const label = (p: Pick<Player, 'firstName' | 'lastName'>) => `${p.lastName.toUpperCase()} ${p.firstName}`.trim();
const sameName = (a: NewPlayerName, b: NewPlayerName) => `${a.firstName}|${a.lastName}`.toLowerCase() === `${b.firstName}|${b.lastName}`.toLowerCase();

/**
 * Barre de recherche de joueurs : propose les joueurs existants qui correspondent
 * et, si le joueur n'existe pas, de le créer (« Prénom Nom »).
 */
export function PlayerPicker({
  players,
  exclude,
  pending = [],
  onPick,
  onCreate,
  hint,
  placeholder = 'Rechercher ou créer un joueur (Prénom Nom)',
}: {
  players: Player[];
  /** joueurs déjà choisis (non proposés) */
  exclude: ReadonlySet<string>;
  /** nouveaux joueurs déjà en attente de création */
  pending?: NewPlayerName[];
  onPick: (id: string) => void;
  onCreate: (name: NewPlayerName) => void;
  /** précision affichée sous un résultat (ex. ses groupes) */
  hint?: (p: Player) => string;
  placeholder?: string;
}) {
  const [query, setQuery] = useState('');
  const listId = useId();
  const q = query.trim();
  const results = q ? players.filter((p) => !exclude.has(p.id) && matchesPlayer(p, q)).sort((a, b) => label(a).localeCompare(label(b), 'fr')).slice(0, 8) : [];
  const typed = splitName(q);
  const exists = !!q && (players.some((p) => sameName(p, typed) || sameName(p, { firstName: typed.lastName, lastName: typed.firstName })) || pending.some((n) => sameName(n, typed)));
  const canCreate = !!q && !exists;
  const twins = canCreate ? [...sameFirstName(players, typed.firstName).map(label), ...pending.filter((n) => sameFirstName([n], typed.firstName).length).map(label)] : [];

  const pick = (id: string) => {
    onPick(id);
    setQuery('');
  };
  const create = () => {
    if (!canCreate) return;
    onCreate(typed);
    setQuery('');
  };

  return (
    <div className="space-y-2">
      <Input
        type="search"
        value={query}
        placeholder={placeholder}
        aria-label="Rechercher un joueur"
        aria-controls={listId}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          if (results.length === 1) pick(results[0].id);
          else if (results.length === 0) create();
        }}
      />
      {q && (
        <ul id={listId} className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
          {results.map((p) => (
            <li key={p.id}>
              <button type="button" className="flex min-h-12 w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800" onClick={() => pick(p.id)}>
                <span className="text-lg text-brand-600" aria-hidden>
                  +
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{label(p)}</span>
                  {(hint?.(p) || p.archived) && (
                    <span className="block truncate text-xs text-slate-500">
                      {p.archived ? 'archivé' : ''}
                      {p.archived && hint?.(p) ? ' · ' : ''}
                      {hint?.(p)}
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
          {canCreate && (
            <li>
              <button type="button" className="flex min-h-12 w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800" onClick={create}>
                <span className="text-lg text-emerald-600" aria-hidden>
                  ★
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">Créer « {label(typed)} »</span>
                  <span className="block text-xs text-slate-500">
                    Prénom : {typed.firstName || '–'} · Nom : {typed.lastName || '–'}
                  </span>
                  {twins.length > 0 && <span className="block text-xs font-semibold text-amber-700 dark:text-amber-400">⚠ Prénom en double, déjà porté par : {twins.join(', ')}</span>}
                </span>
              </button>
            </li>
          )}
          {!canCreate && results.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">Joueur déjà ajouté.</li>}
        </ul>
      )}
    </div>
  );
}
