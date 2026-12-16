import type { HistoryPoint } from '../domain/rankings';

/** Évolution du rang au classement général (1 en haut) après chaque tournoi. */
export function EvolutionChart({ history }: { history: HistoryPoint[] }) {
  if (history.length < 2) return <p className="text-sm text-slate-500">La courbe d’évolution apparaîtra après deux tournois.</p>;
  const W = 320;
  const H = 140;
  const pad = 24;
  const maxRank = Math.max(...history.map((h) => h.rank), 2);
  const x = (i: number) => pad + (i * (W - 2 * pad)) / (history.length - 1);
  const y = (rank: number) => pad + ((rank - 1) * (H - 2 * pad)) / (maxRank - 1);
  const pts = history.map((h, i) => `${x(i)},${y(h.rank)}`).join(' ');
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Rang : ${history.map((h) => h.rank).join(', ')}`}>
        <line x1={pad} x2={W - pad} y1={y(1)} y2={y(1)} className="stroke-slate-300 dark:stroke-slate-700" strokeDasharray="4 4" />
        <text x={4} y={y(1) + 4} className="fill-slate-500 text-[10px]">
          1er
        </text>
        <text x={4} y={y(maxRank) + 4} className="fill-slate-500 text-[10px]">
          {maxRank}e
        </text>
        <polyline points={pts} fill="none" className="stroke-brand-600" strokeWidth={3} strokeLinejoin="round" />
        {history.map((h, i) => (
          <g key={h.tournamentId}>
            <circle cx={x(i)} cy={y(h.rank)} r={5} className="fill-brand-600" />
            <text x={x(i)} y={y(h.rank) - 9} textAnchor="middle" className="fill-current text-[10px] font-bold">
              {h.rank}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className="text-center text-xs text-slate-500">Rang au classement général après chaque tournoi</figcaption>
    </figure>
  );
}
