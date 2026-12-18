import { createContext, useContext } from 'react';
import type { TournamentLevel } from '../../domain/types';
import type { Scale } from '../../engine/points';
import type { TournamentRecord } from '../../domain/tournament';
import { resultText, type MatchView, type PlayerId, type TournamentData, type TournamentView } from '../../engine';

export interface TournamentCtx {
  rec: TournamentRecord;
  data: TournamentData;
  view: TournamentView;
  /** niveau du tournoi et barème appliqué (niveau × coefficient) */
  level?: TournamentLevel;
  scale?: Scale;
  /** « Smash · Adultes + Jeunes » */
  label: string;
  /** tournoi clôturé (il reste entièrement modifiable ; ses points sont recalculés) */
  finished: boolean;
  /** nom d'un joueur (« Exempt » / « À déterminer » sinon) */
  name: (id: PlayerId | null | undefined) => string;
  update: (next: TournamentData, undoLabel?: string) => Promise<void>;
  openScore: (m: MatchView) => void;
}

export const Ctx = createContext<TournamentCtx | null>(null);
export function useT(): TournamentCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('Contexte tournoi manquant');
  return c;
}

export function scoreText(m: MatchView): string {
  return m.result ? resultText(m.result) : '';
}

/** Ligne compacte d'un match : joueurs, score, statut. */
export function MatchLine({ m, onClick, compact }: { m: MatchView; onClick?: () => void; compact?: boolean }) {
  const { name } = useT();
  const won = (id: PlayerId | null | undefined) => !!id && m.winner === id;
  const content = (
    <>
      <span className="min-w-0 flex-1">
        {!compact && <span className="block text-xs font-semibold text-slate-500">{m.label}</span>}
        <span className={`block truncate ${won(m.a) ? 'font-bold' : ''} ${m.a === null ? 'italic text-slate-400' : ''}`}>{name(m.a)}</span>
        <span className={`block truncate ${won(m.b) ? 'font-bold' : ''} ${m.b === null ? 'italic text-slate-400' : ''}`}>{name(m.b)}</span>
      </span>
      <span className="shrink-0 text-right">
        {m.result ? (
          <span className="block text-lg font-extrabold tabular-nums">{m.result.walkover ? 'WO' : m.result.winnerOnly ? '✓' : `${m.result.setsA}-${m.result.setsB}`}</span>
        ) : m.status === 'live' ? (
          <span className="block rounded-lg bg-amber-500 px-2 py-1 text-xs font-bold text-black">Table {m.live?.table}</span>
        ) : m.status === 'ready' ? (
          <span className="block text-xs font-semibold text-emerald-600 dark:text-emerald-400">à jouer</span>
        ) : null}
        {m.stale && <span className="block text-xs font-bold text-red-500">score invalide</span>}
      </span>
    </>
  );
  const cls = 'flex w-full min-h-14 items-center gap-3 px-3 py-2 text-left';
  return onClick && m.a && m.b ? (
    <button type="button" className={`${cls} hover:bg-slate-50 dark:hover:bg-slate-800`} onClick={onClick}>
      {content}
    </button>
  ) : (
    <div className={cls}>{content}</div>
  );
}

export interface PhaseProgress {
  id: 'pools' | 'barrages' | 'upper' | 'lower';
  label: string;
  played: number;
  total: number;
}

const isPlayed = (m: MatchView) => m.status === 'done' || m.status === 'walkover';
const count = (ms: MatchView[]) => {
  const real = ms.filter((m) => m.status !== 'bye');
  return { played: real.filter(isPlayed).length, total: real.length };
};

/** Avancement de chaque phase : Poules → Barrages → Tableau supérieur / partie basse. */
export function phaseProgress(view: TournamentView): PhaseProgress[] {
  const out: PhaseProgress[] = [];
  if (view.pools.length) out.push({ id: 'pools', label: 'Poules', ...count(view.pools.flatMap((p) => p.matches)) });
  if (view.barrages.length) out.push({ id: 'barrages', label: 'Barrages', ...count(view.barrages) });
  if (view.bracket.length) out.push({ id: 'upper', label: view.structure ? 'Tableau supérieur' : 'Tableau', ...count(view.bracket) });
  if (view.lowerPool) out.push({ id: 'lower', label: 'Poule inférieure', ...count(view.lowerPool.matches) });
  else if (view.lower.length) out.push({ id: 'lower', label: view.structure?.lowerMode === 'match' ? 'Match de classement (bas)' : 'Tableau inférieur', ...count(view.lower) });
  return out;
}

export const ROLE_LABEL = { direct: 'Qualifié d’office', barrage: 'Barrage', relegated: 'Partie basse' } as const;
export const ROLE_TONE = { direct: 'green', barrage: 'amber', relegated: 'slate' } as const;

/** Bandeau des phases avec leur avancement. */
export function PhaseBar() {
  const { view } = useT();
  const phases = phaseProgress(view);
  if (phases.length < 2) return null;
  return (
    <ol className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-1 text-xs" aria-label="Phases du tournoi">
      {phases.map((p, i) => {
        const done = p.total > 0 && p.played === p.total;
        const started = p.played > 0;
        const sep = i === 0 ? '' : p.id === 'lower' && phases[i - 1].id === 'upper' ? '/' : '→';
        return (
          <li key={p.id} className="flex items-center gap-1">
            {sep && <span className="text-slate-400">{sep}</span>}
            <span
              className={`rounded-full px-2 py-0.5 font-semibold ${
                done ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200' : started ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200' : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {p.label} {p.played}/{p.total}
              {done ? ' ✓' : ''}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
