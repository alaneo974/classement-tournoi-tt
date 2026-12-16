import { useState } from 'react';
import { useGroups, usePlayers } from '../data/hooks';
import { playerName } from '../domain/types';
import { Badge, Button, Card, Empty, PageHeader } from '../ui/kit';
import { ChangeGroupDialog, PlayerEditor } from './PlayerDialogs';

export function PlayerPage({ id }: { id: string }) {
  const players = usePlayers();
  const groups = useGroups() ?? [];
  const [editing, setEditing] = useState(false);
  const [changing, setChanging] = useState(false);
  if (!players) return null;
  const p = players.find((x) => x.id === id);
  if (!p) return <Empty>Joueur introuvable.</Empty>;
  return (
    <>
      <PageHeader title={playerName(p)} back="/joueurs" actions={<Button size="sm" variant="secondary" onClick={() => setEditing(true)}>Modifier</Button>} />
      <div className="space-y-4">
        <Card title="Groupes" actions={<Button size="sm" onClick={() => setChanging(true)}>Changer de groupe</Button>}>
          <div className="flex flex-wrap gap-2">
            {p.groupIds.length === 0 && <span className="text-slate-500">Aucun groupe</span>}
            {groups
              .filter((g) => p.groupIds.includes(g.id))
              .map((g) => (
                <Badge key={g.id} tone="brand">
                  {g.name}
                </Badge>
              ))}
          </div>
          {p.archived && <p className="mt-2 text-sm text-amber-600">Joueur archivé</p>}
        </Card>
      </div>
      {editing && <PlayerEditor open player={p} onClose={() => setEditing(false)} />}
      {changing && <ChangeGroupDialog open player={p} onClose={() => setChanging(false)} />}
    </>
  );
}
