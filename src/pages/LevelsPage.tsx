import { useState } from 'react';
import { useLevels } from '../data/hooks';
import { addLevel, deleteLevel, moveLevel, restoreDefaultLevels, updateLevel } from '../data/repo';
import { DEFAULT_LEVELS, type TournamentLevel } from '../domain/types';
import { pointsForPlace, type Curve } from '../engine/points';
import { confirmDialog, toast } from '../ui/dialogs';
import { Badge, Button, Card, Empty, Fab, Field, Input, Modal, PageHeader, Segmented } from '../ui/kit';

type Draft = Omit<TournamentLevel, 'id' | 'order'>;

const CURVE_LABEL: Record<Curve, string> = { wtt: 'Dégressif WTT', linear: 'Dégressif linéaire' };
const example = (d: Draft, n = 8) => Array.from({ length: n }, (_, i) => pointsForPlace(i + 1, n, { ...d, coefficient: 1 })).join(' · ');
const valid = (d: Draft) => Number.isFinite(d.maxPoints) && Number.isFinite(d.minPoints) && d.minPoints >= 0 && d.maxPoints >= d.minPoints;

function LevelForm({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  const num = (v: string) => (v === '' ? NaN : Number(v.replace(',', '.')));
  return (
    <div className="space-y-4">
      <Field label="Nom du niveau">
        <Input value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} placeholder="ex. Tournoi interne" autoFocus />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Points maximum" hint="Gagnés par le vainqueur">
          <Input type="number" inputMode="numeric" min={0} value={Number.isNaN(draft.maxPoints) ? '' : draft.maxPoints} onChange={(e) => onChange({ ...draft, maxPoints: num(e.target.value) })} />
        </Field>
        <Field label="Points minimum" hint="Gagnés par le dernier">
          <Input type="number" inputMode="numeric" min={0} value={Number.isNaN(draft.minPoints) ? '' : draft.minPoints} onChange={(e) => onChange({ ...draft, minPoints: num(e.target.value) })} />
        </Field>
      </div>
      <Field label="Répartition des points entre les places">
        <Segmented<Curve>
          value={draft.curve}
          onChange={(curve) => onChange({ ...draft, curve })}
          options={[
            { value: 'wtt', label: CURVE_LABEL.wtt },
            { value: 'linear', label: CURVE_LABEL.linear },
          ]}
        />
      </Field>
      {valid(draft) ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">Exemple pour 8 joueurs (coefficient 1) : {example(draft)}</p>
      ) : (
        <p className="text-xs text-red-600">Le minimum doit être positif et ne pas dépasser le maximum.</p>
      )}
      <p className="text-xs text-slate-500 dark:text-slate-400">Le coefficient se choisit à la création de chaque tournoi : il multiplie ces points.</p>
    </div>
  );
}

export function LevelsPage() {
  const levels = useLevels();
  const [editing, setEditing] = useState<{ id?: string; draft: Draft } | null>(null);
  if (!levels) return null;
  const missing = DEFAULT_LEVELS.filter((d) => !levels.some((l) => l.name.toLowerCase() === d.name.toLowerCase()));

  const save = async () => {
    if (!editing) return;
    const d = { ...editing.draft, name: editing.draft.name.trim() };
    if (!d.name) return toast('Le nom est obligatoire', 'error');
    if (!valid(d)) return toast('Barème invalide', 'error');
    if (editing.id) await updateLevel(editing.id, d);
    else await addLevel(d);
    toast(editing.id ? 'Niveau modifié' : 'Niveau créé');
    setEditing(null);
  };

  const restore = async () => {
    const n = await restoreDefaultLevels();
    toast(n ? `${n} niveau${n > 1 ? 'x' : ''} WTT ajouté${n > 1 ? 's' : ''}` : 'Rien à ajouter');
  };

  return (
    <>
      <PageHeader title="Niveaux de tournoi" />
      <div className="space-y-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Façon WTT, du plus haut au plus bas. Le niveau fixe les points gagnés : le maximum pour le vainqueur, le minimum pour le dernier.
        </p>

        {levels.length === 0 && (
          <Empty
            action={
              <div className="flex flex-col gap-2">
                <Button onClick={restore}>Créer les 5 niveaux WTT</Button>
                <Button variant="secondary" onClick={() => setEditing({ draft: { name: '', maxPoints: 100, minPoints: 10, curve: 'wtt' } })}>
                  Créer un niveau personnalisé
                </Button>
              </div>
            }
          >
            Aucun niveau de tournoi.
          </Empty>
        )}

        {levels.map((l, i) => (
          <Card key={l.id}>
            <div className="flex items-start gap-3">
              <div className="flex flex-col gap-1">
                <Button size="sm" variant="ghost" aria-label={`Monter ${l.name}`} disabled={i === 0} onClick={() => moveLevel(l.id, -1)}>
                  ▲
                </Button>
                <Button size="sm" variant="ghost" aria-label={`Descendre ${l.name}`} disabled={i === levels.length - 1} onClick={() => moveLevel(l.id, 1)}>
                  ▼
                </Button>
              </div>
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing({ id: l.id, draft: { name: l.name, maxPoints: l.maxPoints, minPoints: l.minPoints, curve: l.curve } })}>
                <span className="text-lg font-bold">{l.name}</span>
                <div className="mt-1 flex flex-wrap gap-2">
                  <Badge tone="brand">
                    {l.maxPoints} → {l.minPoints} pts
                  </Badge>
                  <Badge>{CURVE_LABEL[l.curve]}</Badge>
                  {!DEFAULT_LEVELS.some((d) => d.name.toLowerCase() === l.name.toLowerCase()) && <Badge tone="blue">personnalisé</Badge>}
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">8 joueurs : {example(l)}</p>
              </button>
            </div>
          </Card>
        ))}

        {levels.length > 0 && missing.length > 0 && (
          <Button variant="secondary" className="w-full" onClick={restore}>
            Rétablir les niveaux WTT manquants ({missing.map((m) => m.name).join(', ')})
          </Button>
        )}
      </div>

      {levels.length > 0 && <Fab onClick={() => setEditing({ draft: { name: '', maxPoints: 100, minPoints: 10, curve: 'wtt' } })}>+ Niveau</Fab>}

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Modifier le niveau' : 'Nouveau niveau personnalisé'}
        footer={
          <>
            {editing?.id && (
              <Button
                variant="danger"
                onClick={async () => {
                  const ok = await confirmDialog({ title: 'Supprimer ce niveau ?', message: 'Impossible si des tournois l’utilisent.', danger: true, confirmLabel: 'Supprimer' });
                  if (!ok || !editing.id) return;
                  try {
                    await deleteLevel(editing.id);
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
        {editing && (
          <>
            {editing.id && <p className="mb-3 text-xs text-slate-500">Les tournois déjà clôturés gardent leurs points ; les autres utiliseront le nouveau barème.</p>}
            <LevelForm draft={editing.draft} onChange={(draft) => setEditing({ ...editing, draft })} />
          </>
        )}
      </Modal>
    </>
  );
}
