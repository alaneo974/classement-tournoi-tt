import { useEffect, useMemo, useState } from 'react';
import { EvolutionChart } from '../components/EvolutionChart';
import { RankingTable } from '../components/RankingTable';
import { exportBackup } from '../data/backup';
import { computeRanking, playerHistory } from '../domain/rankings';
import { buildSnapshot, isSnapshot, type PublicSnapshot } from '../domain/snapshot';
import { tournamentLabel } from '../domain/tournament';
import { computeView, resultText, type MatchView, type TournamentData } from '../engine';
import { useRoute } from '../lib/router';
import { loadSnapshotFrom } from '../publish';
import { Alert, Badge, Card, Select } from '../ui/kit';
import { placeLabel } from './tournament/StandingsTab';

type Screen = { kind: 'ranking' } | { kind: 'tournaments' } | { kind: 'tournament'; id: string } | { kind: 'player'; id: string };

const CACHE = 'tt-public-cache:';

function useSnapshot(): { snap: PublicSnapshot | null; error: string | null; offline: boolean } {
  const { query } = useRoute();
  const key = query.toString();
  const [state, setState] = useState<{ snap: PublicSnapshot | null; error: string | null; offline: boolean }>({ snap: null, error: null, offline: false });
  useEffect(() => {
    let cancelled = false;
    const cached = localStorage.getItem(CACHE + key);
    const fromCache = () => {
      try {
        const c = cached ? JSON.parse(cached) : null;
        return isSnapshot(c) ? c : null;
      } catch {
        return null;
      }
    };
    const load = query.get('local') ? exportBackup().then(buildSnapshot) : loadSnapshotFrom(query);
    if (!load) {
      setState({ snap: null, error: 'Lien de consultation incomplet.', offline: false });
      return;
    }
    Promise.resolve(load)
      .then((data) => {
        if (cancelled) return;
        if (!isSnapshot(data)) throw new Error('Données de classement invalides.');
        if (!query.get('local')) localStorage.setItem(CACHE + key, JSON.stringify(data));
        setState({ snap: data, error: null, offline: false });
      })
      .catch((e: Error) => {
        if (cancelled) return;
        const c = fromCache();
        setState(c ? { snap: c, error: null, offline: true } : { snap: null, error: e.message, offline: false });
      });
    return () => {
      cancelled = true;
    };
  }, [key, query]);
  return state;
}

function ReadOnlyMatch({ m, name }: { m: MatchView; name: (id: string | null | undefined) => string }) {
  return (
    <li className="flex min-h-12 items-center gap-3 py-2">
      <span className="min-w-0 flex-1 text-sm">
        <span className={`block truncate ${m.winner === m.a ? 'font-bold' : ''}`}>{name(m.a)}</span>
        <span className={`block truncate ${m.winner === m.b ? 'font-bold' : ''}`}>{name(m.b)}</span>
      </span>
      <span className="shrink-0 font-bold tabular-nums">{m.result ? (m.result.winnerOnly ? '✓' : resultText(m.result)) : '–'}</span>
    </li>
  );
}

