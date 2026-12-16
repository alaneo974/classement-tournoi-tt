import { useState } from 'react';
import { useClub, useSeasons, useTournaments } from '../data/hooks';
import { createSeason, seasonLabel } from '../data/repo';
import { confirmDialog, toast } from '../ui/dialogs';
import { Badge, Button, Card, Checkbox, Field, Input, Modal, PageHeader } from '../ui/kit';

export function SeasonsPage() {
  const club = useClub();
  const seasons = useSeasons();
  const tournaments = useTournaments() ?? [];
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [reset, setReset] = useState(false);
  if (!club || !seasons) return null;
  return (
    <>
      <PageHeader title="Saisons" back="/" actions={<Button size="sm" onClick={() => { setName(`Saison ${seasonLabel(new Date())}`); setOpen(true); }}>+ Saison</Button>} />
      <div className="space-y-3">
        {seasons.map((s) => {
          const count = tournaments.filter((t) => t.seasonId === s.id).length;
          return (
            <Card key={s.id}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-lg font-bold">{s.name}</p>
                  <p className="text-sm text-slate-500">
                    Depuis le {new Date(s.startDate).toLocaleDateString('fr-FR')}
                    {s.endDate ? ` jusqu’au ${new Date(s.endDate).toLocaleDateString('fr-FR')}` : ''} · {count} tournoi(s)
                  </p>
                  <p className="text-xs text-slate-500">{s.carryOverFromId ? 'Points reportés de la saison précédente' : 'Points remis à zéro au départ'}</p>
                </div>
                {s.id === club.currentSeasonId ? <Badge tone="green">En cours</Badge> : <Badge>Archivée</Badge>}
              </div>
            </Card>
          );
        })}
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Nouvelle saison"
        footer={
          <Button
            className="flex-1"
            disabled={!name.trim()}
            onClick={async () => {
              const ok = await confirmDialog({
                title: 'Démarrer une nouvelle saison ?',
                message: reset ? 'La saison actuelle sera archivée (toujours consultable) et les points repartiront de zéro.' : 'La saison actuelle sera archivée (toujours consultable) ; les points sont reportés dans la nouvelle saison.',
                confirmLabel: 'Démarrer',
              });
              if (!ok) return;
              await createSeason(name, reset);
              toast('Nouvelle saison démarrée');
              setOpen(false);
            }}
          >
            Démarrer la saison
          </Button>
        }
      >
        <div className="space-y-4">
          <Field label="Nom de la saison">
            <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </Field>
          <Checkbox label="Remettre les points à zéro" description="Sinon, les points de la saison actuelle sont reportés." checked={reset} onChange={setReset} />
        </div>
      </Modal>
    </>
  );
}
