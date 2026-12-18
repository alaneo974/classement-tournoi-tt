import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useMemo, useState } from 'react';
import { db } from '../../data/db';
import { useGroups, useLevels } from '../../data/hooks';
import { deleteTournament, saveTournamentData, updateTournamentMeta } from '../../data/tournaments';
import { tournamentGroupIds, tournamentLabel, tournamentScale } from '../../domain/tournament';
import { computeView, formatsText, isFormulaScheme, type MatchView, type PlayerId, type TournamentData } from '../../engine';
import { href, navigate } from '../../lib/router';
import { rankingImage, shareOrDownload } from '../../lib/shareImage';
import { placeLabel } from './StandingsTab';
import { confirmDialog, toast } from '../../ui/dialogs';
import { Alert, Button, Checkbox, Empty, Field, Input, Modal, PageHeader, Select } from '../../ui/kit';
import { BarragesTab } from './BarragesTab';
import { BracketTab } from './BracketTab';
import { PlayersTab } from './PlayersTab';
import { PoolsTab } from './PoolsTab';
import { QueueTab } from './QueueTab';
import { ScoreDialog } from './ScoreDialog';
import { Ctx, PhaseBar, useT, type TournamentCtx } from './shared';
import { StandingsTab } from './StandingsTab';

type Tab = 'matchs' | 'poules' | 'barrages' | 'tableau' | 'classement' | 'joueurs';

