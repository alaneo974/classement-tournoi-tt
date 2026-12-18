import { useState } from 'react';
import { PlayerPicker } from '../components/PlayerPicker';
import { useGroups, usePlayers } from '../data/hooks';
import { addGroup, deleteGroup, moveGroup, setGroupMembers, updateGroup, type NewPlayerName } from '../data/repo';
import type { Group, Player } from '../domain/types';
import { confirmDialog, toast } from '../ui/dialogs';
import { Badge, Button, Card, Empty, Fab, Field, Input, Modal, PageHeader } from '../ui/kit';

interface Draft {
  id?: string;
  name: string;
  memberIds: string[];
  newPlayers: NewPlayerName[];
}

const NONE: Player[] = [];
const byName = (a: Player, b: Player) => a.lastName.localeCompare(b.lastName, 'fr') || a.firstName.localeCompare(b.firstName, 'fr');

function GroupEditor({ draft, onChange, players, groups }: { draft: Draft; onChange: (d: Draft) => void; players: Player[]; groups: Group[] }) {
  const members = players.filter((p) => draft.memberIds.includes(p.id)).sort(byName);
  const count = members.length + draft.newPlayers.length;
  const gnames = (p: Player) =>
    groups
      .filter((g) => g.id !== draft.id && p.groupIds.includes(g.id))
      .map((g) => g.name)
      .join(', ');
  return (
    <div className="space-y-4">
      <Field label="Nom du groupe">
        <Input value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} placeholder="ex. Adultes compétiteurs" autoFocus={!draft.id} />
      </Field>
      <Field label={`Joueurs du groupe (${count})`}>
        <div className="space-y-2">
          <PlayerPicker
            players={players}
            exclude={new Set(draft.memberIds)}
            pending={draft.newPlayers}
            hint={gnames}
            onPick={(id) => onChange({ ...draft, memberIds: [...draft.memberIds, id] })}
            onCreate={(n) => onChange({ ...draft, newPlayers: [...draft.newPlayers, n] })}
          />
          {count === 0 ? (
            <p className="text-sm text-slate-500">Aucun joueur. Recherchez un joueur du club ou tapez le nom d’un nouveau joueur.</p>
          ) : (
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
              {draft.newPlayers.map((n, i) => (
                <li key={`new-${i}`} className="flex min-h-12 items-center gap-2 px-3">
                  <span className="min-w-0 flex-1 truncate">
                    {n.lastName.toUpperCase()} {n.firstName}
                  </span>
                  <Badge tone="green">nouveau</Badge>
                  <Button size="sm" variant="ghost" aria-label={`Retirer ${n.firstName} ${n.lastName}`} onClick={() => onChange({ ...draft, newPlayers: draft.newPlayers.filter((_, k) => k !== i) })}>
                    ✕
                  </Button>
                </li>
              ))}
              {members.map((p) => (
                <li key={p.id} className="flex min-h-12 items-center gap-2 px-3">
                  <span className="min-w-0 flex-1 truncate">
                    {p.lastName.toUpperCase()} {p.firstName}
                  </span>
                  <Button size="sm" variant="ghost" aria-label={`Retirer ${p.firstName} ${p.lastName}`} onClick={() => onChange({ ...draft, memberIds: draft.memberIds.filter((x) => x !== p.id) })}>
                    ✕
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Field>
    </div>
  );
}

export function GroupsPage() {
  const groups = useGroups();
  const players = usePlayers() ?? NONE;
  const [editing, setEditing] = useState<Draft | null>(null);

  if (!groups) return null;
  const active = players.filter((p) => !p.archived);
  const membersOf = (id: string) => active.filter((p) => p.groupIds.includes(id));

  const save = async () => {
    if (!editing) return;
    const name = editing.name.trim();
    if (!name) return toast('Le nom est obligatoire', 'error');
    let id = editing.id;
    if (id) await updateGroup(id, { name });
    else id = (await addGroup(name)).id;
    await setGroupMembers(id, editing.memberIds, editing.newPlayers);
    toast(editing.id ? 'Groupe modifié' : 'Groupe créé');
    setEditing(null);
  };

  const open = (g?: Group) => setEditing(g ? { id: g.id, name: g.name, memberIds: membersOf(g.id).map((p) => p.id), newPlayers: [] } : { name: '', memberIds: [], newPlayers: [] });

  return (
    <>
      <PageHeader title="Groupes" />
      <div className="space-y-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Les groupes du club, du plus fort (en haut) au plus faible. Les points des tournois dépendent du niveau du tournoi (onglet Niveaux), pas du groupe.
        </p>

        {groups.length === 0 && <Empty action={<Button onClick={() => open()}>Créer un groupe</Button>}>Aucun groupe. Créez les groupes du club et ajoutez-y vos joueurs.</Empty>}

        {groups.map((g, i) => {
          const members = membersOf(g.id).sort(byName);
          return (
            <Card key={g.id}>
              <div className="flex items-start gap-3">
                <div className="flex flex-col gap-1">
                  <Button size="sm" variant="ghost" aria-label={`Monter ${g.name}`} disabled={i === 0} onClick={() => moveGroup(g.id, -1)}>
                    ▲
                  </Button>
                  <Button size="sm" variant="ghost" aria-label={`Descendre ${g.name}`} disabled={i === groups.length - 1} onClick={() => moveGroup(g.id, 1)}>
                    ▼
                  </Button>
                </div>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => open(g)}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-400">#{i + 1}</span>
                    <span className="text-lg font-bold">{g.name}</span>
                    <Badge tone="green">
                      {members.length} joueur{members.length > 1 ? 's' : ''}
                    </Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-500 dark:text-slate-400">
                    {members.length === 0 ? 'Aucun joueur' : members.map((p) => `${p.firstName} ${p.lastName}`.trim()).join(', ')}
                  </p>
                </button>
              </div>
            </Card>
          );
        })}
      </div>

      {groups.length > 0 && <Fab onClick={() => open()}>+ Groupe</Fab>}

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Modifier le groupe' : 'Nouveau groupe'}
        footer={
          <>
            {editing?.id && (
              <Button
                variant="danger"
                onClick={async () => {
                  const ok = await confirmDialog({ title: 'Supprimer ce groupe ?', message: 'Les joueurs seront retirés de ce groupe (ils ne sont pas supprimés).', danger: true, confirmLabel: 'Supprimer' });
                  if (!ok || !editing.id) return;
                  try {
                    await deleteGroup(editing.id);
                    setEditing(null);
                  } catch (e) {
                    toast((e as Error).message, 'error');
                  }
                }}
              >
                Supprimer
              </Button>
            )}
            <Button className="flex-1" onClick={save}>
              Enregistrer
            </Button>
          </>
        }
      >
        {editing && <GroupEditor draft={editing} onChange={setEditing} players={players} groups={groups} />}
      </Modal>
    </>
  );
}
