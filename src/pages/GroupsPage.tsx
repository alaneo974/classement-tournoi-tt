import { useState } from 'react';
import { useGroups, usePlayers } from '../data/hooks';
import { addGroup, autoFixGroupScales, deleteGroup, moveGroup, updateGroup } from '../data/repo';
import { LEVEL_SUGGESTIONS, type Group } from '../domain/types';
import { effectiveRange, pointsForPlace, validateScales, type Curve } from '../engine/points';
import { confirmDialog, toast } from '../ui/dialogs';
import { Alert, Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Segmented } from '../ui/kit';

type Draft = Omit<Group, 'id' | 'order'>;

const PRESETS: Draft[] = [
  { name: 'Adultes compétiteurs', levelName: 'Smash', maxPoints: 1000, minPoints: 400, coefficient: 1, curve: 'wtt' },
  { name: 'Jeunes compétiteurs', levelName: 'Finals', maxPoints: 380, minPoints: 200, coefficient: 1, curve: 'wtt' },
  { name: 'Adultes loisirs', levelName: 'Champions', maxPoints: 190, minPoints: 100, coefficient: 1, curve: 'wtt' },
  { name: 'Jeunes loisirs', levelName: 'Star Contender', maxPoints: 95, minPoints: 50, coefficient: 1, curve: 'wtt' },
  { name: 'Jeunes groupe 1', levelName: 'Contender', maxPoints: 48, minPoints: 25, coefficient: 1, curve: 'wtt' },
  { name: 'Jeunes groupe 2', levelName: 'Feeder', maxPoints: 24, minPoints: 10, coefficient: 1, curve: 'wtt' },
];

function suggestDraft(groups: Group[]): Draft {
  const last = groups[groups.length - 1];
  if (!last) return { ...PRESETS[0], name: '' };
  const lim = effectiveRange(last).min - 1;
  const max = Math.max(1, lim);
  return { name: '', levelName: LEVEL_SUGGESTIONS[groups.length] ?? '', maxPoints: max, minPoints: Math.max(0, Math.round(max / 2)), coefficient: 1, curve: 'wtt' };
}

function GroupForm({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  const num = (v: string) => (v === '' ? NaN : Number(v.replace(',', '.')));
  const eff = effectiveRange(draft);
  return (
    <div className="space-y-4">
      <Field label="Nom du groupe">
        <Input value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} placeholder="ex. Adultes compétiteurs" autoFocus />
      </Field>
      <Field label="Nom du niveau de tournoi" hint="Façon WTT : Smash, Finals, Champions, Star Contender…">
        <Input value={draft.levelName} list="levels" onChange={(e) => onChange({ ...draft, levelName: e.target.value })} />
        <datalist id="levels">
          {LEVEL_SUGGESTIONS.map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Points du 1er (max)">
          <Input type="number" inputMode="numeric" min={0} value={Number.isNaN(draft.maxPoints) ? '' : draft.maxPoints} onChange={(e) => onChange({ ...draft, maxPoints: num(e.target.value) })} />
        </Field>
        <Field label="Points du dernier (min)">
          <Input type="number" inputMode="numeric" min={0} value={Number.isNaN(draft.minPoints) ? '' : draft.minPoints} onChange={(e) => onChange({ ...draft, minPoints: num(e.target.value) })} />
        </Field>
      </div>
      <Field label="Coefficient" hint={`Points réellement attribués : ${eff.max} → ${eff.min}`}>
        <Input type="number" inputMode="decimal" step="0.1" min={0.1} value={Number.isNaN(draft.coefficient) ? '' : draft.coefficient} onChange={(e) => onChange({ ...draft, coefficient: num(e.target.value) })} />
      </Field>
      <Field label="Répartition des points entre les places">
        <Segmented<Curve>
          value={draft.curve}
          onChange={(curve) => onChange({ ...draft, curve })}
          options={[
            { value: 'wtt', label: 'Dégressive (WTT)' },
            { value: 'linear', label: 'Linéaire' },
          ]}
        />
      </Field>
      {draft.maxPoints >= draft.minPoints && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Exemple pour 8 joueurs : {Array.from({ length: 8 }, (_, i) => pointsForPlace(i + 1, 8, draft)).join(' · ')}
        </p>
      )}
    </div>
  );
}

