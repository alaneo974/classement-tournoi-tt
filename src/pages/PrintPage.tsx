import { useLiveQuery } from 'dexie-react-hooks';
import type { ReactNode } from 'react';
import { db } from '../data/db';
import { useClub, useGroups, useLevels, usePlayers, useSeasons, useTournaments } from '../data/hooks';
import { tournamentLabel } from '../domain/tournament';
import { computeRanking } from '../domain/rankings';
import { playerName } from '../domain/types';
import { barrageRanks, computeView, directCount, formatLabel, layoutOf, poolNote, resultText, roundRobinPairs, sideText, type MatchView, type PoolView, type TournamentData, type TournamentView } from '../engine';
import { useRoute } from '../lib/router';
import { placeLabel } from './tournament/StandingsTab';

function Sheet({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-white p-4 text-black print:p-0">
      <div className="no-print mb-4 flex gap-2">
        <button type="button" onClick={() => history.back()} className="min-h-12 rounded-xl bg-slate-200 px-4 font-semibold">
          ‹ Retour
        </button>
        <button type="button" onClick={() => window.print()} className="min-h-12 flex-1 rounded-xl bg-rose-600 px-4 font-semibold text-white">
          Imprimer / Enregistrer en PDF
        </button>
      </div>
      <h1 className="text-2xl font-extrabold">{title}</h1>
      {subtitle && <p className="mb-4 text-sm text-slate-600">{subtitle}</p>}
      {children}
    </div>
  );
}

const cell = 'border border-black px-1.5 py-1 whitespace-nowrap';

/** Rappel de la qualification d'une poule (format avec barrages). */
function qualifNote(size: number, data?: TournamentData): string {
  const lay = data ? layoutOf(data) : null;
  if (lay) return poolNote(lay, size);
  const { h, l } = barrageRanks(size);
  const dc = directCount(size);
  const ord = (p: number) => (p === 1 ? '1er' : `${p}e`);
  const direct = dc === 1 ? '1er qualifié d’office' : '1er et 2e qualifiés d’office';
  const low = size > l ? ` · ${Array.from({ length: size - l }, (_, i) => ord(l + i + 1)).join(' et ')} en partie basse` : '';
  return `${direct} pour le tableau supérieur · ${ord(h)} et ${ord(l)} en barrage${low}`;
}

