import type { ReactNode } from 'react';
import { href, useRoute } from './lib/router';
import { DialogHost } from './ui/dialogs';
import { Empty } from './ui/kit';
import { HomePage } from './pages/HomePage';
import { GroupsPage } from './pages/GroupsPage';
import { PlayersPage } from './pages/PlayersPage';
import { PlayerPage } from './pages/PlayerPage';
import { TournamentsPage } from './pages/TournamentsPage';
import { RankingsPage } from './pages/RankingsPage';
import { SeasonsPage } from './pages/SeasonsPage';
import { SettingsPage } from './pages/SettingsPage';
import { PublicPage } from './pages/PublicPage';
import { PrintPage } from './pages/PrintPage';
import { NewTournamentPage } from './pages/NewTournamentPage';
import { TournamentPage } from './pages/tournament/TournamentPage';

const tabs = [
  { to: '/', label: 'Accueil', icon: '🏠', match: (p: string) => p === '/' || p.startsWith('/saisons') || p.startsWith('/reglages') },
  { to: '/groupes', label: 'Groupes', icon: '🗂️', match: (p: string) => p.startsWith('/groupes') },
  { to: '/joueurs', label: 'Joueurs', icon: '👥', match: (p: string) => p.startsWith('/joueurs') },
  { to: '/tournois', label: 'Tournois', icon: '🏓', match: (p: string) => p.startsWith('/tournois') },
  { to: '/classements', label: 'Classements', icon: '🏆', match: (p: string) => p.startsWith('/classements') },
];

function Shell({ children }: { children: ReactNode }) {
  const { path } = useRoute();
  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col">
      <main className="flex-1 px-4 pb-28">{children}</main>
      <nav aria-label="Navigation principale" className="no-print safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
        <ul className="mx-auto grid max-w-3xl grid-cols-5">
          {tabs.map((t) => {
            const active = t.match(path);
            return (
              <li key={t.to}>
                <a
                  href={href(t.to)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                    active ? 'text-brand-600 dark:text-brand-400' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <span aria-hidden className="text-xl">
                    {t.icon}
                  </span>
                  {t.label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <DialogHost />
    </div>
  );
}

function Router() {
  const { segments } = useRoute();
  const [s0, s1] = segments;
  switch (s0) {
    case undefined:
      return <HomePage />;
    case 'groupes':
      return <GroupsPage />;
    case 'joueurs':
      return s1 ? <PlayerPage id={s1} /> : <PlayersPage />;
    case 'classements':
      return <RankingsPage />;
    case 'saisons':
      return <SeasonsPage />;
    case 'reglages':
      return <SettingsPage />;
    case 'tournois':
      return s1 === 'nouveau' ? <NewTournamentPage /> : s1 ? <TournamentPage id={s1} /> : <TournamentsPage />;
    default:
      return (
        <div className="pt-6">
          <Empty>Page introuvable.</Empty>
        </div>
      );
  }
}

export function App() {
  const { segments } = useRoute();
  // vues sans navigation d'administration : consultation publique et impression
  if (segments[0] === 'public')
    return (
      <>
        <PublicPage />
        <DialogHost />
      </>
    );
  if (segments[0] === 'imprimer') return <PrintPage />;
  return (
    <Shell>
      <Router />
    </Shell>
  );
}
