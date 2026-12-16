import { useState } from 'react';
import { drawTie, hasAnyResult, swapPlayers, type PoolView } from '../../engine';
import { confirmDialog, toast } from '../../ui/dialogs';
import { Alert, Badge, Button, Card } from '../../ui/kit';
import { MatchLine, useT } from './shared';

const diff = (x: number) => (x > 0 ? `+${x}` : String(x));

function PoolCard({ pool, swapFrom, onPick }: { pool: PoolView; swapFrom: string | null; onPick: (id: string) => void }) {
  const { name, openScore, data, update, locked } = useT();
  const [showMatches, setShowMatches] = useState(true);
  const hasPoints = pool.rows.some((r) => r.pointsFor + r.pointsAgainst > 0);
  const swapping = swapFrom !== null;
  return (
    <Card
      title={`Poule ${pool.name}`}
      actions={
        <span className="flex items-center gap-2">
          {pool.resolved ? <Badge tone="green">Terminée</Badge> : pool.complete ? <Badge tone="red">Égalité</Badge> : <Badge>{pool.matches.filter((m) => m.result).length}/{pool.matches.filter((m) => m.phase === 'pool').length}</Badge>}
        </span>
      }
    >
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
                {swapping || (!locked && !hasAnyResult(data)) ? (
                  <button type="button" className="min-h-10 w-full text-left font-semibold underline decoration-dotted underline-offset-4" onClick={() => onPick(r.id)}>
                    {name(r.id)}
                  </button>
                ) : (
                  <span className={`font-semibold ${r.withdrawn ? 'line-through opacity-60' : ''}`}>{name(r.id)}</span>
                )}
                {r.withdrawn && <span className="ml-1 text-xs text-red-500">forfait</span>}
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
            <p className="mt-1">{t.remedy === 'barrage' ? 'Un match de barrage est ajouté ci-dessous.' : 'Saisissez le détail des points des manches pour les départager, ou faites un tirage au sort.'}</p>
            {!locked && (
              <Button
                size="sm"
                variant="danger"
                className="mt-2"
                onClick={async () => {
                  if (await confirmDialog({ title: 'Tirage au sort', message: `Départager ${t.players.map(name).join(', ')} par tirage au sort ?` })) {
                    await update(drawTie(data, t.key, t.players), 'Égalité tranchée par tirage au sort');
                  }
                }}
              >
                Tirage au sort
              </Button>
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
              <MatchLine m={m} compact={m.phase === 'pool'} onClick={() => openScore(m)} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function PoolsTab() {
  const { view, data, update, name, locked } = useT();
  const [swapFrom, setSwapFrom] = useState<string | null>(null);
  const canSwap = !locked;

  const pick = async (id: string) => {
    if (!canSwap) return;
    if (!swapFrom) {
      setSwapFrom(id);
      toast(`Choisissez le joueur à échanger avec ${name(id)}`);
      return;
    }
    if (swapFrom === id) return setSwapFrom(null);
    const from = swapFrom;
    setSwapFrom(null);
    const sameP = view.pools.find((p) => p.players.includes(from))?.players.includes(id);
    if (sameP) return toast('Ces deux joueurs sont déjà dans la même poule', 'error');
    if (hasAnyResult(data)) {
      const ok = await confirmDialog({ title: 'Échanger des joueurs ?', message: 'Des scores ont déjà été saisis : ceux des matchs concernés seront ignorés.', danger: true });
      if (!ok) return;
    }
    await update(swapPlayers(data, from, id), `${name(from)} ⇄ ${name(id)}`);
  };

  return (
    <div className="space-y-4">
      {!hasAnyResult(data) && !locked && <Alert tone="blue">Modification du tirage : touchez un joueur puis un joueur d’une autre poule pour les échanger.</Alert>}
      {swapFrom && (
        <Alert tone="amber">
          Échange en cours avec <strong>{name(swapFrom)}</strong>.{' '}
          <button type="button" className="font-bold underline" onClick={() => setSwapFrom(null)}>
            Annuler
          </button>
        </Alert>
      )}
      {view.pools.map((p) => (
        <PoolCard key={p.index} pool={p} swapFrom={swapFrom} onPick={pick} />
      ))}
    </div>
  );
}
