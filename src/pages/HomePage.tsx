import { useState } from 'react';
import { useClub, useGroups, usePlayers, useSeasons, useTournaments } from '../data/hooks';
import { createClub, updateClub } from '../data/repo';
import { href } from '../lib/router';
import { Button, Card, Field, Input, LinkButton, PageHeader } from '../ui/kit';
import { toast } from '../ui/dialogs';

function CreateClub() {
  const [name, setName] = useState('');
  return (
    <div className="pt-10">
      <div className="mb-8 text-center">
        <img src={`${import.meta.env.BASE_URL}pwa-192.png`} alt="" className="mx-auto size-24 rounded-3xl" />
        <h1 className="mt-4 text-3xl font-extrabold">Tournois TT</h1>
        <p className="mt-2 text-slate-500 dark:text-slate-400">Tournois et classement de votre club de tennis de table, même sans connexion.</p>
      </div>
      <Card title="Créer mon club">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return;
            await createClub(name);
            toast('Club créé');
          }}
        >
          <Field label="Nom du club">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ex. TT Saint-Denis" autoFocus required />
          </Field>
          <Button type="submit" className="w-full" size="lg" disabled={!name.trim()}>
            Créer le club
          </Button>
        </form>
      </Card>
      <p className="mt-6 text-center text-sm text-slate-500">
        Vous avez une sauvegarde ? <a className="font-semibold text-brand-600 underline dark:text-brand-400" href={href('/reglages')}>Restaurer</a>
      </p>
    </div>
  );
}

export function HomePage() {
  const club = useClub();
  const groups = useGroups();
  const players = usePlayers();
  const seasons = useSeasons();
  const tournaments = useTournaments();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');

  if (club === undefined) return null;
  if (club === null) return <CreateClub />;

  const season = seasons?.find((s) => s.id === club.currentSeasonId);
  const running = tournaments?.filter((t) => t.status !== 'finished') ?? [];
  const activePlayers = players?.filter((p) => !p.archived) ?? [];

  return (
    <>
      <PageHeader
        title={club.name}
        actions={
          <a href={href('/reglages')} aria-label="Réglages" className="flex size-11 items-center justify-center rounded-full text-xl hover:bg-slate-200 dark:hover:bg-slate-800">
            ⚙️
          </a>
        }
      />
      <div className="space-y-4">
        {editing ? (
          <Card title="Renommer le club">
            <form
              className="flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (name.trim()) await updateClub({ name: name.trim() });
                setEditing(false);
              }}
            >
              <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
              <Button type="submit">OK</Button>
            </form>
          </Card>
        ) : null}

        <div className="grid grid-cols-3 gap-3">
          <Stat label="Groupes" value={groups?.length ?? 0} to="/groupes" />
          <Stat label="Joueurs" value={activePlayers.length} to="/joueurs" />
          <Stat label="Tournois" value={tournaments?.length ?? 0} to="/tournois" />
        </div>

        <Card title="Saison en cours" actions={<LinkButton to="/saisons" className="min-h-10 text-sm">Saisons</LinkButton>}>
          <p className="text-lg font-semibold">{season?.name ?? '—'}</p>
          {season?.pointsResetAt ? (
            <p className="text-sm text-slate-500">Points remis à zéro le {new Date(season.pointsResetAt).toLocaleDateString('fr-FR')}</p>
          ) : (
            season?.carryOverFromId && <p className="text-sm text-slate-500">Points reportés de la saison précédente</p>
          )}
        </Card>

        {running.length > 0 && (
          <Card title="Tournois en cours">
            <ul className="space-y-2">
              {running.map((t) => (
                <li key={t.id}>
                  <a href={href(`/tournois/${t.id}`)} className="flex min-h-14 items-center justify-between rounded-xl bg-slate-100 px-4 font-semibold dark:bg-slate-800">
                    {t.name}
                    <span aria-hidden>›</span>
                  </a>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <div className="grid gap-3">
          {groups && groups.length === 0 ? (
            <LinkButton to="/groupes" variant="primary" className="min-h-14 text-lg">
              Étape 1 : créer les groupes
            </LinkButton>
          ) : activePlayers.length === 0 ? (
            <LinkButton to="/joueurs" variant="primary" className="min-h-14 text-lg">
              Étape 2 : ajouter des joueurs
            </LinkButton>
          ) : (
            <LinkButton to="/tournois/nouveau" variant="primary" className="min-h-14 text-lg">
              + Nouveau tournoi
            </LinkButton>
          )}
          <Button
            variant="ghost"
            onClick={() => {
              setName(club.name);
              setEditing(true);
            }}
          >
            Renommer le club
          </Button>
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, to }: { label: string; value: number; to: string }) {
  return (
    <a href={href(to)} className="rounded-2xl border border-slate-200 bg-white p-3 text-center dark:border-slate-800 dark:bg-slate-900">
      <div className="text-3xl font-extrabold">{value}</div>
      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</div>
    </a>
  );
}
