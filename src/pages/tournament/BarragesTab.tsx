import { directCount, layoutOf, poolNote, type PlayerId } from '../../engine';
import { Alert, Badge, Card } from '../../ui/kit';
import { MatchLine, useT } from './shared';

/** Barrages croisés entre poules, qualifiés d'office et relégués directs. */
export function BarragesTab() {
  const { view, name, openScore, data } = useT();
  const lay = layoutOf(data);
  const st = view.structure;
  if (!st) return null;
  const n = st.upper + st.lower;
  const origin = new Map<PlayerId, string>();
  for (const p of view.pools) if (p.resolved) p.rows.forEach((r) => origin.set(r.id, `${p.name}${r.rank}`));
  const byRole = (role: 'direct' | 'relegated') =>
    view.pools.flatMap((p) => (p.resolved ? p.rows.filter((r) => view.roles[r.id] === role).map((r) => r.id) : []));
  const direct = byRole('direct');
  const relegated = byRole('relegated');
  const lowerText = st.lowerMode === 'pool' ? 'poule unique' : st.lowerMode === 'bracket' ? 'tableau à classement intégral' : st.lowerMode === 'match' ? 'un match' : '';

  return (
    <div className="space-y-4">
      <Alert tone="blue">
        {lay ? (
          <p>Dans chaque poule : {poolNote(lay, lay.cut + 2)}. Le gagnant du barrage rejoint la partie haute, le perdant la partie basse.</p>
        ) : (
          <p>
            Dans chaque poule de 3 ou 4, le 1er est qualifié d’office et les 2e et 3e jouent un barrage ; dans une poule de 5 ou 6, les 2 premiers sont qualifiés
            d’office et les 3e et 4e jouent un barrage. Le gagnant rejoint le tableau supérieur, le perdant la partie basse.
          </p>
        )}
        <p className="mt-1 font-semibold">Les qualifiés d’office et les relégués directs ne jouent pas de barrage : ils jouent un match de moins que les barragistes.</p>
      </Alert>

      <Card title={`Barrages (${view.barrages.filter((m) => m.result).length}/${view.barrages.length})`}>
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {view.barrages.map((m) => (
            <li key={m.id}>
              <MatchLine m={m} onClick={() => openScore(m)} />
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-slate-500">Chaque barrage est connu dès que ses deux poules sont terminées ; il entre alors dans la file d’annonce des matchs.</p>
      </Card>

      <Card title="Suite du tournoi">
        <ul className="space-y-1 text-sm">
          <li>
            <strong>Tableau supérieur</strong> : {st.upper} joueurs ({st.direct} qualifiés d’office + {st.barrages} gagnants de barrage), places 1 à {st.upper}. Les
            exemptions éventuelles vont aux qualifiés d’office.
          </li>
          {st.lower > 0 && (
            <li>
              <strong>Partie basse</strong> : {st.lower} joueurs ({st.barrages} perdants de barrage + {st.relegated} relégués directs) en {lowerText}, places {st.upper + 1} à{' '}
              {n}.
            </li>
          )}
        </ul>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card title={`Qualifiés d’office (${direct.length}/${st.direct})`}>
          {direct.length === 0 ? (
            <p className="text-sm text-slate-500">Connus à la fin de chaque poule.</p>
          ) : (
            <ul className="space-y-1">
              {direct.map((id) => (
                <li key={id} className="flex items-center gap-2">
                  <Badge tone="green">{origin.get(id)}</Badge>
                  <span className="truncate font-semibold">{name(id)}</span>
                  <span className="ml-auto shrink-0 text-xs text-slate-500">1 match de moins</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {st.relegated > 0 && (
          <Card title={`Relégués directs (${relegated.length}/${st.relegated})`}>
            {relegated.length === 0 ? (
              <p className="text-sm text-slate-500">Connus à la fin de chaque poule.</p>
            ) : (
              <ul className="space-y-1">
                {relegated.map((id) => (
                  <li key={id} className="flex items-center gap-2">
                    <Badge>{origin.get(id)}</Badge>
                    <span className="truncate font-semibold">{name(id)}</span>
                    <span className="ml-auto shrink-0 text-xs text-slate-500">1 match de moins</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>
      <p className="text-xs text-slate-500">
        Qualifiés d’office par poule : {view.pools.map((p) => `${p.name} ${lay ? lay.cut : directCount(p.players.length)}`).join(' · ')}
      </p>
    </div>
  );
}
