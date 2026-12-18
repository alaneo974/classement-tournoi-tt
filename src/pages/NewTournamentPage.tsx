import { useMemo, useState } from 'react';
import { useClub, useGroups, usePlayers, useSeasons, useTournaments } from '../data/hooks';
import { createTournamentRecord } from '../data/tournaments';
import { computeRanking } from '../domain/rankings';
import { playerName, type Player, type Season } from '../domain/types';
import type { TournamentRecord } from '../domain/tournament';
import {
  bracketMinMatches,
  buildBracket,
  DEFAULT_CONFIG,
  DEFAULT_SET_MINUTES,
  describeShape,
  durationText,
  formatsText,
  formulaConfig,
  MIN_MATCHES,
  planFormula,
  poolNote,
  poolSizesFor,
  possiblePoolCounts,
  prefersBarrage,
  realMatchCount,
  recommendFormat,
  type BestOf,
  type Format,
  type OddPolicy,
  type PlanConstraints,
  type PlanOption,
  type TournamentConfig,
} from '../engine';
import { navigate } from '../lib/router';
import { toast } from '../ui/dialogs';
import { Alert, Badge, Button, Card, Checkbox, Field, Input, PageHeader, Segmented, Select } from '../ui/kit';

const NONE_P: Player[] = [];
const NONE_S: Season[] = [];
const NONE_T: TournamentRecord[] = [];

type FormatChoice = 'pools' | 'bracket' | 'pools_bracket' | 'single';
const FORMATS: { value: FormatChoice; title: string; desc: string }[] = [
  {
    value: 'pools_bracket',
    title: 'Poules + tableau (formule calculée)',
    desc: 'Selon le temps disponible : poules, barrages (au choix), puis parties haute et basse à classement intégral. Tout le monde joue le même nombre de matchs, à un près.',
  },
  { value: 'pools', title: 'Poules seules', desc: 'Tout se joue en poules ; classement par place en poule puis résultats.' },
  { value: 'bracket', title: 'Tableau seul', desc: 'Tableau à classement intégral : une place unique pour chacun.' },
  { value: 'single', title: 'Élimination directe', desc: 'Tableau simple : les perdants d’un même tour sont ex æquo.' },
];

function toConfig(choice: FormatChoice): Pick<TournamentConfig, 'format' | 'integral'> {
  if (choice === 'single') return { format: 'bracket', integral: false };
  return { format: choice as Format, integral: true };
}

const optionSig = (o: PlanOption) => JSON.stringify(o.formula);
const DURATIONS = Array.from({ length: 31 }, (_, i) => 30 + i * 15);