export function PublicPage() {
  const { snap, error, offline } = useSnapshot();
  const [screen, setScreen] = useState<Screen>({ kind: 'ranking' });
  const [scope, setScope] = useState('general');
  const [seasonId, setSeasonId] = useState('');
  const sid = seasonId || snap?.currentSeasonId || '';
  const names = useMemo(() => new Map(snap?.players.map((p) => [p.id, `${p.firstName} ${p.lastName}`]) ?? []), [snap]);
  const name = (id: string | null | undefined) => (id === null ? 'Exempt' : id ? (names.get(id) ?? '?') : 'À déterminer');

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  if (error) return <div className="mx-auto max-w-3xl p-4"><Alert tone="red">{error}</Alert></div>;
  if (!snap) return <p className="p-6 text-center text-slate-500">Chargement du classement…</p>;

  const rows = computeRanking(snap.tournaments, snap.seasons, sid, scope === 'general' ? {} : { groupId: scope, members: snap.players.filter((p) => p.groupIds.includes(scope)).map((p) => p.id) });
  const tours = snap.tournaments.filter((t) => t.seasonId === sid).sort((a, b) => b.date.localeCompare(a.date));
  const gname = (id: string) => snap.groups.find((g) => g.id === id)?.name ?? '';

  let body;
  if (screen.kind === 'tournament') {
    const t = snap.tournaments.find((x) => x.id === screen.id)!;
    const data = t.data as TournamentData;
    const tname = (id: string | null | undefined) => (id === null ? 'Exempt' : id ? (data.entrants.find((e) => e.id === id)?.name ?? name(id)) : 'À déterminer');
    const view = computeView(data);
    body = (
      <div className="space-y-4">
        <button type="button" className="min-h-11 font-semibold text-brand-400" onClick={() => setScreen({ kind: 'tournaments' })}>
          ‹ Tous les tournois
        </button>
        <h2 className="text-xl font-bold">{t.name}</h2>
        <p className="text-sm text-slate-400">
          {new Date(`${t.date}T12:00:00`).toLocaleDateString('fr-FR')} · {tournamentLabel(t, snap.groups, snap.levels)} · {t.status === 'finished' ? 'terminé' : `en cours (${view.played}/${view.total})`}
        </p>
        {t.standings && (
          <Card title="Classement final">
            <ol className="divide-y divide-slate-800">
              {t.standings.map((s) => (
                <li key={s.playerId} className="flex min-h-11 items-center gap-3 py-1">
                  <span className="w-20 font-bold">{placeLabel(s.place, s.placeTo)}</span>
                  <button type="button" className="min-w-0 flex-1 truncate text-left" onClick={() => setScreen({ kind: 'player', id: s.playerId })}>
                    {tname(s.playerId)}
                  </button>
                  <span className="font-bold">{s.points} pts</span>
                </li>
              ))}
            </ol>
          </Card>
        )}
        {view.pools.map((p) => (
          <Card key={p.index} title={`Poule ${p.name}`}>
            <ol className="mb-2 text-sm">
              {p.rows.map((r) => (
                <li key={r.id} className="flex justify-between py-0.5">
                  <span>
                    {p.complete ? `${r.rank}. ` : ''}
                    {tname(r.id)}
                  </span>
                  <span className="text-slate-400">
                    {r.wins} V · {r.setsFor}-{r.setsAgainst}
                  </span>
                </li>
              ))}
            </ol>
            <ul className="divide-y divide-slate-800 border-t border-slate-800">
              {p.matches.map((m) => (
                <ReadOnlyMatch key={m.id} m={m} name={tname} />
              ))}
            </ul>
          </Card>
        ))}
        {view.barrages.length > 0 && (
          <Card title="Barrages">
            <ul className="divide-y divide-slate-800">
              {view.barrages.map((m) => (
                <div key={m.id}>
                  <p className="pt-2 text-xs font-semibold text-slate-400">{m.label}</p>
                  <ReadOnlyMatch m={m} name={tname} />
                </div>
              ))}
            </ul>
          </Card>
        )}
        {[
          { title: view.structure ? 'Tableau supérieur' : 'Tableau', ms: view.bracket },
          { title: 'Tableau inférieur', ms: view.lower },
        ]
          .filter((b) => b.ms.some((m) => m.status !== 'bye'))
          .map((b) => (
            <Card key={b.title} title={b.title}>
              <ul className="divide-y divide-slate-800">
                {b.ms
                  .filter((m) => m.status !== 'bye')
                  .map((m) => (
                    <div key={m.id}>
                      <p className="pt-2 text-xs font-semibold text-slate-400">{m.label}</p>
                      <ReadOnlyMatch m={m} name={tname} />
                    </div>
                  ))}
              </ul>
            </Card>
          ))}
        {view.lowerPool && (
          <Card title="Poule inférieure">
            <ol className="mb-2 text-sm">
              {view.lowerPool.rows.map((r) => (
                <li key={r.id} className="flex justify-between py-0.5">
                  <span>
                    {view.lowerPool!.complete ? `${r.rank}. ` : ''}
                    {tname(r.id)}
                  </span>
                  <span className="text-slate-400">
                    {r.wins} V · {r.setsFor}-{r.setsAgainst}
                  </span>
                </li>
              ))}
            </ol>
            <ul className="divide-y divide-slate-800 border-t border-slate-800">
              {view.lowerPool.matches.map((m) => (
                <ReadOnlyMatch key={m.id} m={m} name={tname} />
              ))}
            </ul>
          </Card>
        )}
      </div>
    );
  } else if (screen.kind === 'player') {
    const p = snap.players.find((x) => x.id === screen.id);
    const history = playerHistory(snap.tournaments, snap.seasons, sid, screen.id);
    const general = computeRanking(snap.tournaments, snap.seasons, sid).find((r) => r.playerId === screen.id);
    body = (
      <div className="space-y-4">
        <button type="button" className="min-h-11 font-semibold text-brand-400" onClick={() => setScreen({ kind: 'ranking' })}>
          ‹ Classement
        </button>
        <h2 className="text-2xl font-bold">{p ? `${p.firstName} ${p.lastName}` : 'Joueur'}</h2>
        <div className="flex flex-wrap gap-2">
          {p?.groupIds.map((g) => (
            <Badge key={g} tone="brand">
              {gname(g)}
            </Badge>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-brand-600 p-4 text-white">
            <div className="text-xs font-semibold uppercase opacity-80">Points</div>
            <div className="text-3xl font-extrabold">{general?.points ?? 0}</div>
          </div>
          <div className="rounded-2xl bg-slate-800 p-4 text-white">
            <div className="text-xs font-semibold uppercase opacity-80">Rang</div>
            <div className="text-3xl font-extrabold">{general ? `${general.rank}${general.rank === 1 ? 'er' : 'e'}` : '–'}</div>
          </div>
        </div>
        <Card title="Évolution">
          <EvolutionChart history={history} />
        </Card>
        <Card title="Tournois">
          <ul className="divide-y divide-slate-800">
            {[...history].reverse().map((h) => (
              <li key={h.tournamentId}>
                <button type="button" className="flex min-h-12 w-full items-center gap-3 py-2 text-left" onClick={() => setScreen({ kind: 'tournament', id: h.tournamentId })}>
                  <span className="min-w-0 flex-1 truncate">{h.name}</span>
                  <span className="font-bold">{placeLabel(h.place, h.placeTo)}</span>
                  <span className="text-sm text-slate-400">+{h.points}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    );
  } else if (screen.kind === 'tournaments') {
    body = (
      <Card title="Tournois">
        {tours.length === 0 && <p className="text-slate-400">Aucun tournoi.</p>}
        <ul className="divide-y divide-slate-800">
          {tours.map((t) => (
            <li key={t.id}>
              <button type="button" className="flex min-h-14 w-full items-center gap-3 py-2 text-left" onClick={() => setScreen({ kind: 'tournament', id: t.id })}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{t.name}</span>
                  <span className="block text-xs text-slate-400">
                    {new Date(`${t.date}T12:00:00`).toLocaleDateString('fr-FR')} · {tournamentLabel(t, snap.groups, snap.levels)}
                  </span>
                </span>
                {t.status === 'finished' ? <Badge tone="green">Terminé</Badge> : <Badge tone="amber">En cours</Badge>}
              </button>
            </li>
          ))}
        </ul>
      </Card>
    );
  } else {
    body = (
      <div className="space-y-3">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {[{ id: 'general', name: 'Général' }, ...snap.groups].map((g) => (
            <button key={g.id} type="button" onClick={() => setScope(g.id)} className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${scope === g.id ? 'bg-brand-600 text-white' : 'bg-slate-800'}`}>
              {g.name}
            </button>
          ))}
        </div>
        <Card>
          <RankingTable rows={rows} name={(id) => name(id)} onSelect={(id) => setScreen({ kind: 'player', id })} />
        </Card>
        <p className="text-center text-xs text-slate-500">Touchez « Tournois » pour les résultats détaillés.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-dvh max-w-3xl px-4 pb-10">
      <header className="sticky top-0 z-10 -mx-4 border-b border-slate-800 bg-[#0b1220]/95 px-4 py-3 backdrop-blur">
        <h1 className="text-xl font-extrabold">{snap.clubName}</h1>
        <p className="text-xs text-slate-400">
          Mis à jour le {new Date(snap.publishedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
          {offline ? ' · hors ligne (dernière version consultée)' : ''}
        </p>
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={() => setScreen({ kind: 'ranking' })} className={`min-h-10 rounded-full px-4 text-sm font-bold ${screen.kind === 'ranking' || screen.kind === 'player' ? 'bg-white text-black' : 'bg-slate-800'}`}>
            Classements
          </button>
          <button type="button" onClick={() => setScreen({ kind: 'tournaments' })} className={`min-h-10 rounded-full px-4 text-sm font-bold ${screen.kind === 'tournaments' || screen.kind === 'tournament' ? 'bg-white text-black' : 'bg-slate-800'}`}>
            Tournois
          </button>
          {snap.seasons.length > 1 && (
            <Select value={sid} onChange={(e) => setSeasonId(e.target.value)} className="!min-h-10 flex-1 text-sm" aria-label="Saison">
              {snap.seasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </div>
      </header>
      <main className="pt-4">{body}</main>
    </div>
  );
}
