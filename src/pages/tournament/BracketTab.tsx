import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { bracketSwapCandidates, sideText, swapBracketPlayers, type MatchView, type PlayerId, type PoolView } from '../../engine';
import { toast } from '../../ui/dialogs';
import { Alert, Button, Card } from '../../ui/kit';
import { PoolCard } from './PoolsTab';
import { useT } from './shared';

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

/** Matchs de classement (hors poules de classement) regroupés par places. */
function classifGroups(matches: MatchView[], pools: PoolView[]) {
  const inPool = new Set(pools.flatMap((p) => p.matches.map((m) => m.id)));
  const groups = new Map<string, MatchView[]>();
  for (const m of matches) {
    if (m.status === 'bye' || m.main || inPool.has(m.id)) continue;
    if (!groups.has(m.label)) groups.set(m.label, []);
    groups.get(m.label)!.push(m);
  }
  const firstNum = (s: string) => Number(s.match(/\d+/)?.[0] ?? 0);
  return [...groups.keys()].sort((a, b) => firstNum(a) - firstNum(b) || a.localeCompare(b)).map((k) => ({ label: k, ms: groups.get(k)! }));
}

/**
 * Une moitié de la vue globale : l'arbre principal puis, en branche à part, les matchs de placement.
 * `dir = 'right'` : du centre vers la droite (tableau supérieur) ; `'left'` : du centre vers la gauche.
 */