function PoolSheet({ pool, view, name, bestOf, title, data }: { pool: PoolView; view: TournamentView; name: (id: string) => string; bestOf: number; title?: string; data?: TournamentData }) {
  const players = pool.players;
  const phase = pool.matches[0]?.phase ?? 'pool';
  const res = (x: string, y: string) => {
    const m = view.matches.find((mm) => mm.phase === phase && ((mm.a === x && mm.b === y) || (mm.a === y && mm.b === x)));
    if (!m?.result) return '';
    if (m.result.walkover) return m.winner === x ? 'V wo' : 'F';
    const mine = m.a === x ? m.result.setsA : m.result.setsB;
    const theirs = m.a === x ? m.result.setsB : m.result.setsA;
    return `${mine}-${theirs}`;
  };
  const rank = new Map(pool.rows.map((r) => [r.id, r]));
  return (
    <section className="mb-8 break-inside-avoid">
      <h2 className="mb-2 text-xl font-bold">
        {title ?? `Poule ${pool.name}`} <span className="text-sm font-normal">({formatLabel(bestOf as 1 | 3 | 5 | 7)})</span>
      </h2>
      {view.structure && phase === 'pool' && view.pools.length > 1 && <p className="mb-2 text-xs">{qualifNote(players.length, data)}</p>}
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className={cell}>#</th>
            <th className={`${cell} text-left`}>Joueur</th>
            {players.map((_, i) => (
              <th key={i} className={`${cell} w-12`}>
                {i + 1}
              </th>
            ))}
            <th className={`${cell} w-10`}>V</th>
            <th className={`${cell} w-14`}>Manches</th>
            <th className={`${cell} w-12`}>Place</th>
          </tr>
        </thead>
        <tbody>
          {players.map((p, i) => {
            const r = rank.get(p);
            return (
              <tr key={p}>
                <td className={`${cell} text-center font-bold`}>{i + 1}</td>
                <td className={`${cell} whitespace-normal`}>{name(p)}</td>
                {players.map((q, j) => (
                  <td key={q} className={`${cell} h-9 text-center ${i === j ? 'bg-slate-400' : ''}`}>
                    {i === j ? '' : res(p, q)}
                  </td>
                ))}
                <td className={`${cell} text-center`}>{pool.complete ? r?.wins : ''}</td>
                <td className={`${cell} text-center`}>{pool.complete && r ? `${r.setsFor}-${r.setsAgainst}` : ''}</td>
                <td className={`${cell} text-center font-bold`}>{pool.resolved ? r?.rank : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <h3 className="mt-3 text-sm font-bold">Ordre des matchs</h3>
      <table className="mt-1 w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className={`${cell} w-8`}>N°</th>
            <th className={`${cell} text-left`}>Match</th>
            <th className={`${cell} w-14`}>Table</th>
            <th className={`${cell} w-48`}>Manches (points)</th>
            <th className={`${cell} w-16`}>Score</th>
          </tr>
        </thead>
        <tbody>
          {roundRobinPairs(players.length).map(([i, j], k) => (
            <tr key={k}>
              <td className={`${cell} text-center`}>{k + 1}</td>
              <td className={`${cell} whitespace-normal`}>
                {i + 1}. {name(players[i])} – {j + 1}. {name(players[j])}
              </td>
              <td className={cell} />
              <td className={cell} />
              <td className={`${cell} text-center font-bold`}>{res(players[i], players[j])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function MatchBox({ m, name }: { m: MatchView; name: (id: string | null | undefined) => string }) {
  return (
    <div className="mb-2 w-48 break-inside-avoid border border-black text-xs">
      <div className="flex justify-between border-b border-black px-1 py-1">
        <span className={m.winner && m.winner === m.a ? 'font-bold' : ''}>{name(m.a)}</span>
        <span>{sideText(m.result, 'a')}</span>
      </div>
      <div className="flex justify-between px-1 py-1">
        <span className={m.winner && m.winner === m.b ? 'font-bold' : ''}>{name(m.b)}</span>
        <span>{sideText(m.result, 'b')}</span>
      </div>
    </div>
  );
}

function BracketSheet({ matches, name }: { matches: MatchView[]; name: (id: string | null | undefined) => string }) {
  const visible = matches.filter((m) => m.status !== 'bye');
  const main = visible.filter((m) => m.main);
  const rounds = [...new Set(main.map((m) => m.order))].sort((a, b) => a - b);
  const others = visible.filter((m) => !m.main);
  const labels = [...new Set(others.map((m) => m.label))];
  return (
    <>
      <div className="flex gap-4 overflow-x-auto">
        {rounds.map((r) => (
          <div key={r} className="flex flex-col justify-around">
            <h3 className="mb-1 text-xs font-bold uppercase">{main.find((m) => m.order === r)?.label}</h3>
            {main
              .filter((m) => m.order === r)
              .map((m) => (
                <MatchBox key={m.id} m={m} name={name} />
              ))}
          </div>
        ))}
      </div>
      {labels.length > 0 && <h2 className="mb-2 mt-6 text-lg font-bold">Matchs de classement</h2>}
      <div className="columns-2 gap-4">
        {labels.map((l) => (
          <div key={l} className="mb-3 break-inside-avoid">
            <h3 className="text-xs font-bold">{l}</h3>
            {others
              .filter((m) => m.label === l)
              .map((m) => (
                <MatchBox key={m.id} m={m} name={name} />
              ))}
          </div>
        ))}
      </div>
    </>
  );
}

function TournamentPrint({ id, what }: { id: string; what: string }) {
  const rec = useLiveQuery(() => db.tournaments.get(id), [id]);
  const groups = useGroups() ?? [];
  const levels = useLevels() ?? [];
  if (!rec) return null;
  const data = rec.data as TournamentData;
  const view = computeView(data);
  const names = new Map(data.entrants.map((e) => [e.id, e.name]));
  const name = (pid: string | null | undefined) => (pid === null ? 'Exempt' : pid ? (names.get(pid) ?? '?') : '');
  const subtitle = `${new Date(`${rec.date}T12:00:00`).toLocaleDateString('fr-FR')} · ${tournamentLabel(rec, groups, levels)} · ${data.entrants.length} joueurs`;
  if (what === 'poules')
    return (
      <Sheet title={`${rec.name} – Feuilles de poules`} subtitle={subtitle}>
        {view.pools.map((p) => (
          <PoolSheet key={p.index} pool={p} view={view} name={name} bestOf={p.matches[0]?.bestOf ?? data.config.bestOfPools} data={data} />
        ))}
      </Sheet>
    );
  if (what === 'barrages' && view.structure)
    return (
      <Sheet title={`${rec.name} – Barrages`} subtitle={subtitle}>
        <p className="mb-3 text-sm">
          Gagnant : tableau supérieur (places 1 à {view.structure.upper}) · perdant : partie basse (places {view.structure.upper + 1} à {data.entrants.length}). Les
          qualifiés d’office et les relégués directs ne jouent pas de barrage (un match de moins).
        </p>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className={`${cell} text-left`}>Barrage</th>
              <th className={`${cell} text-left`}>Joueur</th>
              <th className={`${cell} text-left`}>Joueur</th>
              <th className={`${cell} w-14`}>Table</th>
              <th className={`${cell} w-48`}>Manches (points)</th>
              <th className={`${cell} w-16`}>Score</th>
            </tr>
          </thead>
          <tbody>
            {view.barrages.map((m) => (
              <tr key={m.id}>
                <td className={cell}>{m.label.replace('Barrage ', '')}</td>
                <td className={`${cell} whitespace-normal ${m.winner && m.winner === m.a ? 'font-bold' : ''}`}>{name(m.a)}</td>
                <td className={`${cell} whitespace-normal ${m.winner && m.winner === m.b ? 'font-bold' : ''}`}>{name(m.b)}</td>
                <td className={cell} />
                <td className={cell} />
                <td className={`${cell} text-center font-bold`}>{m.result ? (m.result.winnerOnly ? `V : ${name(m.winner)}` : resultText(m.result)) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Sheet>
    );
  if (what === 'tableau') {
    const st = view.structure;
    const n = data.entrants.length;
    return (
      <Sheet title={`${rec.name} – ${st ? 'Tableaux' : 'Tableau'}`} subtitle={subtitle}>
        {st && <h2 className="mb-2 text-xl font-bold">Tableau supérieur · places 1 à {st.upper}</h2>}
        <BracketSheet matches={view.bracket} name={name} />
        {st && view.lower.length > 0 && (
          <div className="mt-8 break-before-page">
            <h2 className="mb-2 text-xl font-bold">
              {st.lowerMode === 'match' ? 'Partie basse' : 'Tableau inférieur'} · places {st.upper + 1} à {n}
            </h2>
            <BracketSheet matches={view.lower} name={name} />
          </div>
        )}
        {st && view.lowerPool && (
          <div className="mt-8 break-before-page">
            <PoolSheet pool={view.lowerPool} view={view} name={name} bestOf={view.lowerPool.matches[0]?.bestOf ?? data.config.bestOfBracket} title={`Poule inférieure · places ${st.upper + 1} à ${n}`} />
          </div>
        )}
      </Sheet>
    );
  }
  const rows = rec.standings ?? view.standings?.map((s) => ({ ...s, points: undefined as number | undefined })) ?? [];
  return (
    <Sheet title={`${rec.name} – Classement`} subtitle={subtitle}>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className={`${cell} w-24`}>Place</th>
            <th className={`${cell} text-left`}>Joueur</th>
            <th className={`${cell} w-20`}>Points</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.playerId}>
              <td className={`${cell} text-center font-bold`}>{placeLabel(r.place, r.placeTo)}</td>
              <td className={cell}>{name(r.playerId)}</td>
              <td className={`${cell} text-center`}>{r.points ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Sheet>
  );
}

function RankingPrint({ seasonId, groupId }: { seasonId?: string; groupId?: string }) {
  const club = useClub();
  const tournaments = useTournaments();
  const seasons = useSeasons();
  const players = usePlayers();
  const groups = useGroups();
  if (!club || !tournaments || !seasons || !players || !groups) return null;
  const sid = seasonId || club.currentSeasonId!;
  const rows = computeRanking(tournaments, seasons, sid, groupId ? { groupId, members: players.filter((p) => p.groupIds.includes(groupId)).map((p) => p.id) } : {});
  const names = new Map(players.map((p) => [p.id, playerName(p)]));
  const season = seasons.find((s) => s.id === sid);
  return (
    <Sheet title={`${club.name} – ${groupId ? groups.find((g) => g.id === groupId)?.name : 'Classement général'}`} subtitle={`${season?.name ?? ''} · édité le ${new Date().toLocaleDateString('fr-FR')}`}>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className={`${cell} w-16`}>Rang</th>
            <th className={`${cell} text-left`}>Joueur</th>
            <th className={`${cell} w-20`}>Tournois</th>
            <th className={`${cell} w-24`}>Points</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.playerId}>
              <td className={`${cell} text-center font-bold`}>
                {r.rank}
                {r.tied ? ' =' : ''}
              </td>
              <td className={cell}>{names.get(r.playerId) ?? '?'}</td>
              <td className={`${cell} text-center`}>{r.tournaments}</td>
              <td className={`${cell} text-right font-bold`}>{r.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Sheet>
  );
}

export function PrintPage() {
  const { segments, query } = useRoute();
  if (segments[1] === 'tournoi' && segments[2]) return <TournamentPrint id={segments[2]} what={segments[3] ?? 'classement'} />;
  return <RankingPrint seasonId={query.get('saison') ?? undefined} groupId={query.get('groupe') ?? undefined} />;
}
