import { useMemo, useState } from 'react';
import { EvolutionChart } from '../components/EvolutionChart';
import { useClub, useGroups, useLevels, usePlayers, useSeasons, useTournaments } from '../data/hooks';
import { tournamentLabel } from '../domain/tournament';
import { computeRanking, playerHistory } from '../domain/rankings';
import { playerName } from '../domain/types';
import { href } from '../lib/router';
import { Badge, Button, Card, Empty, PageHeader } from '../ui/kit';
import { ChangeGroupDialog, PlayerEditor } from './PlayerDialogs';
import { placeLabel } from './tournament/StandingsTab';

export function PlayerPage({ id }: { id: string }) {
  const club = useClub();
  const players = usePlayers();
  const groups = useGroups();
  const levels = useLevels();
  const seasons = useSeasons();
  const tournaments = useTournaments();
  const [editing, setEditing] = useState(false);
  const [changing, setChanging] = useState(false);
  const sid = club?.currentSeasonId ?? '';

  const stats = useMemo(() => {
    if (!tournaments || !seasons || !groups || !sid) return null;
    const general = computeRanking(tournaments, seasons, sid).find((r) => r.playerId === id);
    const byGroup = groups
      .map((g) => ({ group: g, row: computeRanking(tournaments, seasons, sid, { groupId: g.id, members: (players ?? []).filter((p) => p.groupIds.includes(g.id)).map((p) => p.id) }).find((r) => r.playerId === id) }))
      .filter((x) => x.row);
    return { general, byGroup, history: playerHistory(tournaments, seasons, sid, id) };
  }, [tournaments, seasons, groups, players, sid, id]);

  if (!players || !groups) return null;
  const p = players.find((x) => x.id === id);
  if (!p) return <Empty>Joueur introuvable.</Empty>;

  return (
    <>
      <PageHeader
        title={playerName(p)}
        back="/joueurs"
        actions={
          <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
            Modifier
          </Button>
        }
      />
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-brand-600 p-4 text-white">
            <div className="text-xs font-semibold uppercase opacity-80">Points (saison)</div>
            <div className="text-3xl font-extrabold tabular-nums">{stats?.general?.points.toLocaleString('fr-FR') ?? 0}</div>
          </div>
          <div className="rounded-2xl bg-slate-800 p-4 text-white">
            <div className="text-xs font-semibold uppercase opacity-80">Rang général</div>
            <div className="text-3xl font-extrabold">
              {stats?.general ? `${stats.general.rank}${stats.general.rank === 1 ? 'er' : 'e'}` : '–'}
              {stats?.general?.tied && <span className="ml-1 text-sm font-semibold">ex æquo</span>}
            </div>
          </div>
        </div>

        <Card
          title="Groupes"
          actions={
            <Button size="sm" onClick={() => setChanging(true)}>
              Changer de groupe
            </Button>
          }
        >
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
          {stats && stats.byGroup.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {stats.byGroup.map(({ group, row }) => (
                <li key={group.id} className="flex justify-between">
                  <span>{group.name}</span>
                  <span className="font-semibold">
                    {row!.points} pts · {row!.rank}
                    {row!.rank === 1 ? 'er' : 'e'}
                    {row!.tied ? ' ex æquo' : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {p.archived && <p className="mt-2 text-sm text-amber-600">Joueur archivé</p>}
        </Card>

        <Card title="Évolution du classement">{stats && <EvolutionChart history={stats.history} />}</Card>

        <Card title="Historique des tournois">
          {!stats || stats.history.length === 0 ? (
            <p className="text-sm text-slate-500">Aucun tournoi clôturé cette saison.</p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {[...stats.history].reverse().map((h) => (
                <li key={h.tournamentId}>
                  <a href={href(`/tournois/${h.tournamentId}`)} className="flex min-h-14 items-center gap-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{h.name}</span>
                      <span className="block text-xs text-slate-500">
                        {new Date(`${h.date}T12:00:00`).toLocaleDateString('fr-FR')} · {tournamentLabel(h, groups, levels ?? [])}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-bold">{placeLabel(h.place, h.placeTo)}</span>
                      <span className="block text-xs text-slate-500">+{h.points} pts</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      {editing && <PlayerEditor open player={p} onClose={() => setEditing(false)} />}
      {changing && <ChangeGroupDialog open player={p} onClose={() => setChanging(false)} />}
    </>
  );
}
