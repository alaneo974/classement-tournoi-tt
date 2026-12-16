import { useGroups, useTournaments } from '../data/hooks';
import type { TournamentRecord } from '../domain/tournament';
import { computeView, type TournamentData } from '../engine';
import { href } from '../lib/router';
import { Badge, Empty, LinkButton, PageHeader } from '../ui/kit';

export function formatDate(d: string) {
  return new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function TournamentRow({ t, groupName }: { t: TournamentRecord; groupName: string }) {
  const data = t.data as TournamentData;
  const view = t.status === 'finished' ? null : computeView(data);
  return (
    <li>
      <a href={href(`/tournois/${t.id}`)} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{t.name}</span>
          <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            {formatDate(t.date)} · {groupName} · {data.entrants.length} joueurs
          </span>
        </span>
        {t.status === 'finished' ? (
          <Badge tone="green">Terminé</Badge>
        ) : t.status === 'running' ? (
          <Badge tone="amber">
            {view!.played}/{view!.total}
          </Badge>
        ) : (
          <Badge tone="blue">Tirage</Badge>
        )}
      </a>
    </li>
  );
}

export function TournamentsPage() {
  const tournaments = useTournaments();
  const groups = useGroups() ?? [];
  if (!tournaments) return null;
  const gname = (id: string) => groups.find((g) => g.id === id)?.name ?? '?';
  const open = tournaments.filter((t) => t.status !== 'finished');
  const done = tournaments.filter((t) => t.status === 'finished');
  const list = (items: TournamentRecord[]) => (
    <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
      {items.map((t) => (
        <TournamentRow key={t.id} t={t} groupName={gname(t.groupId)} />
      ))}
    </ul>
  );
  return (
    <>
      <PageHeader title="Tournois" actions={<LinkButton to="/tournois/nouveau" variant="primary" className="min-h-10 text-sm">+ Tournoi</LinkButton>} />
      <div className="space-y-5">
        {tournaments.length === 0 && <Empty action={<LinkButton to="/tournois/nouveau" variant="primary">Créer un tournoi</LinkButton>}>Aucun tournoi pour l’instant.</Empty>}
        {open.length > 0 && (
          <section>
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">En cours</h2>
            {list(open)}
          </section>
        )}
        {done.length > 0 && (
          <section>
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">Terminés</h2>
            {list(done)}
          </section>
        )}
      </div>
    </>
  );
}
