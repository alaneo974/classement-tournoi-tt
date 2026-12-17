import { useState } from 'react';
import { drawTie, hasAnyResult, isBarrageScheme, minPoolSizeFor, movePlayer, poolShapeWarnings, setTieOrder, swapPlayers, type PlayerId, type PoolTie, type PoolView } from '../../engine';
import { confirmDialog, toast } from '../../ui/dialogs';
import { Alert, Badge, Button, Card, Modal } from '../../ui/kit';
import { MatchLine, ROLE_LABEL, ROLE_TONE, useT } from './shared';

const diff = (x: number) => (x > 0 ? `+${x}` : String(x));

/** Le gérant choisit lui-même l'ordre des joueurs à égalité : il les touche du 1er au dernier. */
function TieOrderDialog({ tie, onClose }: { tie: PoolTie; onClose: () => void }) {
  const { name, data, update } = useT();
  const [order, setOrder] = useState<PlayerId[]>([]);
  const left = tie.players.filter((p) => !order.includes(p));
  const done = left.length === 0;
  return (
    <Modal
      open
      onClose={onClose}
      title="Choisir le classement"
      footer={
        <>
          <Button variant="secondary" onClick={() => setOrder([])} disabled={order.length === 0}>
            Recommencer
          </Button>
          <Button
            className="flex-1"
            disabled={!done}
            onClick={async () => {
              await update(setTieOrder(data, tie.key, order), `Égalité tranchée : ${order.map(name).join(' > ')}`);
              onClose();
            }}
          >
            Valider
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-500">Touchez les joueurs dans l’ordre du classement, du meilleur au moins bon.</p>
      {order.length > 0 && (
        <ol className="mb-3 space-y-1">
          {order.map((p, i) => (
            <li key={p} className="flex items-center gap-2 rounded-xl bg-emerald-100 px-3 py-2 font-semibold dark:bg-emerald-900/40">
              <span className="w-6 font-bold">{i + 1}</span>
              {name(p)}
            </li>
          ))}
        </ol>
      )}
      <div className="grid gap-2">
        {left.map((p) => (
          <Button key={p} variant="secondary" size="lg" onClick={() => setOrder([...order, p])}>
            {name(p)}
          </Button>
        ))}
      </div>
    </Modal>
  );
}

export function PoolCard({
  pool,
  swapFrom,
  onPick,
  onMoveHere,
  readOnly,
}: {
  pool: PoolView;
  swapFrom: string | null;
  onPick: (id: string) => void;
  /** déplacement du joueur sélectionné dans cette poule */
  onMoveHere?: () => void;
  /** poule inférieure : pas de modification du tirage */
  readOnly?: boolean;
}) {
  const { name, openScore, data, update, locked, view } = useT();
  const rr = pool.matches.filter((m) => m.phase === 'pool' || m.phase === 'lower_pool');
  // taille de la poule (joueurs connus ou non) d'après le nombre de rencontres n(n-1)/2
  const size = Math.round((1 + Math.sqrt(1 + 8 * rr.length)) / 2);
  const [showMatches, setShowMatches] = useState(pool.players.length > 0);
  const [choosing, setChoosing] = useState<PoolTie | null>(null);
  const hasPoints = pool.rows.some((r) => r.pointsFor + r.pointsAgainst > 0);
  const swapping = swapFrom !== null && !readOnly;
  const canPick = !readOnly && (swapping || (!locked && !hasAnyResult(data)));
  const role = (id: string) => (readOnly ? undefined : view.roles[id]);
  return (
    <Card
      title={`Poule ${pool.name} (${pool.players.length < size ? `${pool.players.length}/${size} joueurs` : size})`}
      actions={
        <span className="flex items-center gap-2">
          {onMoveHere && (
            <Button size="sm" variant="secondary" onClick={onMoveHere}>
              Déplacer ici
            </Button>
          )}
          {pool.resolved ? <Badge tone="green">Terminée</Badge> : pool.complete ? <Badge tone="red">Égalité</Badge> : <Badge>{rr.filter((m) => m.result).length}/{rr.length}</Badge>}
        </span>
      }
    >
      {pool.players.length === 0 && <p className="mb-2 text-sm text-slate-500">Les joueurs arrivent au fur et à mesure des matchs du tableau.</p>}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th className="w-8 py-1">#</th>
            <th>Joueur</th>
            <th className="w-8 text-center" title="Victoires">V</th>
            <th className="w-8 text-center" title="Défaites">D</th>
            <th className="w-12 text-center" title="Différence de manches">±M</th>
            {hasPoints && (
              <th className="w-12 text-center" title="Différence de points">
                ±Pts
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {pool.rows.map((r) => (
            <tr key={r.id} className={`border-t border-slate-200 dark:border-slate-800 ${swapFrom === r.id ? 'bg-brand-50 dark:bg-brand-700/30' : ''}`}>
              <td className="py-2 font-bold">{pool.complete ? r.rank : '–'}</td>
              <td className="py-1">
                {canPick ? (
                  <button type="button" className="min-h-10 w-full text-left font-semibold underline decoration-dotted underline-offset-4" onClick={() => onPick(r.id)}>
                    {name(r.id)}
                  </button>
                ) : (
                  <span className={`font-semibold ${r.withdrawn ? 'line-through opacity-60' : ''}`}>{name(r.id)}</span>
                )}
                {r.withdrawn && <span className="ml-1 text-xs text-red-500">forfait</span>}
                {pool.resolved && role(r.id) && (
                  <span className="ml-1">
                    <Badge tone={ROLE_TONE[role(r.id)!]}>{ROLE_LABEL[role(r.id)!]}</Badge>
                  </span>
                )}
              </td>
              <td className="text-center tabular-nums">{r.wins}</td>
              <td className="text-center tabular-nums">{r.losses}</td>
              <td className="text-center tabular-nums">{diff(r.setsFor - r.setsAgainst)}</td>
              {hasPoints && <td className="text-center tabular-nums">{diff(r.pointsFor - r.pointsAgainst)}</td>}
            </tr>
          ))}
        </tbody>
      </table>

      {pool.ties.map((t) => (
        <div key={t.key} className="mt-3">
          <Alert tone="red">
            <p>
              Égalité parfaite entre {t.players.map(name).join(', ')} (victoires, manches{hasPoints ? ', points' : ''} et confrontations identiques).
            </p>
            <p className="mt-1">
              {t.remedy === 'barrage' ? 'Un match de départage est ajouté ci-dessous, ou choisissez directement le classement.' : 'Choisissez le classement, saisissez le détail des points des manches, ou faites un tirage au sort.'}
            </p>
            {!locked && (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setChoosing(t)}>
                  Choisir le classement
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    if (await confirmDialog({ title: 'Tirage au sort', message: `Départager ${t.players.map(name).join(', ')} par tirage au sort ?` })) {
                      await update(drawTie(data, t.key, t.players), 'Égalité tranchée par tirage au sort');
                    }
                  }}
                >
                  Tirage au sort
                </Button>
              </div>
            )}
          </Alert>
        </div>
      ))}

      <button type="button" className="mt-3 text-sm font-semibold text-brand-600 dark:text-brand-400" onClick={() => setShowMatches(!showMatches)}>
        {showMatches ? 'Masquer les matchs' : 'Afficher les matchs'}
      </button>
      {showMatches && (
        <ul className="mt-1 divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {pool.matches.map((m) => (
            <li key={m.id}>
              <MatchLine m={m} compact={m.phase === 'pool' || m.phase === 'lower_pool'} onClick={() => openScore(m)} />
            </li>
          ))}
        </ul>
      )}
      {choosing && <TieOrderDialog tie={choosing} onClose={() => setChoosing(null)} />}
    </Card>
  );
}

