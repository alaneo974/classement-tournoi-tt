import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { checkBackup, downloadJson, exportBackup, restoreBackup, type Backup } from '../data/backup';
import { buildSnapshot } from '../domain/snapshot';
import { getThemePref, setThemePref, type ThemePref } from '../lib/theme';
import { href, navigate } from '../lib/router';
import { getGistSettings, gistProvider, publicUrl, setGistSettings } from '../publish';
import { confirmDialog, toast } from '../ui/dialogs';
import { Alert, Button, Card, Field, Input, PageHeader, Segmented } from '../ui/kit';

const LAST_QUERY = 'tt-publish-last';

function PublishCard() {
  const [settings, setSettings] = useState(getGistSettings);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState(() => localStorage.getItem(LAST_QUERY) ?? '');
  const [qr, setQr] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const url = query ? publicUrl(query) : '';

  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
    };
  }, []);
  useEffect(() => {
    if (url) QRCode.toDataURL(url, { width: 512, margin: 1 }).then(setQr, () => setQr(''));
  }, [url]);

  const publish = async () => {
    setBusy(true);
    try {
      setGistSettings(settings);
      const snap = buildSnapshot(await exportBackup());
      const r = await gistProvider.publish(snap);
      localStorage.setItem(LAST_QUERY, r.query);
      setQuery(r.query);
      setSettings(getGistSettings());
      toast('Classements publiés');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Publication pour les joueurs">
      <div className="space-y-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Met en ligne un instantané (classements, tournois, fiches joueurs) consultable sans compte via un lien ou un QR code. L’administration reste 100 % hors ligne ; republiez après chaque tournoi.
        </p>
        <details className="rounded-xl bg-slate-100 p-3 text-sm dark:bg-slate-800">
          <summary className="cursor-pointer font-semibold">Configurer (une seule fois)</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>
              Sur github.com : <em>Settings → Developer settings → Personal access tokens → Tokens (classic)</em>, créez un jeton avec uniquement le droit <strong>gist</strong>.
            </li>
            <li>Collez-le ci-dessous : il reste enregistré sur cet appareil uniquement.</li>
          </ol>
        </details>
        <Field label="Jeton GitHub (droit « gist »)">
          <Input type="password" autoComplete="off" value={settings.token} onChange={(e) => setSettings({ ...settings, token: e.target.value.trim() })} placeholder="ghp_…" />
        </Field>
        {!online && <Alert>Hors ligne : la publication sera possible une fois connecté.</Alert>}
        <Button className="w-full" size="lg" disabled={!settings.token || busy || !online} onClick={publish}>
          {busy ? 'Publication…' : query ? 'Mettre à jour la publication' : 'Publier'}
        </Button>
        {url && (
          <div className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
            {qr && <img src={qr} alt="QR code du lien public" className="mx-auto size-56 rounded-lg bg-white p-2" />}
            <p className="break-all text-center text-xs">{url}</p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                onClick={async () => {
                  await navigator.clipboard?.writeText(url);
                  toast('Lien copié');
                }}
              >
                Copier le lien
              </Button>
              <Button
                variant="secondary"
                onClick={async () => {
                  if (navigator.share) await navigator.share({ title: 'Classements du club', url }).catch(() => undefined);
                  else window.open(url, '_blank');
                }}
              >
                Partager
              </Button>
            </div>
          </div>
        )}
        <a className="block text-center text-sm font-semibold text-brand-600 underline dark:text-brand-400" href={href('/public?local=1')}>
          Aperçu de la vue joueurs (données locales)
        </a>
      </div>
    </Card>
  );
}

export function SettingsPage() {
  const [theme, setTheme] = useState<ThemePref>(getThemePref);
  return (
    <>
      <PageHeader title="Réglages" back="/" />
      <div className="space-y-4">
        <Card title="Affichage">
          <Segmented<ThemePref>
            value={theme}
            onChange={(t) => {
              setTheme(t);
              setThemePref(t);
            }}
            options={[
              { value: 'dark', label: 'Sombre' },
              { value: 'light', label: 'Clair' },
              { value: 'system', label: 'Système' },
            ]}
          />
        </Card>

        <Card title="Sauvegarde et restauration">
          <div className="space-y-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">Les données sont stockées sur cet appareil uniquement. Sauvegardez régulièrement (fichier JSON à conserver en lieu sûr).</p>
            <Button
              className="w-full"
              onClick={async () => {
                const b = await exportBackup();
                downloadJson(`tournois-tt-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`, b);
                toast('Sauvegarde téléchargée');
              }}
            >
              Télécharger une sauvegarde
            </Button>
            <label className="flex min-h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-slate-200 font-semibold dark:bg-slate-800">
              Restaurer une sauvegarde…
              <input
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  let data: unknown;
                  try {
                    data = JSON.parse(await f.text());
                  } catch {
                    return toast('Fichier illisible', 'error');
                  }
                  const err = checkBackup(data);
                  if (err) return toast(err, 'error');
                  const b = data as Backup;
                  const ok = await confirmDialog({
                    title: 'Restaurer cette sauvegarde ?',
                    message: `Sauvegarde du ${new Date(b.exportedAt).toLocaleString('fr-FR')} (${b.club?.name ?? 'club'} · ${b.players.length} joueurs · ${b.tournaments.length} tournois). Toutes les données actuelles de cet appareil seront remplacées.`,
                    danger: true,
                    confirmLabel: 'Remplacer mes données',
                  });
                  if (!ok) return;
                  await restoreBackup(b);
                  toast('Données restaurées');
                  navigate('/');
                }}
              />
            </label>
          </div>
        </Card>

        <PublishCard />

        <Card title="À propos">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Tournois TT v{__APP_VERSION__} · application installable, fonctionne hors ligne. Sur Android : menu du navigateur → « Installer l’application » / « Ajouter à l’écran d’accueil ».
          </p>
        </Card>
      </div>
    </>
  );
}