/** Formule calculée : poules, barrages, parties haute et basse, longueur des matchs, durée estimée. */
function FormulaCard({
  option,
  minutes,
  setMinutes,
  others,
  onPick,
  barrageIgnored,
}: {
  option: PlanOption;
  minutes: number;
  setMinutes: number;
  others: PlanOption[];
  onPick: (o: PlanOption) => void;
  barrageIgnored: boolean;
}) {
  const [showOthers, setShowOthers] = useState(false);
  const lay = option.layout;
  const sizes = option.sizes;
  const matchesText = (o: PlanOption) =>
    o.matchesMin === o.matchesMax ? `${o.matchesMin} matchs chacun` : o.layout.barrage && o.matchesMax - o.matchesMin === 1 ? `${o.matchesMin} matchs chacun (${o.matchesMax} pour les barragistes)` : `${o.matchesMin} à ${o.matchesMax} matchs par joueur`;
  const poolsText = (o: PlanOption) => (o.sizes.length === 1 ? `poule unique de ${o.sizes[0]}` : `${o.sizes.length} poules (${o.sizes.join(' + ')})`);
  const afterText = (o: PlanOption) => {
    const l = o.layout;
    if (l.tiers === 0) return 'rien après la poule';
    const up = describeShape(l.upperShape, l.upperSize);
    if (l.tiers === 1) return `puis tout le monde en ${up}`;
    return `${l.barrage ? `${l.P} barrages · ` : ''}partie haute (${l.upperSize}) : ${up} · partie basse (${l.lowerSize}) : ${describeShape(l.lowerShape, l.lowerSize)}`;
  };
  return (
    <Card title="Formule calculée">
      <div className="space-y-2 text-sm">
        <p className="text-base font-bold">
          {matchesText(option)} · environ {durationText(option.duration)}
          <span className="font-normal text-slate-500"> (sur {durationText(minutes)})</span>
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>{poolsText(option)}</li>
          <li>{afterText(option)}</li>
          {sizes.length > 0 && lay.tiers > 0 && <li>Sortie de poule : {poolNote(lay, Math.max(...sizes))}</li>}
          <li>Longueur des matchs : {formatsText(option.formula)}</li>
        </ul>
        {barrageIgnored && <Alert tone="amber">Barrages impossibles avec une poule unique : formule sans barrage.</Alert>}
        {!option.fits && (
          <Alert tone="amber">
            Même avec des matchs en 1 set, il faut environ <strong>{durationText(option.duration)}</strong>. Prévoyez plus de temps ou plus de tables.
          </Alert>
        )}
        {option.matchesMin < MIN_MATCHES && <Alert tone="amber">Dans ce temps, impossible de faire jouer {MIN_MATCHES} matchs à chacun.</Alert>}
        {option.matchesMax - option.matchesMin > 1 && <Alert tone="amber">Le nombre de matchs varie de plus d’un match entre joueurs : aucune formule équilibrée ne tient dans ce temps.</Alert>}
        <p className="text-xs text-slate-500">
          Estimation : {setMinutes} min environ par set, 2 min par match pour l’annonce et l’échauffement, 10 % de marge. Les matchs s’allongent vers la fin du
          tournoi.
        </p>
        {others.length > 0 && (
          <div>
            <Button size="sm" variant="ghost" onClick={() => setShowOthers(!showOthers)}>
              {showOthers ? 'Masquer les autres formules' : `Autres formules (${others.length})`}
            </Button>
            {showOthers && (
              <ul className="mt-2 space-y-2">
                {others.map((o) => (
                  <li key={optionSig(o)} className="flex items-center gap-2 rounded-xl border border-slate-200 p-2 dark:border-slate-700">
                    <span className="min-w-0 flex-1 text-xs">
                      <strong className="block text-sm">
                        {matchesText(o)} · {durationText(o.duration)}
                        {!o.fits && ' (trop long)'}
                      </strong>
                      {poolsText(o)} · {afterText(o)}
                      <span className="block text-slate-500">{formatsText(o.formula)}</span>
                    </span>
                    <Button size="sm" variant="secondary" onClick={() => onPick(o)}>
                      Choisir
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

export function NewTournamentPage() {
  const club = useClub();
  const groups = useGroups() ?? [];
  const players = usePlayers() ?? NONE_P;
  const seasons = useSeasons() ?? NONE_S;
  const tournaments = useTournaments() ?? NONE_T;
  const [groupId, setGroupId] = useState('');
  const [name, setName] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [choice, setChoice] = useState<FormatChoice>('pools_bracket');
  const [cfg, setCfg] = useState<TournamentConfig>(DEFAULT_CONFIG);
  const [drawMode, setDrawMode] = useState<'snake' | 'random' | null>(null);
  const [busy, setBusy] = useState(false);
  const [minutes, setMinutes] = useState(120);
  const [barrage, setBarrage] = useState(true);
  const [setMinutesValue, setSetMinutes] = useState(DEFAULT_SET_MINUTES);
  const [picked, setPicked] = useState<string | null>(null);
  const planInput: PlanConstraints = useMemo(() => ({ minutes, barrage, setMinutes: setMinutesValue }), [minutes, barrage, setMinutesValue]);
  const plan = useMemo(() => (choice === 'pools_bracket' && selected.size >= 3 ? planFormula(selected.size, cfg.tables, planInput) : null), [choice, selected.size, cfg.tables, planInput]);
  const option = plan ? (plan.options.find((o) => optionSig(o) === picked) ?? plan.best) : null;

  const gid = groupId || groups[0]?.id || '';
  const group = groups.find((g) => g.id === gid);
  const groupPlayers = useMemo(
    () => players.filter((p) => !p.archived && p.groupIds.includes(gid)).sort((a, b) => a.lastName.localeCompare(b.lastName, 'fr')),
    [players, gid],
  );
  const ranking = useMemo(() => (club?.currentSeasonId ? computeRanking(tournaments, seasons, club.currentSeasonId, { groupId: gid }) : []), [tournaments, seasons, club, gid]);
  const rating = (id: string) => ranking.find((r) => r.playerId === id)?.points ?? 0;
  const hasRanking = ranking.some((r) => r.points > 0);
  const mode = drawMode ?? (hasRanking ? 'snake' : 'random');

  if (!club || groups.length === 0) {
    return (
      <>
        <PageHeader title="Nouveau tournoi" back="/tournois" />
        <Alert>Créez d’abord au moins un groupe et des joueurs.</Alert>
      </>
    );
  }

  const n = selected.size;
  const fmt = toConfig(choice);
  const auto = fmt.format === 'pools_bracket';
  const withPools = fmt.format !== 'bracket';
  const withBracket = fmt.format !== 'pools';
  const sizeCfg: TournamentConfig = { ...cfg, ...fmt };
  const sizes = auto ? (option?.sizes ?? []) : withPools ? poolSizesFor(sizeCfg, n) : [];
  const autoSizes = withPools ? poolSizesFor({ ...sizeCfg, poolCount: undefined }, n) : [];
  const counts = possiblePoolCounts(n);
  const bracketPlan = fmt.format === 'bracket' && n >= 2 ? buildBracket(n, fmt.integral, cfg.oddPolicy, true) : null;
  const advice = n >= 2 ? recommendFormat(n) : null;
  const isAdvised = (c: FormatChoice) => !!advice && advice.choice === c;
  const followsAdvice = !!advice && advice.choice === choice && (advice.choice !== 'pools' || cfg.poolCount === 1);
  const adviceLabel = !advice ? '' : advice.choice === 'pools' ? 'une poule unique (tout le monde se rencontre)' : advice.choice === 'pools_bracket' ? 'poules + tableau (formule calculée)' : 'un match';
  const applyAdvice = () => {
    if (!advice) return;
    setChoice(advice.choice);
    setCfg({ ...cfg, poolCount: advice.choice === 'pools' ? 1 : undefined });
  };
  const oneMatchWarning = choice === 'bracket' && n >= 3 && bracketMinMatches(n, true, cfg.oddPolicy) <= 1;
  const poolMatches = sizes.reduce((a, s) => a + (s * (s - 1)) / 2, 0);
  const bracketMatches = bracketPlan ? realMatchCount(bracketPlan) : 0;
  const minPlayers = withPools ? 3 : 2;

  const create = async () => {
    if (!group || n < minPlayers) return;
    setBusy(true);
    try {
      if (auto && !option) return;
      const config: TournamentConfig = auto
        ? formulaConfig({ ...cfg, drawMode: mode }, option!.formula, planInput)
        : { ...cfg, ...fmt, drawMode: mode, poolCount: withPools ? cfg.poolCount : undefined, scheme: undefined, formula: undefined, planInput: undefined };
      const entrants = [...selected].map((id) => {
        const p = players.find((x) => x.id === id)!;
        return { id, name: playerName(p), rating: rating(id) };
      });
      const id = await createTournamentRecord({
        name: name.trim() || uniqueName(`${group.levelName || group.name} – ${new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR')}`, tournaments.map((t) => t.name)),
        date,
        groupId: group.id,
        seasonId: club.currentSeasonId!,
        config,
        entrants,
      });
      toast('Tirage effectué');
      navigate(`/tournois/${id}`, true);
    } finally {
      setBusy(false);
    }
  };

  const bestOfOptions = [3, 5, 7].map((v) => ({ value: v as BestOf, label: `${v} manches` }));

  return (
    <>
      <PageHeader title="Nouveau tournoi" back="/tournois" />
      <div className="space-y-4">
        <Card title="1. Groupe et date">
          <div className="space-y-3">
            <Field label="Groupe (niveau et barème)">
              <Select
                value={gid}
                onChange={(e) => {
                  setGroupId(e.target.value);
                  setSelected(new Set());
                }}
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} {g.levelName ? `– ${g.levelName}` : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date">
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="Nom (facultatif)">
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={group?.levelName || 'Tournoi'} />
              </Field>
            </div>
          </div>
        </Card>

        <Card
          title={`2. Participants (${n}/${groupPlayers.length})`}
          actions={
            <Button size="sm" variant="secondary" onClick={() => setSelected(n === groupPlayers.length ? new Set() : new Set(groupPlayers.map((p) => p.id)))}>
              {n === groupPlayers.length && n > 0 ? 'Tout désélectionner' : 'Tout sélectionner'}
            </Button>
          }
        >
          {groupPlayers.length === 0 ? (
            <p className="text-sm text-slate-500">Aucun joueur dans ce groupe.</p>
          ) : (
            <div className="max-h-80 overflow-y-auto">
              {groupPlayers.map((p) => (
                <Checkbox
                  key={p.id}
                  label={`${p.lastName.toUpperCase()} ${p.firstName}`}
                  description={hasRanking ? `${rating(p.id)} pts` : undefined}
                  checked={selected.has(p.id)}
                  onChange={(v) => {
                    const s = new Set(selected);
                    if (v) s.add(p.id);
                    else s.delete(p.id);
                    setSelected(s);
                  }}
                />
              ))}
            </div>
          )}
        </Card>

        <Card title="3. Format">
          {advice && n >= 3 && (
            <div className="mb-3">
              <Alert tone={followsAdvice ? 'green' : 'blue'}>
                Formule conseillée pour {n} joueurs : <strong>{adviceLabel}</strong>.
                {!followsAdvice && (
                  <Button size="sm" className="ml-2 mt-1" onClick={applyAdvice}>
                    Appliquer
                  </Button>
                )}
              </Alert>
            </div>
          )}
          <div className="grid gap-2" role="radiogroup">
            {FORMATS.map((f) => (
              <button
                type="button"
                role="radio"
                aria-checked={choice === f.value}
                key={f.value}
                onClick={() => setChoice(f.value)}
                className={`rounded-xl border-2 p-3 text-left ${choice === f.value ? 'border-brand-600 bg-brand-50 dark:bg-brand-700/20' : 'border-slate-200 dark:border-slate-700'}`}
              >
                <span className="flex items-center gap-2 font-bold">
                  {f.title}
                  {isAdvised(f.value) && <Badge tone="green">{f.value === 'pools' ? 'Conseillé (poule unique)' : 'Conseillé'}</Badge>}
                </span>
                <span className="block text-sm text-slate-500 dark:text-slate-400">{f.desc}</span>
              </button>
            ))}
          </div>
          {oneMatchWarning && (
            <div className="mt-3">
              <Alert tone="amber">
                Avec {n} joueurs en tableau seul, un joueur ne jouera qu’<strong>un seul match</strong>. Formule conseillée : {adviceLabel}.
              </Alert>
            </div>
          )}
        </Card>

        <Card title="4. Réglages">
          <div className="space-y-4">
            {auto && (
              <>
                <Field label="Temps disponible pour le tournoi" hint="La formule (nombre de matchs et longueur des matchs) est calculée pour finir dans les temps.">
                  <Select
                    value={minutes}
                    onChange={(e) => {
                      setMinutes(Number(e.target.value));
                      setPicked(null);
                    }}
                  >
                    {DURATIONS.map((d) => (
                      <option key={d} value={d}>
                        {durationText(d)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Checkbox
                  label="Avec barrages"
                  description="Les joueurs du milieu de chaque poule jouent un barrage croisé (un match de plus) pour monter dans la partie haute."
                  checked={barrage}
                  onChange={(v) => {
                    setBarrage(v);
                    setPicked(null);
                  }}
                />
                <Field label="Durée moyenne d’un set" hint="Niveau amateur : 3 à 5 minutes par set.">
                  <Segmented<number>
                    value={setMinutesValue}
                    onChange={(v) => {
                      setSetMinutes(v);
                      setPicked(null);
                    }}
                    options={[3, 4, 5, 6].map((v) => ({ value: v, label: `${v} min` }))}
                  />
                </Field>
              </>
            )}
            {(withPools || fmt.integral) && !auto && (
              <Field label="Matchs de poule au meilleur des" hint={withBracket ? 'Dans les tableaux, on saisit seulement le vainqueur : le nombre de manches ne sert qu’aux poules (y compris les poules de classement).' : undefined}>
                <Segmented<BestOf> value={cfg.bestOfPools} onChange={(v) => setCfg({ ...cfg, bestOfPools: v })} options={bestOfOptions} />
              </Field>
            )}
            {(withPools || fmt.integral) && (
              <Checkbox
                label="Saisir les points des manches en poule"
                description="Ex. 11-8, 11-7, 16-14 : en cas d’égalité, le classement de la poule se départage aux points."
                checked={!!cfg.poolSetDetail}
                onChange={(v) => setCfg({ ...cfg, poolSetDetail: v })}
              />
            )}
            <Field label="Nombre de tables">
              <div className="flex items-center gap-3">
                <Button variant="secondary" aria-label="Une table de moins" onClick={() => setCfg({ ...cfg, tables: Math.max(1, cfg.tables - 1) })}>
                  −
                </Button>
                <span className="w-12 text-center text-2xl font-bold">{cfg.tables}</span>
                <Button variant="secondary" aria-label="Une table de plus" onClick={() => setCfg({ ...cfg, tables: Math.min(30, cfg.tables + 1) })}>
                  +
                </Button>
              </div>
            </Field>
            <Field label="Tirage" hint={hasRanking ? 'Serpentin selon le classement du groupe (modifiable ensuite).' : 'Pas encore de classement dans ce groupe : tirage aléatoire conseillé.'}>
              <Segmented
                value={mode}
                onChange={(v) => setDrawMode(v)}
                options={[
                  { value: 'snake', label: 'Serpentin (classement)' },
                  { value: 'random', label: 'Aléatoire' },
                ]}
              />
            </Field>
            {withPools && !auto && n >= 3 && (
              <Field
                label="Nombre de poules"
                hint={
                  fmt.format === 'pools_bracket'
                    ? 'Par défaut 4 poules dès que possible (tailles de 3 à 6, écart de 1 au plus). Un nombre impair est accepté : barrages en rotation.'
                    : undefined
                }
              >
                <Select value={cfg.poolCount ?? ''} onChange={(e) => setCfg({ ...cfg, poolCount: e.target.value ? Number(e.target.value) : undefined })}>
                  <option value="">Automatique ({autoSizes.join(' + ')})</option>
                  {counts.map((k) => (
                    <option key={k} value={k}>
                      {k} poule{k > 1 ? 's' : ''} ({poolSizesFor({ ...sizeCfg, poolCount: k }, n).join(' + ')})
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {fmt.format === 'bracket' && (
              <Field label="Si le tableau n’est pas complet" hint="Auto : tours préliminaires s’ils sont moins nombreux que les exemptions.">
                <Segmented<OddPolicy>
                  value={cfg.oddPolicy}
                  onChange={(v) => setCfg({ ...cfg, oddPolicy: v })}
                  options={[
                    { value: 'auto', label: 'Auto' },
                    { value: 'barrage', label: 'Préliminaires' },
                    { value: 'byes', label: 'Exemptions' },
                  ]}
                />
              </Field>
            )}
          </div>
        </Card>

        {auto && option && n >= 3 && <FormulaCard option={option} minutes={minutes} setMinutes={setMinutesValue} others={plan!.options.filter((o) => o !== option).slice(0, 5)} onPick={(o) => setPicked(optionSig(o))} barrageIgnored={plan!.barrageIgnored} />}

        {n >= minPlayers && !auto && (
          <Alert tone="blue">
            <strong>{n} joueurs</strong>
            {withPools && ` · ${sizes.length} poule${sizes.length > 1 ? 's' : ''} (${sizes.join(' + ')}) · ${poolMatches} matchs de poule`}
            {bracketPlan && ` · tableau de ${n}${!isPow2(n) ? (prefersBarrage(n, cfg.oddPolicy) ? ' avec tours préliminaires' : ' avec exemptions') : ''} · ${bracketMatches} matchs`}
            {` · environ ${Math.ceil((poolMatches + bracketMatches) / Math.max(1, Math.min(cfg.tables, Math.floor(n / 2))))} tours de table`}
          </Alert>
        )}

        <Button size="lg" className="w-full" disabled={n < minPlayers || busy} onClick={create}>
          {n < minPlayers ? `Sélectionnez au moins ${minPlayers} joueurs` : 'Créer et faire le tirage'}
        </Button>
      </div>
    </>
  );
}

const isPow2 = (x: number) => x > 0 && (x & (x - 1)) === 0;

function uniqueName(base: string, existing: string[]): string {
  if (!existing.includes(base)) return base;
  let i = 2;
  while (existing.includes(`${base} (${i})`)) i++;
  return `${base} (${i})`;
}
