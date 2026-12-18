import { useMemo, useState } from 'react';
import { usePlayers } from '../../data/hooks';
import { addEntrant, hasAnyResult, redraw, reinstate, removeEntrant, swapPlayers, withdraw } from '../../engine';
import { tournamentGroupIds } from '../../domain/tournament';
import { playerName } from '../../domain/types';
import { confirmDialog, toast } from '../../ui/dialogs';
import { Alert, Badge, Button, Card, Select } from '../../ui/kit';
import { useT } from './shared';

export function PlayersTab() {
  const { data, update, name, locked, rec } = useT();
  const allPlayers = usePlayers();
  const started = hasAnyResult(data) || Object.keys(data.live).length > 0;
  const [adding, setAdding] = useState('');
  const [swapFrom, setSwapFrom] = useState<string | null>(null);
  const candidates = useMemo(() => {
    const gids = tournamentGroupIds(rec);
    return (allPlayers ?? []).filter((p) => !p.archived && p.groupIds.some((g) => gids.includes(g)) && !data.entrants.some((e) => e.id === p.id));
  }, [allPlayers, rec, data.entrants]);
  const bracketOnly = data.config.format === 'bracket';
  const order = bracketOnly ? data.bracketOrder : data.entrants.map((e) => e.id);

  return (
    <div className="space-y-4">
      {!started && !locked && (
        <Alert tone="blue">
          Avant le premier match, un joueur absent peut être retiré : le tirage est refait automatiquement.
          {bracketOnly && ' Touchez deux joueurs pour échanger leurs places dans le tableau.'}
        </Alert>
      )}
      <Card title={`${data.entrants.length} participants`}>
        <ol className="divide-y divide-slate-200 dark:divide-slate-800">
          {order.map((id, i) => {
            const withdrawn = id in data.withdrawn;
            return (
              <li key={id} className={`flex min-h-14 items-center gap-2 py-2 ${swapFrom === id ? 'bg-brand-50 dark:bg-brand-700/30' : ''}`}>
                <span className="w-8 shrink-0 text-center text-sm font-bold text-slate-400">{i + 1}</span>
                <button
                  type="button"
                  disabled={!bracketOnly || started || locked}
                  className="min-w-0 flex-1 truncate text-left font-semibold disabled:cursor-default"
                  onClick={async () => {
                    if (!swapFrom) return setSwapFrom(id);
                    if (swapFrom !== id) await update(swapPlayers(data, swapFrom, id), 'Places échangées');
                    setSwapFrom(null);
                  }}
                >
                  <span className={withdrawn ? 'line-through opacity-60' : ''}>{name(id)}</span>
                  {withdrawn && (
                    <span className="ml-2">
                      <Badge tone="red">forfait</Badge>
                    </span>
                  )}
                </button>
                {!locked &&
                  (!started ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-red-600 dark:text-red-400"
                      onClick={async () => {
                        if (data.entrants.length <= 2) return toast('Il faut au moins 2 joueurs', 'error');
                        const ok = await confirmDialog({ title: `Retirer ${name(id)} ?`, message: 'Joueur absent : il est retiré et le tirage est refait (les modifications manuelles du tirage sont perdues).', danger: true, confirmLabel: 'Retirer' });
                        if (ok) await update(removeEntrant(data, id), `${name(id)} retiré`);
                      }}
                    >
                      Absent
                    </Button>
                  ) : withdrawn ? (
                    <Button size="sm" variant="ghost" onClick={() => update(reinstate(data, id), `${name(id)} réintégré`)}>
                      Réintégrer
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-red-600 dark:text-red-400"
                      onClick={async () => {
                        const ok = await confirmDialog({ title: `Forfait / abandon de ${name(id)} ?`, message: 'Ses matchs restants seront perdus par forfait (score standard). Les matchs déjà joués sont conservés.', danger: true, confirmLabel: 'Déclarer forfait' });
                        if (ok) await update(withdraw(data, id), `${name(id)} déclaré forfait`);
                      }}
                    >
                      Forfait
                    </Button>
                  ))}
              </li>
            );
          })}
        </ol>
      </Card>
      {!started && !locked && (
        <Card title="Tirage">
          <div className="space-y-3">
            {candidates.length > 0 && (
              <div className="flex gap-2">
                <Select value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Joueur à ajouter">
                  <option value="">Ajouter un joueur des groupes…</option>
                  {candidates.map((p) => (
                    <option key={p.id} value={p.id}>
                      {playerName(p)}
                    </option>
                  ))}
                </Select>
                <Button
                  disabled={!adding}
                  onClick={async () => {
                    const p = candidates.find((x) => x.id === adding);
                    if (!p) return;
                    await update(addEntrant(data, { id: p.id, name: playerName(p), rating: 0 }), `${playerName(p)} ajouté`);
                    setAdding('');
                  }}
                >
                  Ajouter
                </Button>
              </div>
            )}
            <Button
              variant="secondary"
              className="w-full"
              onClick={async () => {
                if (await confirmDialog({ title: 'Refaire le tirage ?', message: 'Les modifications manuelles seront perdues.' })) await update(redraw(data), 'Tirage refait');
              }}
            >
              Refaire le tirage
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