function BracketSide({ matches, pools, title, dir, swap }: { matches: MatchView[]; pools: PoolView[]; title: string; dir: 'left' | 'right'; swap: SwapMode | null }) {
  const main = matches.filter((m) => m.status !== 'bye' && m.main);
  const rounds = [...new Set(main.map((m) => m.order))].sort((a, b) => a - b);
  const groups = classifGroups(matches, pools);
  const row = dir === 'right' ? 'flex-row' : 'flex-row-reverse';
  const align = dir === 'right' ? 'text-left' : 'text-right';
  return (
    <div className={`flex flex-col gap-6 ${dir === 'right' ? 'items-start' : 'items-end'}`}>
      {rounds.length > 0 && (
        <section>
          <h2 className={`mb-3 text-sm font-extrabold uppercase tracking-wide text-brand-600 dark:text-brand-400 ${align}`}>{title}</h2>
          <div className={`flex ${row} gap-6`}>
            {rounds.map((r) => {
              const ms = main.filter((m) => m.order === r);
              return (
                <div key={r} className="flex shrink-0 flex-col">
                  <h3 className={`mb-2 text-xs font-bold uppercase tracking-wide text-slate-500 ${align}`}>{ms[0]?.label}</h3>
                  <div className="flex flex-1 flex-col justify-around gap-3">
                    {ms.map((m) => (
                      <TreeMatch key={m.id} m={m} swap={swap} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {groups.length > 0 && (
        <section className="rounded-2xl border border-dashed border-slate-300 p-3 dark:border-slate-700">
          <h2 className={`mb-3 text-sm font-extrabold uppercase tracking-wide text-slate-500 ${align}`}>{rounds.length ? 'Matchs de placement' : title}</h2>
          <div className={`flex ${row} gap-6`}>
            {groups.map((g) => (
              <div key={g.label} className="flex shrink-0 flex-col gap-3">
                <h3 className={`text-xs font-bold uppercase tracking-wide text-slate-500 ${align}`}>{g.label}</h3>
                {g.ms.map((m) => (
                  <TreeMatch key={m.id} m={m} swap={swap} />
                ))}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

const ZOOMS = [0.5, 0.65, 0.8, 1, 1.25];

/** Grand tableau navigable : glisser pour se déplacer, boutons pour zoomer. Centré au départ sur la jonction des deux moitiés. */
function BracketCanvas({ left, right, hasLeft }: { left: ReactNode; right: ReactNode; hasLeft: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const center = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; sl: number; st: number; moved: boolean } | null>(null);
  const [zoom, setZoom] = useState(3);

  const recenter = () => {
    const b = box.current;
    const c = center.current;
    if (!b) return;
    if (!c || !hasLeft) return void (b.scrollLeft = 0);
    b.scrollLeft = c.offsetLeft * ZOOMS[zoom] - b.clientWidth / 2;
  };
  useLayoutEffect(recenter, [hasLeft, zoom]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !box.current) return;
    drag.current = { x: e.clientX, y: e.clientY, sl: box.current.scrollLeft, st: box.current.scrollTop, moved: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !box.current) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    box.current.scrollLeft = d.sl - dx;
    box.current.scrollTop = d.st - dy;
  };
  const end = () => {
    // le clic qui suit un glissement ne doit pas ouvrir de match
    if (drag.current?.moved) setTimeout(() => (drag.current = null));
    else drag.current = null;
  };

  return (
    <Card
      title="Tableau"
      actions={
        <span className="flex items-center gap-1">
          <Button size="sm" variant="secondary" disabled={zoom === 0} onClick={() => setZoom(zoom - 1)} aria-label="Dézoomer">
            −
          </Button>
          <span className="w-12 text-center text-xs tabular-nums text-slate-500">{Math.round(ZOOMS[zoom] * 100)} %</span>
          <Button size="sm" variant="secondary" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom(zoom + 1)} aria-label="Zoomer">
            +
          </Button>
          <Button size="sm" variant="secondary" onClick={recenter}>
            Centrer
          </Button>
        </span>
      }
    >
      <div
        ref={box}
        className="-mx-4 max-h-[75vh] cursor-grab overflow-auto px-4 pb-2 select-none active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={end}
        onPointerLeave={end}
        onClickCapture={(e) => {
          if (drag.current?.moved) {
            e.stopPropagation();
            e.preventDefault();
          }
        }}
      >
        <div className="flex w-max items-start gap-8 p-2" style={{ zoom: ZOOMS[zoom] }}>
          {hasLeft && left}
          {hasLeft && <div ref={center} className="w-px self-stretch bg-slate-300 dark:bg-slate-700" />}
          {right}
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {hasLeft ? 'Tableau supérieur du centre vers la droite, tableau inférieur du centre vers la gauche. ' : ''}Faites glisser pour vous déplacer dans le tableau.
      </p>
    </Card>
  );
}

function ClassPools({ pools }: { pools: PoolView[] }) {
  return (
    <>
      {[...pools]
        .sort((a, b) => (a.places?.lo ?? 0) - (b.places?.lo ?? 0))
        .map((p) => (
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
        <BracketCanvas hasLeft={false} left={null} right={<BracketSide matches={view.bracket} pools={tierPools('upper')} title="Tableau principal" dir="right" swap={swapFor('upper')} />} />
        <ClassPools pools={tierPools('upper')} />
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
      <BracketCanvas
        hasLeft={view.lower.length > 0}
        right={<BracketSide matches={view.bracket} pools={tierPools('upper')} title={`Tableau principal · places 1 à ${st.upper}`} dir="right" swap={swapFor('upper')} />}
        left={
          <BracketSide
            matches={view.lower}
            pools={tierPools('lower')}
            title={st.lowerMode === 'match' ? `Partie basse · places ${st.upper + 1}-${n}` : `Tableau inférieur · places ${st.upper + 1} à ${n}`}
            dir="left"
            swap={swapFor('lower')}
          />
        }
      />
      {view.lowerPool && <PoolCard pool={view.lowerPool} swapFrom={null} onPick={() => undefined} readOnly />}
      {view.lowerPool && <p className="text-sm text-slate-500">Poule inférieure : places {st.upper + 1} à {n}, dans l’ordre du classement de la poule.</p>}
      <ClassPools pools={[...tierPools('upper'), ...tierPools('lower')]} />
    </div>
  );
}