export function GroupsPage() {
  const groups = useGroups();
  const players = usePlayers();
  const [editing, setEditing] = useState<{ id?: string; draft: Draft } | null>(null);

  if (!groups) return null;
  const issues = validateScales(groups);
  const overlaps = issues.filter((i) => i.kind === 'overlap');

  const save = async () => {
    if (!editing) return;
    const d = editing.draft;
    if (!d.name.trim()) return toast('Le nom est obligatoire', 'error');
    if (!(d.maxPoints >= d.minPoints) || d.minPoints < 0 || !(d.coefficient > 0)) return toast('Barème invalide', 'error');
    if (editing.id) await updateGroup(editing.id, { ...d, name: d.name.trim() });
    else await addGroup({ ...d, name: d.name.trim() });
    setEditing(null);
  };

  return (
    <>
      <PageHeader
        title="Groupes et niveaux"
        actions={
          <Button size="sm" onClick={() => setEditing({ draft: suggestDraft(groups) })}>
            + Groupe
          </Button>
        }
      />
      <div className="space-y-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">Du plus fort (en haut) au plus faible. Le dernier d’un groupe doit toujours gagner plus de points que le premier du groupe suivant.</p>

        {issues.length > 0 && (
          <Alert tone="red">
            <ul className="list-disc space-y-1 pl-4">
              {issues.map((i, k) => (
                <li key={k}>{i.message}</li>
              ))}
            </ul>
            {overlaps.length > 0 && (
              <Button
                size="sm"
                variant="danger"
                className="mt-3"
                onClick={async () => {
                  const ok = await confirmDialog({
                    title: 'Corriger automatiquement ?',
                    message: 'Les barèmes des groupes plus faibles seront abaissés juste sous le groupe supérieur, en gardant leurs proportions.',
                    confirmLabel: 'Corriger',
                  });
                  if (ok) {
                    await autoFixGroupScales();
                    toast('Barèmes corrigés');
                  }
                }}
              >
                Corriger automatiquement
              </Button>
            )}
          </Alert>
        )}

        {groups.length === 0 && (
          <Empty
            action={
              <div className="flex flex-col gap-2">
                <Button
                  onClick={async () => {
                    for (const p of PRESETS) await addGroup(p);
                    toast('6 groupes créés : ajustez-les si besoin');
                  }}
                >
                  Créer les groupes types
                </Button>
                <Button variant="secondary" onClick={() => setEditing({ draft: suggestDraft(groups) })}>
                  Créer un groupe
                </Button>
              </div>
            }
          >
            Aucun groupe. Créez vos groupes (un groupe = un niveau de tournoi).
          </Empty>
        )}

        {groups.map((g, i) => {
          const eff = effectiveRange(g);
          const count = players?.filter((p) => !p.archived && p.groupIds.includes(g.id)).length ?? 0;
          const bad = issues.some((x) => (x.kind === 'invalid' && x.groupId === g.id) || (x.kind === 'overlap' && (x.strongId === g.id || x.weakId === g.id)));
          return (
            <Card key={g.id} className={bad ? 'border-red-500 dark:border-red-500' : ''}>
              <div className="flex items-start gap-3">
                <div className="flex flex-col gap-1">
                  <Button size="sm" variant="ghost" aria-label={`Monter ${g.name}`} disabled={i === 0} onClick={() => moveGroup(g.id, -1)}>
                    ▲
                  </Button>
                  <Button size="sm" variant="ghost" aria-label={`Descendre ${g.name}`} disabled={i === groups.length - 1} onClick={() => moveGroup(g.id, 1)}>
                    ▼
                  </Button>
                </div>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing({ id: g.id, draft: { ...g } })}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-400">#{i + 1}</span>
                    <span className="text-lg font-bold">{g.name}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {g.levelName && <Badge tone="brand">{g.levelName}</Badge>}
                    <Badge>
                      {eff.max} → {eff.min} pts
                    </Badge>
                    {g.coefficient !== 1 && <Badge tone="blue">coef {g.coefficient}</Badge>}
                    <Badge>{g.curve === 'wtt' ? 'dégressive' : 'linéaire'}</Badge>
                    <Badge tone="green">{count} joueur{count > 1 ? 's' : ''}</Badge>
                  </div>
                </button>
              </div>
            </Card>
          );
        })}
      </div>

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Modifier le groupe' : 'Nouveau groupe'}
        footer={
          <>
            {editing?.id && (
              <Button
                variant="danger"
                onClick={async () => {
                  const ok = await confirmDialog({ title: 'Supprimer ce groupe ?', message: 'Les joueurs seront retirés de ce groupe (ils ne sont pas supprimés).', danger: true, confirmLabel: 'Supprimer' });
                  if (!ok || !editing.id) return;
                  try {
                    await deleteGroup(editing.id);
                    setEditing(null);
                  } catch (e) {
                    toast((e as Error).message, 'error');
                  }
                }}
              >
                Supprimer
              </Button>
            )}
            <Button className="flex-1" onClick={save}>
              Enregistrer
            </Button>
          </>
        }
      >
        {editing && <GroupForm draft={editing.draft} onChange={(draft) => setEditing({ ...editing, draft })} />}
      </Modal>
    </>
  );
}
