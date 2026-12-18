import { useMemo, useState } from 'react';
import { useGroups, usePlayers } from '../data/hooks';
import { findDuplicatePlayers, playerName, type Player } from '../domain/types';
import { href } from '../lib/router';
import { Alert, Badge, Button, Empty, Fab, Input, PageHeader } from '../ui/kit';
import { DuplicateDialog, ImportCsvDialog, PlayerEditor } from './PlayerDialogs';

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function PlayersPage() {
  const players = usePlayers();
  const groups = useGroups() ?? [];
  const [q, setQ] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>('');
  const [editing, setEditing] = useState<{ player?: Player } | null>(null);
  const [importing, setImporting] = useState(false);
  const [resolving, setResolving] = useState<string[] | null>(null);

  const list = useMemo(() => {
    const nq = norm(q.trim());
    return (players ?? [])
      .filter((p) => !p.archived)
      .filter((p) => !groupFilter || (groupFilter === 'none' ? p.groupIds.length === 0 : p.groupIds.includes(groupFilter)))
      .filter((p) => !nq || norm(playerName(p)).includes(nq) || norm(`${p.lastName} ${p.firstName}`).includes(nq))
      .sort((a, b) => a.lastName.localeCompare(b.lastName, 'fr') || a.firstName.localeCompare(b.firstName, 'fr'));
  }, [players, q, groupFilter]);

  const dups = useMemo(() => findDuplicatePlayers(players ?? []), [players]);
  if (!players) return null;
  const dupIds = new Set(dups.flat().map((p) => p.id));
  const short = (p: Player) => `${p.lastName.toUpperCase()} ${p.firstName}`.trim();
  const resolveGroup = resolving ? (players ?? []).filter((p) => resolving.includes(p.id)) : [];
  const gname = (id: string) => groups.find((g) => g.id === id)?.name ?? '?';

  return (
    <>
      <PageHeader
        title="Joueurs"
        actions={
          <Button size="sm" variant="secondary" onClick={() => setImporting(true)}>
            Import CSV
          </Button>
        }
      />
      <div className="space-y-3">
        {dups.length > 0 && (
          <Alert tone="red">
            <strong>Joueurs en double</strong> (mêmes prénom et nom) : touchez un doublon pour le résoudre (fusionner les fiches ou donner des noms différents).
            <span className="mt-2 flex flex-wrap gap-2">
              {dups.map((g) => (
                <Button key={g[0].id} size="sm" variant="danger" onClick={() => setResolving(g.map((p) => p.id))}>
                  {short(g[0])} ×{g.length} · Résoudre
                </Button>
              ))}
            </span>
          </Alert>
        )}
        <Input type="search" placeholder="Rechercher un joueur…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher" />
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {[{ id: '', name: 'Tous' }, ...groups, { id: 'none', name: 'Sans groupe' }].map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setGroupFilter(g.id)}
              className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${groupFilter === g.id ? 'bg-brand-600 text-white' : 'bg-slate-200 dark:bg-slate-800'}`}
            >
              {g.name}
            </button>
          ))}
        </div>
        <p className="text-sm text-slate-500">{list.length} joueur(s)</p>
        {list.length === 0 ? (
          <Empty action={<Button onClick={() => setEditing({})}>Ajouter un joueur</Button>}>Aucun joueur.</Empty>
        ) : (
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {list.map((p) => (
              <li key={p.id}>
                <a href={href(`/joueurs/${p.id}`)} className="flex min-h-16 items-center gap-3 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-800">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-200 font-bold dark:bg-slate-700">
                    {(p.firstName[0] ?? '') + (p.lastName[0] ?? '')}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">
                      {p.lastName.toUpperCase()} {p.firstName}
                    </span>
                    <span className="mt-0.5 flex flex-wrap gap-1">
                      {dupIds.has(p.id) && <Badge tone="red">doublon</Badge>}
                      {p.groupIds.map((id) => (
                        <Badge key={id}>{gname(id)}</Badge>
                      ))}
                    </span>
                  </span>
                  <span aria-hidden className="text-slate-400">
                    ›
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Fab onClick={() => setEditing({})}>+ Joueur</Fab>
      {editing && <PlayerEditor open player={editing.player} defaultGroupId={groupFilter && groupFilter !== 'none' ? groupFilter : undefined} onClose={() => setEditing(null)} />}
      <ImportCsvDialog open={importing} onClose={() => setImporting(false)} />
      {resolveGroup.length > 1 && <DuplicateDialog key={resolving!.join()} players={resolveGroup} allPlayers={players} onClose={() => setResolving(null)} />}
    </>
  );
}
