import type { MatchView, PlayerId } from '../../engine';
import { Alert, Card } from '../../ui/kit';
import { PoolCard } from './PoolsTab';
import { MatchLine, useT } from './shared';

function TreeMatch({ m }: { m: MatchView }) {
  const { name, openScore } = useT();
  const row = (id: PlayerId | null | undefined, sets: number | undefined) => (
    <div className={`flex items-center justify-between gap-2 px-2 py-1.5 ${m.winner && m.winner === id ? 'font-bold' : 'text-slate-600 dark:text-slate-300'}`}>
      <span className={`truncate ${id === null ? 'italic text-slate-400' : ''}`}>{name(id)}</span>
      <span className="tabular-nums">{sets ?? ''}</span>
    </div>
  );
  const clickable = !!(m.a && m.b);
  return (
    <button
      type="button"
      disabled={!clickable}
      onClick={() => openScore(m)}
      className={`w-44 overflow-hidden rounded-xl border text-left text-sm ${
        m.status === 'live' ? 'border-amber-500' : m.status === 'ready' ? 'border-emerald-500' : 'border-slate-200 dark:border-slate-700'
      } bg-white dark:bg-slate-900`}
    >
      {m.status === 'live' && <div className="bg-amber-500 px-2 text-[11px] font-bold text-black">Table {m.live?.table}</div>}
      {row(m.a, m.result ? (m.result.walkover ? (m.winner === m.a ? 1 : 0) : m.result.setsA) : undefined)}
      <div className="border-t border-slate-200 dark:border-slate-700" />
      {row(m.b, m.result ? (m.result.walkover ? (m.winner === m.b ? 1 : 0) : m.result.setsB) : undefined)}
    </button>
  );
}

/** Un tableau : arbre principal puis matchs de classement regroupés par places. */
function BracketBlock({ matches, title, classifTitle }: { matches: MatchView[]; title: string; classifTitle: string }) {
  const { openScore } = useT();
  const visible = matches.filter((m) => m.status !== 'bye');
  const main = visible.filter((m) => m.main);
  const rounds = [...new Set(main.map((m) => m.order))].sort((a, b) => a - b);
  const classif = visible.filter((m) => !m.main);
  const groups = new Map<string, MatchView[]>();
  for (const m of classif) {
    if (!groups.has(m.label)) groups.set(m.label, []);
    groups.get(m.label)!.push(m);
  }
  const firstNum = (s: string) => Number(s.match(/\d+/)?.[0] ?? 0);
  const groupKeys = [...groups.keys()].sort((a, b) => firstNum(a) - firstNum(b) || a.localeCompare(b));
  return (
    <>
      <Card title={title}>
        <div className="-mx-4 overflow-x-auto px-4 pb-2">
          <div className="flex gap-4">
            {rounds.map((r) => {
              const ms = main.filter((m) => m.order === r);
              return (
                <div key={r} className="flex shrink-0 flex-col">
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{ms[0]?.label}</h3>
                  <div className="flex flex-1 flex-col justify-around gap-3">
                    {ms.map((m) => (
                      <TreeMatch key={m.id} m={m} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Card>
      {groupKeys.length > 0 && (
        <Card title={classifTitle}>
          <div className="space-y-3">
            {groupKeys.map((k) => (
              <div key={k}>
                <h3 className="text-sm font-bold text-slate-500">{k}</h3>
                <ul className="mt-1 divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {groups.get(k)!.map((m) => (
                    <li key={m.id}>
                      <MatchLine m={m} compact onClick={() => openScore(m)} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}

export function BracketTab() {
  const { view } = useT();
  const st = view.structure;
  const unknown = (ms: MatchView[]) => ms.every((m) => m.a === undefined || m.b === undefined || m.a === null || m.b === null);
  const poolsPending = view.pools.length > 0 && !view.pools.every((p) => p.resolved);

  if (!st) {
    return (
      <div className="space-y-4">
        {poolsPending && unknown(view.bracket) && (
          <Alert tone="blue">Le tableau se remplira automatiquement à la fin des poules (1ers de poule têtes de série, pas de revanche de poule au premier tour).</Alert>
        )}
        <BracketBlock matches={view.bracket} title="Tableau principal" classifTitle="Matchs de classement" />
      </div>
    );
  }

  const n = st.upper + st.lower;
  return (
    <div className="space-y-4">
      {(poolsPending || view.barrages.some((m) => !m.result)) && unknown(view.bracket) && (
        <Alert tone="blue">
          Les tableaux se remplissent à la fin des poules et des barrages : qualifiés d’office en tête (ils reçoivent les exemptions éventuelles), gagnants de barrage
          ensuite, en évitant les duels d’une même poule au premier tour.
        </Alert>
      )}
      <BracketBlock matches={view.bracket} title={`Tableau supérieur · places 1 à ${st.upper}`} classifTitle="Tableau supérieur · matchs de classement" />
      {view.lowerPool && <PoolCard pool={view.lowerPool} swapFrom={null} onPick={() => undefined} readOnly />}
      {view.lowerPool && <p className="text-sm text-slate-500">Poule inférieure : places {st.upper + 1} à {n}, dans l’ordre du classement de la poule.</p>}
      {view.lower.length > 0 && (
        <BracketBlock
          matches={view.lower}
          title={st.lowerMode === 'match' ? `Partie basse · places ${st.upper + 1}-${n}` : `Tableau inférieur · places ${st.upper + 1} à ${n}`}
          classifTitle="Tableau inférieur · matchs de classement"
        />
      )}
    </div>
  );
}