export function PoolsTab() {
  const { view, data, update, name, locked } = useT();
  const [swapFrom, setSwapFrom] = useState<string | null>(null);
  const canSwap = !locked;
  const scheme = isBarrageScheme(data.config);
  const warnings = scheme ? poolShapeWarnings(data.pools) : [];

  const confirmIfResults = async () =>
    !hasAnyResult(data) || (await confirmDialog({ title: 'Modifier les poules ?', message: 'Des scores ont déjà été saisis : ceux des matchs concernés seront ignorés.', danger: true }));

  const pick = async (id: string) => {
    if (!canSwap) return;
    if (!swapFrom) {
      setSwapFrom(id);
      toast(`Choisissez le joueur à échanger avec ${name(id)}, ou la poule où le déplacer`);
      return;
    }
    if (swapFrom === id) return setSwapFrom(null);
    const from = swapFrom;
    setSwapFrom(null);
    const sameP = view.pools.find((p) => p.players.includes(from))?.players.includes(id);
    if (sameP) return toast('Ces deux joueurs sont déjà dans la même poule', 'error');
    if (!(await confirmIfResults())) return;
    await update(swapPlayers(data, from, id), `${name(from)} ⇄ ${name(id)}`);
  };

  const moveTo = async (pool: number) => {
    if (!swapFrom) return;
    const who = swapFrom;
    setSwapFrom(null);
    const next = movePlayer(data, who, pool);
    if (!next) return toast(`Une poule doit garder au moins ${minPoolSizeFor(data.config)} joueurs`, 'error');
    if (!(await confirmIfResults())) return;
    const shape = scheme ? poolShapeWarnings(next.pools) : [];
    await update(next, `${name(who)} → poule ${view.pools[pool].name}`);
    if (shape.length) toast(`Composition acceptée hors règle : ${shape[0]}`, 'error');
  };

  const fromPool = swapFrom ? view.pools.findIndex((p) => p.players.includes(swapFrom)) : -1;

  return (
    <div className="space-y-4">
      {!hasAnyResult(data) && !locked && (
        <Alert tone="blue">Modification du tirage : touchez un joueur, puis un joueur d’une autre poule pour les échanger, ou « Déplacer ici » sur une autre poule.</Alert>
      )}
      {scheme && view.structure && view.pools.length > 1 && (
        <p className="text-sm text-slate-500">
          À la fin de chaque poule : <Badge tone="green">{ROLE_LABEL.direct}</Badge> tableau supérieur sans barrage · <Badge tone="amber">{ROLE_LABEL.barrage}</Badge> barrage
          croisé · <Badge>{ROLE_LABEL.relegated}</Badge> partie basse sans barrage. Sans barrage, on joue un match de moins.
        </p>
      )}
      {warnings.map((w) => (
        <Alert key={w} tone="amber">
          {w} La composition est acceptée.
        </Alert>
      ))}
      {swapFrom && (
        <Alert tone="amber">
          Joueur sélectionné : <strong>{name(swapFrom)}</strong>.{' '}
          <button type="button" className="font-bold underline" onClick={() => setSwapFrom(null)}>
            Annuler
          </button>
        </Alert>
      )}
      {view.pools.map((p) => (
        <PoolCard key={p.index} pool={p} swapFrom={swapFrom} onPick={pick} onMoveHere={swapFrom && fromPool !== p.index ? () => moveTo(p.index) : undefined} />
      ))}
    </div>
  );
}
