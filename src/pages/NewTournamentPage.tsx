import { useMemo, useState } from 'react';
import { useClub, useGroups, usePlayers, useSeasons, useTournaments } from '../data/hooks';
import { createTournamentRecord } from '../data/tournaments';
import { computeRanking } from '../domain/rankings';
import { playerName, type Player, type Season } from '../domain/types';
import type { TournamentRecord } from '../domain/tournament';
import {
  bracketMinMatches,
  buildBracket,
  buildClassification,
  DEFAULT_CONFIG,
  poolSizesFor,
  possiblePoolCounts,
  prefersBarrage,
  realMatchCount,
  recommendFormat,
  structureFor,
  type BestOf,
  type Format,
  type OddPolicy,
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
    title: 'Poules + tableau',
    desc: '4 poules si possible, barrages croisés, puis tableau supérieur et partie basse à classement intégral (une place unique pour chacun).',
  },
  { value: 'pools', title: 'Poules seules', desc: 'Tout se joue en poules ; classement par place en poule puis résultats.' },
  { value: 'bracket', title: 'Tableau seul', desc: 'Tableau à classement intégral : une place unique pour chacun.' },
  { value: 'single', title: 'Élimination directe', desc: 'Tableau simple : les perdants d’un même tour sont ex æquo.' },
];

function toConfig(choice: FormatChoice): Pick<TournamentConfig, 'format' | 'integral'> {
  if (choice === 'single') return { format: 'bracket', integral: false };
  return { format: choice as Format, integral: true };
}

/** Résumé du format « poules + tableau » : barrages, tailles et matchs des deux parties. */
function schemeSummary(sizes: number[]) {
  const st = structureFor(sizes);
  if (st.pools < 2) return null;
  const upperMatches = realMatchCount(buildClassification(st.upper, (s) => s <= st.direct, true));
  const lowerMatches =
    st.lowerMode === 'pool' ? (st.lower * (st.lower - 1)) / 2 : st.lowerMode === 'match' || st.lowerMode === 'bracket' ? realMatchCount(buildClassification(st.lower, (s) => s > st.pools, true)) : 0;
  const lowerText = st.lowerMode === 'pool' ? `poule inférieure de ${st.lower}` : st.lowerMode === 'match' ? 'un match pour les 2 derniers' : `tableau inférieur de ${st.lower}`;
  return { st, matches: st.barrages + upperMatches + lowerMatches, text: `${st.barrages} barrages · tableau supérieur de ${st.upper} (${st.direct} qualifiés d’office) · ${lowerText}` };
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
  const withPools = fmt.format !== 'bracket';
  const withBracket = fmt.format !== 'pools';
  const sizeCfg: TournamentConfig = { ...cfg, ...fmt };
  const sizes = withPools ? poolSizesFor(sizeCfg, n) : [];
  const autoSizes = withPools ? poolSizesFor({ ...sizeCfg, poolCount: undefined }, n) : [];
  const counts = possiblePoolCounts(n);
  const scheme = fmt.format === 'pools_bracket' ? schemeSummary(sizes) : null;
  const plan = fmt.format === 'bracket' && n >= 2 ? buildBracket(n, fmt.integral, cfg.oddPolicy, true) : null;
  const advice = n >= 2 ? recommendFormat(n) : null;
  const isAdvised = (c: FormatChoice) => !!advice && advice.choice === c;
  const followsAdvice = !!advice && advice.choice === choice && (advice.choice !== 'pools' || cfg.poolCount === 1);
  const adviceLabel = !advice ? '' : advice.choice === 'pools' ? 'une poule unique (tout le monde se rencontre)' : advice.choice === 'pools_bracket' ? 'poules + tableau' : 'un match';
  const applyAdvice = () => {
    if (!advice) return;
    setChoice(advice.choice);
    setCfg({ ...cfg, poolCount: advice.choice === 'pools' ? 1 : undefined });
  };
  const oneMatchWarning = choice === 'bracket' && n >= 3 && bracketMinMatches(n, true, cfg.oddPolicy) <= 1;
  const poolMatches = sizes.reduce((a, s) => a + (s * (s - 1)) / 2, 0);
  const bracketMatches = plan ? realMatchCount(plan) : (scheme?.matches ?? 0);
  const minPlayers = withPools ? 3 : 2;

  const create = async () => {
    if (!group || n < minPlayers) return;
    setBusy(true);
    try {
      const config: TournamentConfig = { ...cfg, ...fmt, drawMode: mode, poolCount: withPools ? cfg.poolCount : undefined, scheme: fmt.format === 'pools_bracket' ? 'barrages' : undefined };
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
            {(withPools || fmt.integral) && (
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
            {withPools && n >= 3 && (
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

        {n >= minPlayers && (
          <Alert tone="blue">
            <strong>{n} joueurs</strong>
            {withPools && ` · ${sizes.length} poule${sizes.length > 1 ? 's' : ''} (${sizes.join(' + ')}) · ${poolMatches} matchs de poule`}
            {plan && ` · tableau de ${n}${!isPow2(n) ? (prefersBarrage(n, cfg.oddPolicy) ? ' avec tours préliminaires' : ' avec exemptions') : ''} · ${bracketMatches} matchs`}
            {scheme && ` · ${scheme.text} · ${bracketMatches} matchs après les poules`}
            {fmt.format === 'pools_bracket' && sizes.length === 1 && ' · poule unique : son classement est le classement final'}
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
