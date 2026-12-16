import { createContext, useContext } from 'react';
import type { Group } from '../../domain/types';
import type { TournamentRecord } from '../../domain/tournament';
import type { MatchView, PlayerId, TournamentData, TournamentView } from '../../engine';

export interface TournamentCtx {
  rec: TournamentRecord;
  data: TournamentData;
  view: TournamentView;
  group?: Group;
  locked: boolean;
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
  if (!m.result) return '';
  if (m.result.walkover) return 'forfait';
  return `${m.result.setsA}-${m.result.setsB}`;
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
          <span className="block text-lg font-extrabold tabular-nums">{m.result.walkover ? 'WO' : `${m.result.setsA}-${m.result.setsB}`}</span>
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
