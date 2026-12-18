import { useState } from 'react';
import {
  clearResult,
  formatLabel,
  computeView,
  dependentPlayedMatches,
  purgeStale,
  recordResult,
  resultText,
  setsToWin,
  startMatch,
  stopMatch,
  validateScore,
  validateSetDetail,
  winnerOnlyPhase,
  withdraw,
  type MatchView,
  type SetScore,
} from '../../engine';
import { confirmDialog, toast } from '../../ui/dialogs';
import { Alert, Button, Modal } from '../../ui/kit';
import { useT } from './shared';

export function ScoreDialog({ match, onClose }: { match: MatchView; onClose: () => void }) {
  const { data, view, name, update, locked } = useT();
  const w = setsToWin(match.bestOf);
  const winnerOnly = winnerOnlyPhase(match.phase);
  const [detail, setDetail] = useState(!winnerOnly && !!data.config.poolSetDetail);
  const initial = match.result && !match.result.walkover ? match.result.sets : undefined;
  const [sets, setSets] = useState<{ a: string; b: string }[]>(() =>
    initial?.length ? initial.map((s) => ({ a: String(s.a), b: String(s.b) })) : Array.from({ length: match.bestOf }, () => ({ a: '', b: '' })),
  );
  const [error, setError] = useState<string | null>(null);
  const a = match.a!;
  const b = match.b!;
  const editing = !!match.result && match.status === 'done';

  const submit = async (setsA: number, setsB: number, detailSets?: SetScore[], onlyWinner = false) => {
    const err = onlyWinner ? null : (validateScore(setsA, setsB, match.bestOf) ?? (detailSets ? validateSetDetail(detailSets, setsA, setsB, match.bestOf) : null));
    if (err) return setError(err);
    let next = recordResult(data, match.id, { a, b, setsA, setsB, sets: detailSets, ...(onlyWinner ? { winnerOnly: true } : {}) });
    if (editing) {
      const winnerChanged = (setsA > setsB ? a : b) !== match.winner;
      const deps = dependentPlayedMatches(view, match.id);
      if (deps.length && (winnerChanged || match.phase === 'pool' || match.phase === 'lower_pool')) {
        // on regarde ce qui devient réellement invalide
        const after = computeView(next);
        const invalid = after.matches.filter((m) => m.stale && !m.result);
        if (invalid.length) {
          const ok = await confirmDialog({
            title: 'Corriger ce score ?',
            danger: true,
            confirmLabel: 'Corriger et annuler ces matchs',
            message: (
              <>
                <p>Ces matchs déjà joués dépendent de ce résultat et seront annulés (à rejouer) :</p>
                <ul className="list-disc pl-5">
                  {invalid.map((m) => (
                    <li key={m.id}>
                      {m.label} : {name(m.stale!.a)} – {name(m.stale!.b)} ({resultText(m.stale!)})
                    </li>
                  ))}
                </ul>
              </>
            ),
          });
          if (!ok) return;
          next = purgeStale(next, after);
        }
      }
    }
    await update(next, onlyWinner ? `Victoire de ${name(setsA > setsB ? a : b)}` : `Score enregistré : ${name(a)} ${setsA}-${setsB} ${name(b)}`);
    onClose();
  };

  const submitDetail = () => {
    const filled = sets.filter((s) => s.a !== '' || s.b !== '').map((s) => ({ a: Number(s.a), b: Number(s.b) }));
    const sa = filled.filter((s) => s.a > s.b).length;
    const sb = filled.filter((s) => s.b > s.a).length;
    submit(sa, sb, filled);
  };

  const scores: [number, number][] = [];
  for (let l = 0; l < w; l++) scores.push([w, l]);
  const bScores: [number, number][] = [];
  for (let l = w - 1; l >= 0; l--) bScores.push([l, w]);

  const forfeit = async (who: string) => {
    const ok = await confirmDialog({
      title: `Forfait / abandon de ${name(who)} ?`,
      message: 'Ce match et tous ses matchs restants seront perdus par forfait (score standard). Ses matchs déjà joués sont conservés.',
      danger: true,
      confirmLabel: 'Déclarer forfait',
    });
    if (!ok) return;
    await update(withdraw(data, who), `${name(who)} déclaré forfait`);
    onClose();
  };

  return (
    <Modal open onClose={onClose} title={match.label}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-slate-100 p-2 text-lg font-bold dark:bg-slate-800">{name(a)}</div>
          <div className="rounded-xl bg-slate-100 p-2 text-lg font-bold dark:bg-slate-800">{name(b)}</div>
        </div>
        {locked && <Alert>Tournoi clôturé : rouvrez-le pour modifier un score.</Alert>}
        {match.stale && <Alert tone="red">Un score saisi ({resultText(match.stale)}) concerne d’autres joueurs : il est ignoré.</Alert>}
        {winnerOnly ? (
          <>
            <p className="text-center text-sm text-slate-500">Qui a gagné ? ({formatLabel(match.bestOf)}) — un appui suffit</p>
            <div className="grid grid-cols-2 gap-3">
              {[a, b].map((p) => (
                <Button
                  key={p}
                  size="lg"
                  disabled={locked}
                  className="min-h-20 text-lg leading-tight"
                  variant={match.status === 'done' && match.winner === p ? 'success' : 'primary'}
                  onClick={() => submit(p === a ? 1 : 0, p === b ? 1 : 0, undefined, true)}
                >
                  {name(p)} gagne
                </Button>
              ))}
            </div>
          </>
        ) : !detail ? (
          <>
            <p className="text-center text-sm text-slate-500">Score en manches ({formatLabel(match.bestOf)}) — un appui suffit</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                {scores.map(([x, y]) => (
                  <Button key={`${x}-${y}`} size="lg" disabled={locked} className="min-h-16 text-2xl tabular-nums" variant={match.result?.setsA === x && match.result?.setsB === y ? 'success' : 'primary'} onClick={() => submit(x, y)}>
                    {x}-{y}
                  </Button>
                ))}
              </div>
              <div className="grid gap-2">
                {bScores.map(([x, y]) => (
                  <Button key={`${x}-${y}`} size="lg" disabled={locked} className="min-h-16 text-2xl tabular-nums" variant={match.result?.setsA === x && match.result?.setsB === y ? 'success' : 'primary'} onClick={() => submit(x, y)}>
                    {x}-{y}
                  </Button>
                ))}
              </div>
            </div>
            <Button variant="ghost" className="w-full" onClick={() => setDetail(true)}>
              Saisir le détail des manches (points)
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-slate-500">Points de chaque manche. Laissez vides les manches non jouées.</p>
            <div className="space-y-2">
              {sets.map((s, i) => (
                <div key={i} className="grid grid-cols-[3rem_1fr_1fr] items-center gap-2">
                  <span className="text-sm font-semibold text-slate-500">M{i + 1}</span>
                  {(['a', 'b'] as const).map((k) => (
                    <input
                      key={k}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      aria-label={`Manche ${i + 1}, ${name(k === 'a' ? a : b)}`}
                      className="min-h-12 w-full rounded-xl border border-slate-300 bg-white text-center text-xl font-bold dark:border-slate-700 dark:bg-slate-950"
                      value={s[k]}
                      onChange={(e) => {
                        const next = [...sets];
                        next[i] = { ...s, [k]: e.target.value };
                        setSets(next);
                        setError(null);
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setDetail(false)}>
                Retour
              </Button>
              <Button className="flex-1" disabled={locked} onClick={submitDetail}>
                Valider
              </Button>
            </div>
          </>
        )}
        {error && <Alert tone="red">{error}</Alert>}
        {!locked && (
          <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            {match.status === 'ready' && (
              <Button
                variant="secondary"
                className="w-full"
                onClick={async () => {
                  const used = new Set([...Object.values(data.live).map((l) => l.table), ...(data.friendlies ?? []).filter((f) => f.endedAt === undefined).map((f) => f.table)]);
                  const table = Array.from({ length: Math.max(1, data.config.tables) }, (_, i) => i + 1).find((t) => !used.has(t));
                  if (!table) return toast('Toutes les tables sont occupées', 'error');
                  await update(startMatch(data, match.id, table));
                  onClose();
                }}
              >
                Lancer sur une table libre
              </Button>
            )}
            {match.status === 'live' && (
              <Button
                variant="secondary"
                className="w-full"
                onClick={async () => {
                  await update(stopMatch(data, match.id));
                  onClose();
                }}
              >
                Remettre en attente (libérer la table {match.live?.table})
              </Button>
            )}
            {editing && (
              <Button
                variant="secondary"
                className="w-full"
                onClick={async () => {
                  let next = clearResult(data, match.id);
                  const after = computeView(next);
                  const invalid = after.matches.filter((m) => m.stale && !m.result);
                  if (invalid.length) {
                    const ok = await confirmDialog({ title: 'Effacer ce score ?', message: `${invalid.length} match(s) déjà joué(s) en dépendent et seront annulés.`, danger: true, confirmLabel: 'Effacer' });
                    if (!ok) return;
                    next = purgeStale(next, after);
                  }
                  await update(next, 'Score effacé');
                  onClose();
                }}
              >
                Effacer le score
              </Button>
            )}
            <div className="grid grid-cols-2 gap-2">
              {[a, b].map((p) =>
                p in data.withdrawn ? null : (
                  <Button key={p} size="sm" variant="ghost" className="text-red-600 dark:text-red-400" onClick={() => forfeit(p)}>
                    Forfait / abandon de {name(p)}
                  </Button>
                ),
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
