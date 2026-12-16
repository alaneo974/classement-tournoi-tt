import { useMemo, useState } from 'react';
import { buildQueue, startMatch, type MatchView, type PoolView } from '../../engine';
import { Alert, Badge, Button, Card } from '../../ui/kit';
import { MatchLine, ROLE_LABEL, ROLE_TONE, useT } from './shared';

function Players({ m }: { m: MatchView }) {
  const { name } = useT();
  return (
    <span className="text-lg font-bold leading-tight">
      {name(m.a)} <span className="font-normal text-slate-500">vs</span> {name(m.b)}
    </span>
  );
}

/** Classement final d'une poule terminée (affiché dès que tous ses résultats sont saisis). */
function PoolRanking({ pool }: { pool: PoolView }) {
  const { name, view } = useT();
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800">
      <p className="border-b border-slate-200 px-3 py-2 text-sm font-bold dark:border-slate-800">Poule {pool.name}</p>
      <ol>
        {pool.rows.map((r) => {
          const role = view.roles[r.id];
          return (
            <li key={r.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
              <span className="w-6 font-bold tabular-nums">{r.rank}</span>
              <span className={`min-w-0 flex-1 truncate font-semibold ${r.withdrawn ? 'line-through opacity-60' : ''}`}>{name(r.id)}</span>
              {role && <Badge tone={ROLE_TONE[role]}>{ROLE_LABEL[role]}</Badge>}
              <span className="w-12 text-right tabular-nums text-slate-500">
                {r.wins}V {r.losses}D
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Classements des poules terminées. */
function PoolRankings() {
  const { view } = useT();
  const done = view.pools.filter((p) => p.resolved);
  if (done.length === 0) return null;
  const all = done.length === view.pools.length;
  return (
    <Card title={all ? 'Classement des poules' : `Poules terminées (${done.length}/${view.pools.length})`}>
      <div className="grid gap-3 sm:grid-cols-2">
        {done.map((p) => (
          <PoolRanking key={p.index} pool={p} />
        ))}
      </div>
    </Card>
  );
}

export function QueueTab() {
  const { data, view, update, openScore, locked, name } = useT();
  const queue = useMemo(() => buildQueue(view, data.config.tables), [view, data.config.tables]);
  const [showDone, setShowDone] = useState(false);
  const next = queue.toAnnounce[0];

  if (view.complete) {
    return (
      <div className="space-y-4">
        <Alert tone="green">Tous les matchs sont joués. Rendez-vous dans l’onglet « Classement » pour clôturer le tournoi.</Alert>
        <PoolRankings />
      </div>
    );
  }

  const poolsDone = view.pools.length > 0 && view.pools.every((p) => p.resolved);

  return (
    <div className="space-y-4">
      {next && !locked && (
        <section aria-live="polite" className="rounded-2xl border-2 border-brand-600 bg-brand-50 p-4 dark:bg-brand-700/20">
          <p className="text-xs font-bold uppercase tracking-wide text-brand-700 dark:text-brand-400">Prochain match à annoncer</p>
          <p className="mt-1 text-2xl font-extrabold">Table {next.table}</p>
          <Players m={next.match} />
          <p className="text-sm text-slate-500">{next.match.label}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button size="lg" onClick={() => update(startMatch(data, next.match.id, next.table))}>
              Lancer
            </Button>
            <Button size="lg" variant="secondary" onClick={() => openScore(next.match)}>
              Score
            </Button>
          </div>
        </section>
      )}

      {poolsDone && <PoolRankings />}

      {queue.toAnnounce.length > 1 && !locked && (
        <Card title="Aussi à annoncer maintenant">
          <ul className="space-y-2">
            {queue.toAnnounce.slice(1).map((a) => (
              <li key={a.match.id} className="flex items-center gap-3 rounded-xl bg-slate-100 p-3 dark:bg-slate-800">
                <span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-600 text-white">
                  <span className="text-[10px] font-semibold uppercase">Table</span>
                  <span className="text-lg font-extrabold leading-none">{a.table}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <Players m={a.match} />
                  <span className="block text-xs text-slate-500">{a.match.label}</span>
                </span>
                <Button size="sm" onClick={() => update(startMatch(data, a.match.id, a.table))}>
                  Lancer
                </Button>
              </li>
            ))}
          </ul>
          <Button
            variant="secondary"
            className="mt-3 w-full"
            onClick={() => {
              let d = data;
              for (const a of queue.toAnnounce) d = startMatch(d, a.match.id, a.table);
              update(d);
            }}
          >
            Tout lancer ({queue.toAnnounce.length} tables)
          </Button>
        </Card>
      )}

      <Card title={`En cours (${queue.live.length}/${data.config.tables} tables)`}>
        {queue.live.length === 0 ? (
          <p className="text-sm text-slate-500">Aucun match en cours.</p>
        ) : (
          <ul className="space-y-2">
            {queue.live.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => openScore(m)} className="flex w-full items-center gap-3 rounded-xl bg-amber-100 p-3 text-left dark:bg-amber-900/40">
                  <span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-xl bg-amber-500 text-black">
                    <span className="text-[10px] font-semibold uppercase">Table</span>
                    <span className="text-lg font-extrabold leading-none">{m.live?.table}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <Players m={m} />
                    <span className="block text-xs text-slate-600 dark:text-slate-300">{m.label} · touchez pour saisir le score</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {queue.freeTables.length > 0 && queue.toAnnounce.length === 0 && queue.live.length > 0 && (
          <p className="mt-2 text-sm text-slate-500">Table(s) libre(s) : {queue.freeTables.join(', ')} — en attente de joueurs disponibles.</p>
        )}
      </Card>

      {queue.upcoming.length > 0 && (
        <Card title={`À venir (${queue.upcoming.length})`}>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {queue.upcoming.slice(0, 12).map(({ match, busy, resting }) => (
              <li key={match.id}>
                <MatchLine m={match} onClick={() => openScore(match)} />
                {(busy.length > 0 || resting.length > 0) && (
                  <p className="px-3 pb-2 text-xs text-amber-600 dark:text-amber-400">
                    {busy.length > 0 ? `En jeu : ${busy.map(name).join(', ')}` : `Vient de jouer : ${resting.map(name).join(', ')}`}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {queue.upcoming.length > 12 && <p className="mt-2 text-sm text-slate-500">… et {queue.upcoming.length - 12} autres</p>}
        </Card>
      )}

      {!poolsDone && <PoolRankings />}

      {queue.waiting.length > 0 && <p className="text-sm text-slate-500">{queue.waiting.length} match(s) en attente des résultats précédents.</p>}

      <Card
        title={`Terminés (${queue.done.length})`}
        actions={
          queue.done.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setShowDone(!showDone)}>
              {showDone ? 'Masquer' : 'Afficher'}
            </Button>
          )
        }
      >
        {showDone && (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {queue.done.map((m) => (
              <li key={m.id}>
                <MatchLine m={m} onClick={() => openScore(m)} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
