import { useState } from 'react';
import { bracketSwapCandidates, sideText, swapBracketPlayers, type MatchView, type PlayerId, type PoolView } from '../../engine';
import { toast } from '../../ui/dialogs';
import { Alert, Button, Card } from '../../ui/kit';
import { PoolCard } from './PoolsTab';
import { MatchLine, useT } from './shared';

/** Mode « déplacer des joueurs » : joueurs déplaçables et joueur sélectionné. */
interface SwapMode {
  from: PlayerId | null;
  candidates: Set<PlayerId>;
  onPick: (id: PlayerId) => void;
}

function TreeMatch({ m, swap }: { m: MatchView; swap: SwapMode | null }) {
  const { name, openScore } = useT();
  const row = (id: PlayerId | null | undefined, sets: string) => {
    const pickable = !!swap && !!id && swap.candidates.has(id);
    const selected = !!swap && !!id && swap.from === id;
    const cls = `flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left ${m.winner && m.winner === id ? 'font-bold' : 'text-slate-600 dark:text-slate-300'} ${
      selected ? 'bg-brand-100 dark:bg-brand-700/40' : ''
    }`;
    const content = (
      <>
        <span className={`truncate ${id === null ? 'italic text-slate-400' : ''} ${pickable ? 'underline decoration-dotted underline-offset-4' : ''}`}>{name(id)}</span>
        <span className="tabular-nums">{sets}</span>
      </>
    );
    return swap ? (
      <button type="button" disabled={!pickable} className={`${cls} disabled:opacity-50`} onClick={() => id && swap.onPick(id)}>
        {content}
      </button>
    ) : (
      <div className={cls}>{content}</div>
    );
  };
  const body = (
    <>
      {m.status === 'live' && <div className="bg-amber-500 px-2 text-[11px] font-bold text-black">Table {m.live?.table}</div>}
      {row(m.a, sideText(m.result, 'a'))}
      <div className="border-t border-slate-200 dark:border-slate-700" />
      {row(m.b, sideText(m.result, 'b'))}
    </>
  );
  const frame = `w-44 overflow-hidden rounded-xl border text-left text-sm ${
    m.status === 'live' ? 'border-amber-500' : m.status === 'ready' ? 'border-emerald-500' : 'border-slate-200 dark:border-slate-700'
  } bg-white dark:bg-slate-900`;
  if (swap) return <div className={frame}>{body}</div>;
  return (
    <button type="button" disabled={!(m.a && m.b)} onClick={() => openScore(m)} className={frame}>
      {body}
    </button>
  );
}

/** Un tableau : arbre principal, matchs de classement regroupés par places, poules de classement. */
function BracketBlock({ matches, pools, title, classifTitle, swap }: { matches: MatchView[]; pools: PoolView[]; title: string; classifTitle: string; swap: SwapMode | null }) {
  const { openScore } = useT();
  const visible = matches.filter((m) => m.status !== 'bye');
  const main = visible.filter((m) => m.main);
  const rounds = [...new Set(main.map((m) => m.order))].sort((a, b) => a - b);
  // les matchs des poules de classement sont affichés dans leur poule
  const inPool = new Set(pools.flatMap((p) => p.matches.map((m) => m.id)));
  const classif = visible.filter((m) => !m.main && !inPool.has(m.id));
  const groups = new Map<string, MatchView[]>();
  for (const m of classif) {
    if (!groups.has(m.label)) groups.set(m.label, []);
    groups.get(m.label)!.push(m);
  }
  const firstNum = (s: string) => Number(s.match(/\d+/)?.[0] ?? 0);
  const groupKeys = [...groups.keys()].sort((a, b) => firstNum(a) - firstNum(b) || a.localeCompare(b));
  const sortedPools = [...pools].sort((a, b) => (a.places?.lo ?? 0) - (b.places?.lo ?? 0));
  return (
    <>
      {rounds.length > 0 && (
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
                        <TreeMatch key={m.id} m={m} swap={swap} />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      )}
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
      {sortedPools.map((p) => (
        <PoolCard key={p.index} pool={p} swapFrom={null} onPick={() => undefined} readOnly />
      ))}
    </>
  );
}

