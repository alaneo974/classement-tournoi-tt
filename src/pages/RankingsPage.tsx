import { useMemo, useState } from 'react';
import { RankingTable } from '../components/RankingTable';
import { useClub, useGroups, usePlayers, useSeasons, useTournaments } from '../data/hooks';
import { computeRanking } from '../domain/rankings';
import { playerName } from '../domain/types';
import { href } from '../lib/router';
import { rankingImage, shareOrDownload } from '../lib/shareImage';
import { toast } from '../ui/dialogs';
import { Button, Card, PageHeader, Select } from '../ui/kit';

export function RankingsPage() {
  const club = useClub();
  const groups = useGroups();
  const players = usePlayers();
  const seasons = useSeasons();
  const tournaments = useTournaments();
  const [seasonId, setSeasonId] = useState<string>('');
  const [scope, setScope] = useState<string>('general');

  const sid = seasonId || club?.currentSeasonId || '';
  const rows = useMemo(() => {
    if (!tournaments || !seasons || !sid) return [];
    const members = (players ?? []).filter((p) => p.groupIds.includes(scope)).map((p) => p.id);
    return computeRanking(tournaments, seasons, sid, scope === 'general' ? {} : { groupId: scope, members });
  }, [tournaments, seasons, players, sid, scope]);

  if (!club || !groups || !players || !seasons) return null;
  const names = new Map(players.map((p) => [p.id, playerName(p)]));
  const season = seasons.find((s) => s.id === sid);

  return (
    <>
      <PageHeader
        title="Classements"
        actions={
          <>
            <Button
              size="sm"
              variant="secondary"
              disabled={rows.length === 0}
              onClick={async () => {
                const title = scope === 'general' ? 'Classement général' : (groups.find((g) => g.id === scope)?.name ?? '');
                const blob = await rankingImage({
                  title: `${club.name} – ${title}`,
                  subtitle: season?.name ?? '',
                  rows: rows.map((r) => ({ rank: `${r.rank}`, name: names.get(r.playerId) ?? '?', value: `${r.points.toLocaleString('fr-FR')} pts` })),
                });
                const how = await shareOrDownload(blob, 'classement.png', title);
                if (how === 'downloaded') toast('Image téléchargée');
              }}
            >
              Image
            </Button>
            <a
              className="inline-flex min-h-9 items-center rounded-xl bg-slate-200 px-3 text-sm font-semibold dark:bg-slate-800"
              href={href(`/imprimer/classement?saison=${sid}${scope === 'general' ? '' : `&groupe=${scope}`}`)}
            >
              PDF
            </a>
          </>
        }
      />
      <div className="space-y-3">
        <Select value={sid} onChange={(e) => setSeasonId(e.target.value)} aria-label="Saison">
          {seasons.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.id === club.currentSeasonId ? ' (en cours)' : ' (archivée)'}
            </option>
          ))}
        </Select>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist">
          {[{ id: 'general', name: 'Général' }, ...groups].map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={scope === g.id}
              onClick={() => setScope(g.id)}
              className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${scope === g.id ? 'bg-brand-600 text-white' : 'bg-slate-200 dark:bg-slate-800'}`}
            >
              {g.name}
            </button>
          ))}
        </div>
        {season?.carryOverFromId && <p className="text-xs text-slate-500">Points de la saison précédente reportés.</p>}
        <Card title={scope === 'general' ? 'Classement général du club' : groups.find((g) => g.id === scope)?.name}>
          <RankingTable rows={rows} name={(id) => names.get(id) ?? 'Joueur supprimé'} link={(id) => href(`/joueurs/${id}`)} />
        </Card>
      </div>
    </>
  );
}
