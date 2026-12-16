import type { RankingRow } from '../domain/rankings';

export function RankingTable({ rows, name, link, onSelect }: { rows: RankingRow[]; name: (id: string) => string; link?: (id: string) => string; onSelect?: (id: string) => void }) {
  if (rows.length === 0) return <p className="py-4 text-center text-slate-500">Aucun point pour l’instant.</p>;
  return (
    <ol className="divide-y divide-slate-200 dark:divide-slate-800">
      {rows.map((r) => {
        const inner = (
          <>
            <span
              className={`flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                r.rank === 1 ? 'bg-amber-400 text-black' : r.rank === 2 ? 'bg-slate-300 text-black' : r.rank === 3 ? 'bg-orange-300 text-black' : 'bg-slate-100 dark:bg-slate-800'
              }`}
            >
              {r.rank}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{name(r.playerId)}</span>
              <span className="block text-xs text-slate-500">
                {r.tournaments} tournoi{r.tournaments > 1 ? 's' : ''}
                {r.tied ? ' · ex æquo' : ''}
              </span>
            </span>
            <span className="shrink-0 text-lg font-extrabold tabular-nums">{r.points.toLocaleString('fr-FR')}</span>
          </>
        );
        return (
          <li key={r.playerId}>
            {link ? (
              <a href={link(r.playerId)} className="flex min-h-14 items-center gap-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800">
                {inner}
              </a>
            ) : onSelect ? (
              <button type="button" onClick={() => onSelect(r.playerId)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left hover:bg-slate-800">
                {inner}
              </button>
            ) : (
              <div className="flex min-h-14 items-center gap-3 py-2">{inner}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
