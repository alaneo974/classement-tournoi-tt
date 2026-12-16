import type { ReactNode } from 'react';
import { href, useRoute } from './lib/router';

const tabs = [
  { to: '/', label: 'Accueil', icon: '🏠', match: (p: string) => p === '/' },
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
                  <span aria-hidden className="text-xl">{t.icon}</span>
                  {t.label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

export function App() {
  const route = useRoute();
  return (
    <Shell>
      <h1 className="pt-6 text-2xl font-bold">Tournois TT</h1>
      <p className="mt-2 text-slate-500">Page « {route.path} » en construction.</p>
    </Shell>
  );
}
