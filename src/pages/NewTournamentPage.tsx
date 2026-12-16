import { useMemo, useState } from 'react';
import { useClub, useGroups, usePlayers, useSeasons, useTournaments } from '../data/hooks';
import { createTournamentRecord } from '../data/tournaments';
import { computeRanking } from '../domain/rankings';
import { playerName, type Player, type Season } from '../domain/types';
import type { TournamentRecord } from '../domain/tournament';
import { buildBracket, DEFAULT_CONFIG, poolSizes, possiblePoolCounts, prefersBarrage, type BestOf, type Format, type OddPolicy, type TournamentConfig } from '../engine';
import { navigate } from '../lib/router';
import { toast } from '../ui/dialogs';
import { Alert, Button, Card, Checkbox, Field, Input, PageHeader, Segmented, Select } from '../ui/kit';

const NONE_P: Player[] = [];
const NONE_S: Season[] = [];
const NONE_T: TournamentRecord[] = [];

type FormatChoice = 'pools' | 'bracket' | 'pools_bracket' | 'single';
const FORMATS: { value: FormatChoice; title: string; desc: string }[] = [
  { value: 'pools_bracket', title: 'Poules + tableau', desc: 'Poules puis tableau à classement intégral (chaque place est jouée).' },
  { value: 'pools', title: 'Poules seules', desc: 'Tout se joue en poules ; classement par place en poule puis résultats.' },
  { value: 'bracket', title: 'Tableau seul', desc: 'Tableau à classement intégral : une place unique pour chacun.' },
  { value: 'single', title: 'Élimination directe', desc: 'Tableau simple : les perdants d’un même tour sont ex æquo.' },
];

function toConfig(choice: FormatChoice, singleAfterPools: boolean): Pick<TournamentConfig, 'format' | 'integral'> {
  if (choice === 'single') return { format: 'bracket', integral: false };
  if (choice === 'pools_bracket') return { format: 'pools_bracket', integral: !singleAfterPools };
  return { format: choice as Format, integral: true };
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
  const [singleAfterPools, setSingleAfterPools] = useState(false);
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
  const fmt = toConfig(choice, singleAfterPools);
  const withPools = fmt.format !== 'bracket';
  const withBracket = fmt.format !== 'pools';
  const sizes = withPools ? poolSizes(n, cfg.poolCount) : [];
  const counts = possiblePoolCounts(n);
  const qualifiers = withPools ? sizes.reduce((a, s) => a + (cfg.qualifiersPerPool > 0 ? Math.min(cfg.qualifiersPerPool, s) : s), 0) : n;
  const plan = withBracket && qualifiers >= 2 ? buildBracket(qualifiers, fmt.integral, cfg.oddPolicy) : null;
  const poolMatches = sizes.reduce((a, s) => a + (s * (s - 1)) / 2, 0);
  const bracketMatches = plan ? plan.nodes.length - plan.nodes.filter((x) => x.a.t === 'bye' || x.b.t === 'bye').length : 0;
  const minPlayers = withPools ? 3 : 2;

  const create = async () => {
    if (!group || n < minPlayers) return;
    setBusy(true);
    try {
      const config: TournamentConfig = { ...cfg, ...fmt, drawMode: mode, poolCount: withPools ? cfg.poolCount : undefined };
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
                <span className="block font-bold">{f.title}</span>
                <span className="block text-sm text-slate-500 dark:text-slate-400">{f.desc}</span>
              </button>
            ))}
          </div>
          {choice === 'pools_bracket' && (
            <div className="mt-2">
              <Checkbox label="Tableau en élimination directe simple" description="Sans matchs de classement : perdants d’un même tour ex æquo." checked={singleAfterPools} onChange={setSingleAfterPools} />
            </div>
          )}
        </Card>

        <Card title="4. Réglages">
          <div className="space-y-4">
            {withPools && (
              <Field label="Matchs de poule au meilleur des">
                <Segmented<BestOf> value={cfg.bestOfPools} onChange={(v) => setCfg({ ...cfg, bestOfPools: v })} options={bestOfOptions} />
              </Field>
            )}
            {withBracket && (
              <Field label="Matchs de tableau au meilleur des">
                <Segmented<BestOf> value={cfg.bestOfBracket} onChange={(v) => setCfg({ ...cfg, bestOfBracket: v })} options={bestOfOptions} />
              </Field>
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
              <Field label="Nombre de poules">
                <Select value={cfg.poolCount ?? ''} onChange={(e) => setCfg({ ...cfg, poolCount: e.target.value ? Number(e.target.value) : undefined })}>
                  <option value="">Automatique ({poolSizes(n).join(' + ')})</option>
                  {counts.map((k) => (
                    <option key={k} value={k}>
                      {k} poule{k > 1 ? 's' : ''} ({poolSizes(n, k).join(' + ')})
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {fmt.format === 'pools_bracket' && (
              <Field label="Qualifiés par poule pour le tableau">
                <Segmented
                  value={cfg.qualifiersPerPool}
                  onChange={(v) => setCfg({ ...cfg, qualifiersPerPool: v })}
                  options={[
                    { value: 1, label: '1' },
                    { value: 2, label: '2' },
                    { value: 3, label: '3' },
                    { value: 0, label: 'Tous' },
                  ]}
                />
              </Field>
            )}
            {withBracket && (
              <Field label="Si le tableau n’est pas complet" hint="Auto : barrages s’ils sont moins nombreux que les exemptions.">
                <Segmented<OddPolicy>
                  value={cfg.oddPolicy}
                  onChange={(v) => setCfg({ ...cfg, oddPolicy: v })}
                  options={[
                    { value: 'auto', label: 'Auto' },
                    { value: 'barrage', label: 'Barrages' },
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
            {plan && ` · tableau de ${qualifiers}${!isPow2(qualifiers) ? (prefersBarrage(qualifiers, cfg.oddPolicy) ? ' avec barrages' : ' avec exemptions') : ''} · ${bracketMatches} matchs`}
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
