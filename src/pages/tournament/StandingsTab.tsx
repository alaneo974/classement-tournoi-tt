import { finalizeTournament, reopenTournament } from '../../data/tournaments';
import { awardPoints } from '../../engine';
import { confirmDialog, toast } from '../../ui/dialogs';
import { Alert, Button, Card } from '../../ui/kit';
import { useT } from './shared';

export function placeLabel(place: number, placeTo: number): string {
  const ord = (p: number) => (p === 1 ? '1er' : `${p}e`);
  return place === placeTo ? ord(place) : `${ord(place)} ex æquo`;
}

export function StandingsTab() {
  const { rec, data, view, level, scale, name } = useT();
  const finished = rec.status === 'finished';
  const rows = finished ? rec.standings ?? [] : view.standings && scale ? awardPoints(view.standings, scale, view, data.withdrawn) : null;

  return (
    <div className="space-y-4">
      {!rows && (
        <Alert tone="blue">
          Classement final disponible quand tous les matchs seront joués ({view.played}/{view.total}).
        </Alert>
      )}
      {view.issues
        .filter((i) => i.level !== 'info')
        .map((i, k) => (
          <Alert key={k} tone={i.level === 'error' ? 'red' : 'amber'}>
            {i.message}
          </Alert>
        ))}
      {finished && (
        <Alert tone="blue">
          Tournoi clôturé, mais toujours modifiable : scores (onglets Poules, Tableau, Matchs), forfaits, et dans ⚙️ le nom, la date, les groupes, le niveau et le coefficient. Les points sont recalculés à chaque correction.
        </Alert>
      )}
      {rows && (
        <Card title={finished ? 'Classement final' : 'Classement final (points à valider)'}>
          <ol className="divide-y divide-slate-200 dark:divide-slate-800">
            {rows.map((r) => (
              <li key={r.playerId} className="flex min-h-12 items-center gap-3 py-2">
                <span className={`w-20 shrink-0 font-extrabold ${r.place <= 3 ? 'text-brand-600 dark:text-brand-400' : ''}`}>{placeLabel(r.place, r.placeTo)}</span>
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {name(r.playerId)}
                  {r.playerId in data.withdrawn && <span className="ml-1 text-xs text-red-500">forfait</span>}
                </span>
                <span className="shrink-0 font-bold tabular-nums">{r.points} pts</span>
              </li>
            ))}
          </ol>
          {!finished && (
            <Button
              size="lg"
              variant="success"
              className="mt-4 w-full"
              onClick={async () => {
                const ok = await confirmDialog({
                  title: 'Clôturer le tournoi ?',
                  message: `Les points seront attribués selon le niveau « ${level?.name ?? '?'} »${rec.coefficient && rec.coefficient !== 1 ? ` (coefficient ${rec.coefficient.toLocaleString('fr-FR')})` : ''} et ajoutés aux classements.`,
                  confirmLabel: 'Clôturer',
                });
                if (!ok) return;
                await finalizeTournament(rec.id);
                toast('Tournoi clôturé, classements mis à jour');
              }}
            >
              Clôturer et attribuer les points
            </Button>
          )}
          {finished && (
            <Button
              variant="ghost"
              className="mt-4 w-full"
              onClick={async () => {
                const ok = await confirmDialog({ title: 'Rouvrir le tournoi ?', message: 'Les points de ce tournoi seront retirés des classements jusqu’à la nouvelle clôture.', danger: true, confirmLabel: 'Rouvrir' });
                if (ok) await reopenTournament(rec.id);
              }}
            >
              Rouvrir (retirer les points des classements)
            </Button>
          )}
        </Card>
      )}
    </div>
  );
}
