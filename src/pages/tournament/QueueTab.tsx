import { useMemo, useState } from 'react';
import { buildQueue, endFriendly, formatLabel, startFriendly, startMatch, type Assignment, type Friendly, type MatchView, type PoolView, type TournamentData } from '../../engine';
import { Alert, Badge, Button, Card, Modal } from '../../ui/kit';
import { MatchLine, ROLE_LABEL, ROLE_TONE, useT } from './shared';

function Players({ m }: { m: MatchView }) {
  const { name } = useT();
  return (
    <span className="text-lg font-bold leading-tight">
      {name(m.a)} <span className="font-normal text-slate-500">vs</span> {name(m.b)}
    </span>
  );
}

/**
 * Fin d'un ou plusieurs matchs amicaux : vainqueur au score acquis (pour information), puis action suivante
 * (lancer le match officiel). Les amicaux ne comptent pour rien.
 */
function EndFriendlyDialog({ friendlies, onDone, onClose }: { friendlies: Friendly[]; onDone?: (d: TournamentData) => Promise<void>; onClose: () => void }) {
  const { name, data, update } = useT();
  const [i, setI] = useState(0);
  const [acc, setAcc] = useState<TournamentData>(data);
  const f = friendlies[i];
  const choose = async (winner: string | null) => {
    const next = endFriendly(acc, f.id, winner);
    if (i + 1 < friendlies.length) {
      setAcc(next);
      setI(i + 1);
      return;
    }
    if (onDone) await onDone(next);
    else await update(next, winner ? `Amical : victoire de ${name(winner)}` : 'Amical terminé');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={onDone ? 'Arrêter le match amical' : 'Terminer le match amical'}>
      <div className="space-y-3">
        <p className="text-sm text-slate-500">
          {name(f.a)} – {name(f.b)} (table {f.table}). Qui mène au score acquis ? Le résultat d’un amical ne compte pas.
        </p>
        <div className="grid grid-cols-2 gap-2">
          {[f.a, f.b].map((p) => (
            <Button key={p} size="lg" className="min-h-16 leading-tight" onClick={() => choose(p)}>
              {name(p)} gagne
            </Button>
          ))}
        </div>
        <Button variant="secondary" className="w-full" onClick={() => choose(null)}>
          Sans résultat
        </Button>
      </div>
    </Modal>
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
  const { data, view, update, openScore, finished, name } = useT();
  const queue = useMemo(
    () => buildQueue(view, data.config.tables, { players: data.entrants.map((e) => e.id), friendlies: data.friendlies, withdrawn: data.withdrawn }),
    [view, data.config.tables, data.entrants, data.friendlies, data.withdrawn],
  );
  const [showDone, setShowDone] = useState(false);
  const [ending, setEnding] = useState<{ friendlies: Friendly[]; then?: (d: TournamentData) => Promise<void> } | null>(null);
  const next = queue.toAnnounce[0];

  /** lance un match officiel, en arrêtant d'abord les amicaux qui le bloquent */
  const launch = (a: Assignment) => {
    if (!a.friendlies.length) return update(startMatch(data, a.match.id, a.table));
    setEnding({ friendlies: a.friendlies, then: (d) => update(startMatch(d, a.match.id, a.table)) });
  };
  const conflictText = (a: Assignment) =>
    a.friendlies
      .map((f) => {
        const ps = [a.match.a, a.match.b];
        const who = [f.a, f.b].filter((p) => ps.includes(p));
        return who.length ? `${who.map(name).join(' et ')} ${who.length > 1 ? 'sont' : 'est'} en match amical (table ${f.table})` : `La table ${f.table} est prise par un match amical`;
      })
      .join(' · ');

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
      {next && !finished && (
        <section aria-live="polite" className="rounded-2xl border-2 border-brand-600 bg-brand-50 p-4 dark:bg-brand-700/20">
          <p className="text-xs font-bold uppercase tracking-wide text-brand-700 dark:text-brand-400">Prochain match à annoncer</p>
          <p className="mt-1 text-2xl font-extrabold">Table {next.table}</p>
          <Players m={next.match} />
          <p className="text-sm text-slate-500">
            {next.match.label} · {formatLabel(next.match.bestOf)}
          </p>
          {next.friendlies.length > 0 && (
            <div className="mt-2">
              <Alert tone="amber">{conflictText(next)} : il faut arrêter ce match amical pour lancer le match officiel.</Alert>
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button size="lg" onClick={() => launch(next)}>
              {next.friendlies.length ? 'Arrêter l’amical et lancer' : 'Lancer'}
            </Button>
            <Button size="lg" variant="secondary" onClick={() => openScore(next.match)}>
              Score
            </Button>
          </div>
        </section>
      )}

      {poolsDone && <PoolRankings />}

      {queue.toAnnounce.length > 1 && !finished && (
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
                  <span className="block text-xs text-slate-500">
                    {a.match.label} · {formatLabel(a.match.bestOf)}
                  </span>
                  {a.friendlies.length > 0 && <span className="block text-xs font-semibold text-amber-600 dark:text-amber-400">{conflictText(a)}</span>}
                </span>
                <Button size="sm" onClick={() => launch(a)}>
                  {a.friendlies.length ? 'Arrêter l’amical' : 'Lancer'}
                </Button>
              </li>
            ))}
          </ul>
          <Button
            variant="secondary"
            className="mt-3 w-full"
            onClick={() => {
              let d = data;
              for (const a of queue.toAnnounce) if (!a.friendlies.length) d = startMatch(d, a.match.id, a.table);
              update(d);
            }}
          >
            Tout lancer ({queue.toAnnounce.filter((a) => !a.friendlies.length).length} tables)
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

      {!finished && (queue.friendlies.length > 0 || queue.suggestions.length > 0) && (
        <Card title="Matchs amicaux">
          <p className="mb-2 text-sm text-slate-500">Pour les joueurs en attente : ils ne comptent pas et s’arrêtent dès qu’un match officiel les appelle.</p>
          <ul className="space-y-2">
            {queue.friendlies.map((f) => (
              <li key={f.id} className="flex items-center gap-3 rounded-xl bg-sky-100 p-3 dark:bg-sky-900/40">
                <span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-xl bg-sky-500 text-white">
                  <span className="text-[10px] font-semibold uppercase">Table</span>
                  <span className="text-lg font-extrabold leading-none">{f.table}</span>
                </span>
                <span className="min-w-0 flex-1 font-bold leading-tight">
                  {name(f.a)} <span className="font-normal text-slate-500">vs</span> {name(f.b)}
                  <span className="block text-xs font-normal text-slate-500">Amical en cours</span>
                </span>
                <Button size="sm" variant="secondary" onClick={() => setEnding({ friendlies: [f] })}>
                  Terminer
                </Button>
              </li>
            ))}
            {queue.suggestions.map((sug) => (
              <li key={`${sug.a}-${sug.b}`} className="flex items-center gap-3 rounded-xl border border-dashed border-sky-400 p-3">
                <span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-xl bg-slate-200 dark:bg-slate-800">
                  <span className="text-[10px] font-semibold uppercase">Table</span>
                  <span className="text-lg font-extrabold leading-none">{sug.table}</span>
                </span>
                <span className="min-w-0 flex-1 font-bold leading-tight">
                  {name(sug.a)} <span className="font-normal text-slate-500">vs</span> {name(sug.b)}
                  <span className="block text-xs font-normal text-slate-500">Amical proposé</span>
                </span>
                <Button size="sm" onClick={() => update(startFriendly(data, sug.a, sug.b, sug.table), `Amical lancé table ${sug.table}`)}>
                  Lancer
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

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
      {ending && <EndFriendlyDialog friendlies={ending.friendlies} onDone={ending.then} onClose={() => setEnding(null)} />}
    </div>
  );
}
