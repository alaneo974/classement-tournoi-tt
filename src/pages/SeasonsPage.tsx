import { useState } from 'react';
import { useClub, usePlayers, useSeasons, useTournaments } from '../data/hooks';
import { createSeason, nextSeasonName, resetSeason, resetSeasonPoints } from '../data/repo';
import { countsForSeason } from '../domain/rankings';
import type { Season } from '../domain/types';
import { confirmDialog, toast } from '../ui/dialogs';
import { Alert, Badge, Button, Card, Checkbox, Fab, Field, Input, Modal, PageHeader } from '../ui/kit';

const fmt = (iso: string) => new Date(iso).toLocaleDateString('fr-FR');

function seasonNote(s: Season): string {
  if (s.pointsResetAt) return `Points remis à zéro le ${fmt(s.pointsResetAt)}`;
  return s.carryOverFromId ? 'Points reportés de la saison précédente' : 'Points remis à zéro au départ';
}

export function SeasonsPage() {
  const club = useClub();
  const seasons = useSeasons();
  const tournaments = useTournaments() ?? [];
  const players = usePlayers() ?? [];
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [reset, setReset] = useState(true);
  if (!club || !seasons) return null;

  const current = seasons.find((s) => s.id === club.currentSeasonId);
  const activePlayers = players.filter((p) => !p.archived).length;

  const openNext = () => {
    setName(nextSeasonName(current?.name));
    setReset(true);
    setOpen(true);
  };

  const onResetPoints = async (s: Season) => {
    const ok = await confirmDialog({
      title: 'Remettre les points à zéro ?',
      message: `Tous les joueurs repartent de 0 point pour « ${s.name} ». Les tournois déjà joués restent consultables mais ne comptent plus au classement.`,
      danger: true,
      confirmLabel: 'Remettre à zéro',
    });
    if (!ok) return;
    await resetSeasonPoints(s.id);
    toast('Points remis à zéro');
  };

  const onResetSeason = async (s: Season, count: number) => {
    const ok = await confirmDialog({
      title: 'Réinitialiser la saison ?',
      message: `Les ${count} tournoi(s) de « ${s.name} » et leurs résultats seront supprimés définitivement, et les points repartiront de zéro. Les joueurs et les groupes sont conservés.`,
      danger: true,
      confirmLabel: 'Réinitialiser',
    });
    if (!ok) return;
    const n = await resetSeason(s.id);
    toast(`Saison réinitialisée (${n} tournoi(s) supprimé(s))`);
  };

  return (
    <>
      <PageHeader title="Saisons" back="/" />
      <div className="space-y-3">
        {seasons.map((s) => {
          const own = tournaments.filter((t) => t.seasonId === s.id);
          const counted = own.filter((t) => t.status === 'finished' && countsForSeason(t, seasons)).length;
          const isCurrent = s.id === club.currentSeasonId;
          return (
            <Card key={s.id}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-lg font-bold">{s.name}</p>
                  <p className="text-sm text-slate-500">
                    Depuis le {fmt(s.startDate)}
                    {s.endDate ? ` jusqu’au ${fmt(s.endDate)}` : ''} · {own.length} tournoi(s)
                  </p>
                  <p className="text-xs text-slate-500">{seasonNote(s)}</p>
                </div>
                {isCurrent ? <Badge tone="green">En cours</Badge> : <Badge>Archivée</Badge>}
              </div>
              {isCurrent && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button size="sm" variant="secondary" disabled={counted === 0 && !s.carryOverFromId} onClick={() => onResetPoints(s)}>
                    Remettre les points à zéro
                  </Button>
                  <Button size="sm" variant="danger" disabled={own.length === 0 && !s.pointsResetAt && !s.carryOverFromId} onClick={() => onResetSeason(s, own.length)}>
                    Réinitialiser la saison
                  </Button>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <Fab onClick={openNext}>Saison suivante ›</Fab>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Passer à la saison suivante"
        footer={
          <Button
            className="flex-1"
            disabled={!name.trim()}
            onClick={async () => {
              const ok = await confirmDialog({
                title: `Démarrer « ${name.trim()} » ?`,
                message: `${current ? `« ${current.name} » sera archivée (toujours consultable). ` : ''}${reset ? 'Les points repartiront de zéro.' : 'Les points sont reportés dans la nouvelle saison.'} Les joueurs et les groupes sont conservés.`,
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
          <Alert tone="blue">
            Les {activePlayers} joueur(s) et leurs groupes sont conservés pour la nouvelle saison.
          </Alert>
        </div>
      </Modal>
    </>
  );
}