function SettingsDialog({ onClose }: { onClose: () => void }) {
  const ctx = useT();
  const [name, setName] = useState(ctx.rec.name);
  const [date, setDate] = useState(ctx.rec.date);
  const [tables, setTables] = useState(ctx.data.config.tables);
  const [poolDetail, setPoolDetail] = useState(!!ctx.data.config.poolSetDetail);
  const levels = useLevels() ?? [];
  const groups = useGroups() ?? [];
  const [groupIds, setGroupIds] = useState(() => tournamentGroupIds(ctx.rec));
  const [levelId, setLevelId] = useState(ctx.rec.levelId);
  const [coefText, setCoefText] = useState(String(ctx.rec.coefficient ?? 1));
  const coefficient = Number(coefText.replace(',', '.'));
  const coefOk = Number.isFinite(coefficient) && coefficient > 0;
  return (
    <Modal
      open
      onClose={onClose}
      title="Réglages du tournoi"
      footer={
        <>
          <Button
            variant="danger"
            onClick={async () => {
              const ok = await confirmDialog({ title: 'Supprimer ce tournoi ?', message: 'Tous ses résultats (et ses points s’il est clôturé) seront supprimés définitivement.', danger: true, confirmLabel: 'Supprimer' });
              if (!ok) return;
              await deleteTournament(ctx.rec.id);
              navigate('/tournois', true);
            }}
          >
            Supprimer
          </Button>
          <Button
            className="flex-1"
            onClick={async () => {
              if (!coefOk) return toast('Coefficient invalide', 'error');
              if (groupIds.length === 0) return toast('Choisissez au moins un groupe', 'error');
              const rescored = ctx.finished && (levelId !== ctx.rec.levelId || coefficient !== ctx.rec.coefficient);
              await updateTournamentMeta(ctx.rec.id, { name, date, groupIds, levelId, coefficient });
              if (rescored) toast('Points du tournoi recalculés');
              if (tables !== ctx.data.config.tables || poolDetail !== !!ctx.data.config.poolSetDetail)
                await ctx.update({ ...ctx.data, config: { ...ctx.data.config, tables, poolSetDetail: poolDetail } });
              onClose();
            }}
          >
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <p className="mb-2 text-sm font-medium text-slate-600 dark:text-slate-300">Imprimer / PDF</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ctx.data.config.format !== 'bracket' && (
              <a className="flex min-h-12 items-center justify-center rounded-xl bg-slate-200 text-sm font-semibold dark:bg-slate-800" href={href(`/imprimer/tournoi/${ctx.rec.id}/poules`)}>
                Poules
              </a>
            )}
            {ctx.view.barrages.length > 0 && (
              <a className="flex min-h-12 items-center justify-center rounded-xl bg-slate-200 text-sm font-semibold dark:bg-slate-800" href={href(`/imprimer/tournoi/${ctx.rec.id}/barrages`)}>
                Barrages
              </a>
            )}
            {ctx.data.config.format !== 'pools' && (ctx.view.bracket.length > 0 || !ctx.view.structure) && (
              <a className="flex min-h-12 items-center justify-center rounded-xl bg-slate-200 text-sm font-semibold dark:bg-slate-800" href={href(`/imprimer/tournoi/${ctx.rec.id}/tableau`)}>
                {ctx.view.structure ? 'Tableaux' : 'Tableau'}
              </a>
            )}
            <a className="flex min-h-12 items-center justify-center rounded-xl bg-slate-200 text-sm font-semibold dark:bg-slate-800" href={href(`/imprimer/tournoi/${ctx.rec.id}/classement`)}>
              Classement
            </a>
          </div>
          {ctx.rec.standings && (
            <Button
              variant="secondary"
              className="mt-2 w-full"
              onClick={async () => {
                const blob = await rankingImage({
                  title: ctx.rec.name,
                  subtitle: `${ctx.label} · ${new Date(`${ctx.rec.date}T12:00:00`).toLocaleDateString('fr-FR')}`,
                  rows: ctx.rec.standings!.map((r) => ({ rank: placeLabel(r.place, r.placeTo).replace(' ex æquo', '='), name: ctx.name(r.playerId), value: `+${r.points} pts` })),
                });
                const how = await shareOrDownload(blob, 'resultats.png', ctx.rec.name);
                if (how === 'downloaded') toast('Image téléchargée');
              }}
            >
              Partager le classement en image
            </Button>
          )}
        </div>
        <Field label="Nom">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Date">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {ctx.finished && <Alert tone="blue">Tournoi clôturé : vous pouvez tout corriger (nom, niveau, coefficient, groupes, scores). Les points sont recalculés automatiquement.</Alert>}
        <Field label="Groupes">
          <div>
            {groups.map((g) => (
              <Checkbox key={g.id} label={g.name} checked={groupIds.includes(g.id)} onChange={(v) => setGroupIds(v ? [...groupIds, g.id] : groupIds.filter((x) => x !== g.id))} />
            ))}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
            <Field label="Niveau">
              <Select value={levelId} onChange={(e) => setLevelId(e.target.value)}>
                {levels.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Coefficient" error={coefOk ? undefined : 'Invalide'}>
              <Input type="number" inputMode="decimal" step="0.1" min={0.1} value={coefText} onChange={(e) => setCoefText(e.target.value)} />
            </Field>
          </div>
        <Field label="Tables disponibles" hint="Modifiable à tout moment (table libérée ou ajoutée).">
          <div className="flex items-center gap-3">
            <Button variant="secondary" aria-label="Une table de moins" onClick={() => setTables(Math.max(1, tables - 1))}>
              −
            </Button>
            <span className="w-12 text-center text-2xl font-bold">{tables}</span>
            <Button variant="secondary" aria-label="Une table de plus" onClick={() => setTables(tables + 1)}>
              +
            </Button>
          </div>
        </Field>
        <Checkbox
          label="Saisir les points des manches en poule"
          description="La saisie d’un match de poule s’ouvre sur le détail des points (11-8, 11-7…)."
          checked={poolDetail}
          onChange={setPoolDetail}
        />
        <p className="text-sm text-slate-500">
          Format : {ctx.data.config.format === 'pools' ? 'poules seules' : ctx.data.config.format === 'bracket' ? 'tableau' : 'poules + tableau'}
          {ctx.view.structure
            ? ' (barrages, tableaux supérieur et inférieur à classement intégral)'
            : ctx.data.config.format !== 'pools' && (ctx.data.config.integral ? ' à classement intégral' : ' en élimination directe')}
          {isFormulaScheme(ctx.data.config) ? (
            <>
              {' · '}formule calculée · {formatsText(ctx.data.config.formula!)}
              {', tableaux : vainqueur seul'}
            </>
          ) : (
            <>
              {' · '}poules au meilleur des {ctx.data.config.bestOfPools}
              {ctx.data.config.format !== 'pools' && ', tableaux : vainqueur seul'}
            </>
          )}
        </p>
      </div>
    </Modal>
  );
}


export function TournamentPage({ id }: { id: string }) {
  const rec = useLiveQuery(() => db.tournaments.get(id), [id], null);
  const groups = useGroups() ?? [];
  const levels = useLevels() ?? [];
  const [tab, setTab] = useState<Tab | null>(null);
  const [scoreFor, setScoreFor] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);

  const data = rec?.data as TournamentData | undefined;
  const view = useMemo(() => (data ? computeView(data) : null), [data]);
  const names = useMemo(() => new Map(data?.entrants.map((e) => [e.id, e.name]) ?? []), [data]);
  const name = useCallback((pid: PlayerId | null | undefined) => (pid === null ? 'Exempt' : pid === undefined ? 'À déterminer' : (names.get(pid) ?? '?')), [names]);

  const update = useCallback(
    async (next: TournamentData, undoLabel?: string) => {
      if (!data) return;
      const prev = data;
      const outcome = await saveTournamentData(id, next);
      const undo = { label: 'Annuler', onClick: () => void saveTournamentData(id, prev) };
      if (outcome === 'reopened') toast('Classement incomplet : le tournoi repasse en cours, ses points sont retirés', 'ok', undo);
      else if (outcome === 'recomputed') toast(undoLabel ? `${undoLabel} · points recalculés` : 'Points du tournoi recalculés', 'ok', undo);
      else if (undoLabel) toast(undoLabel, 'ok', undo);
    },
    [data, id],
  );

  if (rec === null) return null;
  if (!rec || !data || !view) return <Empty>Tournoi introuvable.</Empty>;

  const finished = rec.status === 'finished';
  const ctx: TournamentCtx = {
    rec,
    data,
    view,
    level: levels.find((l) => l.id === rec.levelId),
    scale: (() => {
      const l = levels.find((x) => x.id === rec.levelId);
      return l ? tournamentScale(rec, l) : undefined;
    })(),
    label: tournamentLabel(rec, groups, levels),
    finished,
    name,
    update,
    openScore: (m: MatchView) => setScoreFor(m.id),
  };
  const hasPools = data.config.format !== 'bracket';
  const hasBracket = data.config.format !== 'pools';
  const tabs: { id: Tab; label: string }[] = [
    { id: 'matchs' as Tab, label: 'Matchs' },
    ...(hasPools ? [{ id: 'poules' as Tab, label: 'Poules' }] : []),
    ...(view.barrages.length ? [{ id: 'barrages' as Tab, label: 'Barrages' }] : []),
    ...(hasBracket && (view.bracket.length || !view.structure) ? [{ id: 'tableau' as Tab, label: 'Tableau' }] : []),
    { id: 'classement', label: 'Classement' },
    { id: 'joueurs', label: 'Joueurs' },
  ];
  const active: Tab = tab && tabs.some((t) => t.id === tab) ? tab : finished ? 'classement' : rec.status === 'draft' ? (hasPools ? 'poules' : 'joueurs') : 'matchs';
  const scoreMatch = scoreFor ? view.matches.find((m) => m.id === scoreFor) : undefined;
  const pct = view.total ? Math.round((view.played / view.total) * 100) : 0;

  return (
    <Ctx.Provider value={ctx}>
      <PageHeader
        title={rec.name}
        back="/tournois"
        actions={
          <button type="button" aria-label="Réglages du tournoi" onClick={() => setSettings(true)} className="flex size-11 items-center justify-center rounded-full text-xl hover:bg-slate-200 dark:hover:bg-slate-800">
            ⚙️
          </button>
        }
      />
      <div className="mb-3">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="shrink-0 whitespace-nowrap font-semibold">
            {view.played}/{view.total} matchs
          </span>
          <span className="min-w-0 truncate text-right text-slate-500">
            {ctx.label} · {data.entrants.length} joueurs · {data.config.tables} tables
          </span>
        </div>
        <div className="mt-1 h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Avancement du tournoi">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <PhaseBar />
      </div>
      <div role="tablist" className="no-print sticky top-14 z-10 -mx-4 mb-4 flex gap-1 overflow-x-auto bg-slate-50/95 px-4 py-2 backdrop-blur dark:bg-[#0b1220]/95">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={active === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-bold ${active === t.id ? 'bg-brand-600 text-white' : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {active === 'matchs' && <QueueTab />}
      {active === 'poules' && <PoolsTab />}
      {active === 'barrages' && <BarragesTab />}
      {active === 'tableau' && <BracketTab />}
      {active === 'classement' && <StandingsTab />}
      {active === 'joueurs' && <PlayersTab />}
      {scoreMatch && <ScoreDialog key={scoreMatch.id} match={scoreMatch} onClose={() => setScoreFor(null)} />}
      {settings && <SettingsDialog onClose={() => setSettings(false)} />}
    </Ctx.Provider>
  );
}