export function BracketTab() {
  const { view, data, update, name, locked } = useT();
  const st = view.structure;
  const [moving, setMoving] = useState(false);
  const [from, setFrom] = useState<PlayerId | null>(null);
  const unknown = (ms: MatchView[]) => ms.every((m) => m.a === undefined || m.b === undefined || m.a === null || m.b === null);
  const poolsPending = view.pools.length > 0 && !view.pools.every((p) => p.resolved);
  const cands = bracketSwapCandidates(view);
  const canMove = !locked && cands.upper.length + cands.lower.length >= 2;
  const tierPools = (tier: 'upper' | 'lower') => view.classPools.filter((p) => (p.tier ?? 'upper') === tier);

  const swapFor = (tier: 'upper' | 'lower'): SwapMode | null =>
    moving
      ? {
          from,
          candidates: new Set(cands[tier]),
          onPick: async (id) => {
            if (!from) {
              setFrom(id);
              return;
            }
            if (from === id) return setFrom(null);
            if (!cands[tier].includes(from)) {
              setFrom(id);
              return toast('Échange possible seulement à l’intérieur d’un même tableau', 'error');
            }
            const x = from;
            setFrom(null);
            await update(swapBracketPlayers(data, x, id), `${name(x)} ⇄ ${name(id)}`);
          },
        }
      : null;

  const moveBar = canMove && (
    <div className="space-y-2">
      <Button
        variant={moving ? 'success' : 'secondary'}
        className="w-full"
        onClick={() => {
          setMoving(!moving);
          setFrom(null);
        }}
      >
        {moving ? 'Terminer les déplacements' : 'Déplacer des joueurs dans le tableau'}
      </Button>
      {moving && (
        <Alert tone="blue">
          {from ? (
            <>
              <strong>{name(from)}</strong> sélectionné : touchez le joueur avec qui l’échanger.
            </>
          ) : (
            'Touchez un joueur, puis un autre pour échanger leurs places (tour préliminaire, premier tour…). Possible tant que leur match de tableau n’a pas commencé.'
          )}
        </Alert>
      )}
    </div>
  );

  if (!st) {
    return (
      <div className="space-y-4">
        {poolsPending && unknown(view.bracket) && (
          <Alert tone="blue">Le tableau se remplira automatiquement à la fin des poules (1ers de poule têtes de série, pas de revanche de poule au premier tour).</Alert>
        )}
        {moveBar}
        <BracketBlock matches={view.bracket} pools={tierPools('upper')} title="Tableau principal" classifTitle="Matchs de classement" swap={swapFor('upper')} />
      </div>
    );
  }

  const n = st.upper + st.lower;
  return (
    <div className="space-y-4">
      {(poolsPending || view.barrages.some((m) => !m.result)) && unknown(view.bracket) && (
        <Alert tone="blue">
          Chaque place du tableau se remplit dès que sa poule (ou son barrage) est terminée : qualifiés d’office en tête, gagnants de barrage ensuite, en évitant les duels
          d’une même poule au premier tour. Un match démarre dès que ses deux joueurs sont connus.
        </Alert>
      )}
      {moveBar}
      <BracketBlock matches={view.bracket} pools={tierPools('upper')} title={`Tableau supérieur · places 1 à ${st.upper}`} classifTitle="Tableau supérieur · matchs de classement" swap={swapFor('upper')} />
      {view.lowerPool && <PoolCard pool={view.lowerPool} swapFrom={null} onPick={() => undefined} readOnly />}
      {view.lowerPool && <p className="text-sm text-slate-500">Poule inférieure : places {st.upper + 1} à {n}, dans l’ordre du classement de la poule.</p>}
      {view.lower.length > 0 && (
        <BracketBlock
          matches={view.lower}
          pools={tierPools('lower')}
          title={st.lowerMode === 'match' ? `Partie basse · places ${st.upper + 1}-${n}` : `Tableau inférieur · places ${st.upper + 1} à ${n}`}
          classifTitle="Tableau inférieur · matchs de classement"
          swap={swapFor('lower')}
        />
      )}
    </div>
  );
}
