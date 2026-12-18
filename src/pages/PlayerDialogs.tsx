import { useState } from 'react';
import { useGroups, usePlayers, useTournaments } from '../data/hooks';
import { addPlayer, changePlayerGroup, deletePlayer, importPlayers, mergePlayers, renamePlayers, updatePlayer, type GroupChangeMode } from '../data/repo';
import { parsePlayersCsv, type CsvResult } from '../domain/csv';
import { findSamePlayer, identityKey, playerName, type Player } from '../domain/types';
import { confirmDialog, toast } from '../ui/dialogs';
import { Alert, Button, Checkbox, Field, Input, Modal, Segmented, Select } from '../ui/kit';

export function PlayerEditor({ player, open, onClose, defaultGroupId }: { player?: Player; open: boolean; onClose: () => void; defaultGroupId?: string }) {
  const groups = useGroups() ?? [];
  const allPlayers = usePlayers() ?? [];
  const [form, setForm] = useState(() => ({
    firstName: player?.firstName ?? '',
    lastName: player?.lastName ?? '',
    licence: player?.licence ?? '',
    groupIds: player?.groupIds ?? (defaultGroupId ? [defaultGroupId] : []),
  }));
  const save = async () => {
    if (!form.firstName.trim() && !form.lastName.trim()) return toast('Indiquez au moins un nom', 'error');
    const data = { firstName: form.firstName.trim(), lastName: form.lastName.trim(), licence: form.licence.trim() || undefined, groupIds: form.groupIds };
    if (player) await updatePlayer(player.id, data);
    else await addPlayer(data);
    toast(player ? 'Joueur modifié' : 'Joueur ajouté');
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={player ? 'Modifier le joueur' : 'Nouveau joueur'}
      footer={
        <>
          {player && (
            <Button
              variant="danger"
              onClick={async () => {
                const ok = await confirmDialog({
                  title: `Supprimer ${playerName(player)} ?`,
                  message: 'S’il a déjà joué des tournois, il est archivé pour conserver l’historique.',
                  danger: true,
                  confirmLabel: 'Supprimer',
                });
                if (ok) {
                  await deletePlayer(player.id);
                  onClose();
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
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Prénom">
          <Input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} autoFocus autoCapitalize="words" />
        </Field>
        <Field label="Nom" hint={<DuplicateHint players={allPlayers} firstName={form.firstName} lastName={form.lastName} exceptId={player?.id} />}>
          <Input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} autoCapitalize="words" />
        </Field>
        <Field label="N° de licence (facultatif)">
          <Input value={form.licence} onChange={(e) => setForm({ ...form, licence: e.target.value })} inputMode="numeric" />
        </Field>
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-300">Groupes</legend>
          {groups.map((g) => (
            <Checkbox
              key={g.id}
              label={g.name}
              checked={form.groupIds.includes(g.id)}
              onChange={(v) => setForm({ ...form, groupIds: v ? [...form.groupIds, g.id] : form.groupIds.filter((x) => x !== g.id) })}
            />
          ))}
        </fieldset>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

/** Action manuelle « Changer de groupe / monter d'un groupe », avec confirmation. */
export function ChangeGroupDialog({ player, open, onClose }: { player: Player; open: boolean; onClose: () => void }) {
  const groups = useGroups() ?? [];
  const current = groups.filter((g) => player.groupIds.includes(g.id));
  const [mode, setMode] = useState<GroupChangeMode>('move');
  const [from, setFrom] = useState(current[0]?.id ?? '');
  const [to, setTo] = useState(() => {
    const idx = groups.findIndex((g) => g.id === current[0]?.id);
    const up = idx > 0 ? groups[idx - 1] : groups.find((g) => !player.groupIds.includes(g.id));
    return up?.id ?? '';
  });
  const name = (id: string) => groups.find((g) => g.id === id)?.name ?? '?';
  const apply = async () => {
    const msg =
      mode === 'move' ? `Déplacer ${playerName(player)} de « ${name(from)} » vers « ${name(to)} » ?` : mode === 'add' ? `Ajouter ${playerName(player)} au groupe « ${name(to)} » ?` : `Retirer ${playerName(player)} du groupe « ${name(from)} » ?`;
    if (!(await confirmDialog({ title: 'Changer de groupe', message: msg + ' Les points déjà acquis sont conservés.' }))) return;
    await changePlayerGroup(player.id, mode, from, to);
    toast('Groupe mis à jour');
    onClose();
  };
  const disabled = (mode !== 'add' && !from) || (mode !== 'remove' && (!to || player.groupIds.includes(to)));
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Changer de groupe"
      footer={
        <Button className="flex-1" onClick={apply} disabled={disabled}>
          Valider
        </Button>
      }
    >
      <div className="space-y-4">
        <Segmented<GroupChangeMode>
          value={mode}
          onChange={setMode}
          options={[
            { value: 'move', label: 'Déplacer' },
            { value: 'add', label: 'Ajouter' },
            { value: 'remove', label: 'Retirer' },
          ]}
        />
        {mode !== 'add' && (
          <Field label="Groupe actuel">
            <Select value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">—</option>
              {current.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {mode !== 'remove' && (
          <Field label="Nouveau groupe">
            <Select value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">—</option>
              {groups
                .filter((g) => !player.groupIds.includes(g.id))
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
            </Select>
          </Field>
        )}
      </div>
    </Modal>
  );
}

export function ImportCsvDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const groups = useGroups() ?? [];
  const [text, setText] = useState('');
  const [result, setResult] = useState<CsvResult | null>(null);
  const parse = (t: string) => {
    setText(t);
    setResult(t.trim() ? parsePlayersCsv(t, groups) : null);
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Importer des joueurs (CSV)"
      footer={
        <Button
          className="flex-1"
          disabled={!result?.rows.length}
          onClick={async () => {
            if (!result) return;
            const r = await importPlayers(result.rows);
            toast(`${r.added} ajouté(s), ${r.updated} mis à jour`);
            setText('');
            setResult(null);
            onClose();
          }}
        >
          Importer {result?.rows.length ?? 0} joueur(s)
        </Button>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Colonnes : <code>Nom;Prénom;Groupes;Licence</code> (en-tête facultatif). Plusieurs groupes séparés par <code>|</code>. Les joueurs déjà présents (même nom et prénom) sont complétés.
        </p>
        <input
          type="file"
          accept=".csv,text/csv,text/plain"
          className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-xl file:border-0 file:bg-slate-200 file:px-4 file:font-semibold dark:file:bg-slate-800 dark:file:text-slate-100"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) parse(await f.text());
          }}
        />
        <textarea
          className="min-h-40 w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
          placeholder={'Nom;Prénom;Groupes\nDupont;Jean;Adultes compétiteurs'}
          value={text}
          onChange={(e) => parse(e.target.value)}
        />
        {result && result.errors.length > 0 && (
          <Alert tone="amber">
            <ul className="list-disc pl-4">
              {result.errors.slice(0, 10).map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </Alert>
        )}
        {result && result.rows.length > 0 && (
          <p className="text-sm">
            Aperçu : {result.rows.slice(0, 5).map((r) => `${r.firstName} ${r.lastName}`).join(', ')}
            {result.rows.length > 5 ? '…' : ''}
          </p>
        )}
      </div>
    </Modal>
  );
}

/** Avertit si un joueur porte déjà ces prénom et nom. */
function DuplicateHint({ players, firstName, lastName, exceptId }: { players: Player[]; firstName: string; lastName: string; exceptId?: string }) {
  const twin = findSamePlayer(players, { firstName, lastName }, exceptId);
  if (!twin) return null;
  return <span className="font-semibold text-red-600 dark:text-red-400">⚠ Ce joueur existe déjà : {playerName(twin)}.</span>;
}

type DupMode = 'merge' | 'rename';

/** Résolution d'un doublon (joueurs aux mêmes prénom et nom) : fusion en un seul joueur, ou noms différents. */
export function DuplicateDialog({ players, allPlayers, onClose }: { players: Player[]; allPlayers: Player[]; onClose: () => void }) {
  const groups = useGroups() ?? [];
  const tournaments = useTournaments() ?? [];
  const [mode, setMode] = useState<DupMode>('merge');
  const [keepId, setKeepId] = useState(players[0]?.id ?? '');
  const [names, setNames] = useState(() => players.map((p) => ({ id: p.id, firstName: p.firstName, lastName: p.lastName })));
  const [busy, setBusy] = useState(false);
  const played = (id: string) => tournaments.filter((t) => ((t.data as { entrants?: { id: string }[] }).entrants ?? []).some((e) => e.id === id));
  const together = tournaments.filter((t) => ((t.data as { entrants?: { id: string }[] }).entrants ?? []).filter((e) => players.some((p) => p.id === e.id)).length > 1);
  const gnames = (p: Player) =>
    groups
      .filter((g) => p.groupIds.includes(g.id))
      .map((g) => g.name)
      .join(', ') || 'aucun groupe';

  // noms proposés : encore identiques entre eux, ou déjà portés par un autre joueur ?
  const keys = names.map((n) => identityKey(n));
  const renameError = names.some((n) => !n.firstName.trim() && !n.lastName.trim())
    ? 'Chaque joueur doit avoir un nom.'
    : new Set(keys).size < keys.length
      ? 'Les noms sont encore identiques : modifiez au moins l’un d’eux (ex. ajoutez une initiale ou « Jr »).'
      : (() => {
          const clash = names.map((n) => findSamePlayer(allPlayers.filter((p) => !players.some((x) => x.id === p.id)), n)).find(Boolean);
          return clash ? `« ${playerName(clash)} » existe déjà.` : null;
        })();

  const apply = async () => {
    setBusy(true);
    try {
      if (mode === 'merge') {
        const keep = players.find((p) => p.id === keepId)!;
        const ok = await confirmDialog({
          title: 'Fusionner ces joueurs ?',
          message: `Il ne restera qu’un seul ${playerName(keep)}, avec tous les groupes, tournois et points des ${players.length} fiches. Cette action est définitive.`,
          confirmLabel: 'Fusionner',
          danger: true,
        });
        if (!ok) return;
        await mergePlayers(keepId, players.map((p) => p.id));
        toast('Joueurs fusionnés');
      } else {
        if (renameError) return toast(renameError, 'error');
        await renamePlayers(names);
        toast('Noms modifiés');
      }
      onClose();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Doublon : ${playerName(players[0])}`}
      footer={
        <Button className="flex-1" disabled={busy || (mode === 'merge' && together.length > 0) || (mode === 'rename' && !!renameError)} onClick={apply}>
          {mode === 'merge' ? 'Fusionner en un seul joueur' : 'Enregistrer les noms'}
        </Button>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">{players.length} fiches portent le même prénom et le même nom. Choisissez comment résoudre le doublon.</p>
        <Segmented<DupMode>
          value={mode}
          onChange={setMode}
          options={[
            { value: 'merge', label: 'Fusionner' },
            { value: 'rename', label: 'Noms différents' },
          ]}
        />
        {mode === 'merge' ? (
          <>
            <p className="text-sm">C’est le même joueur, créé deux fois : on n’en garde qu’un, qui récupère les groupes, les tournois et les points de toutes les fiches.</p>
            {together.length > 0 && (
              <Alert tone="red">
                Fusion impossible : ces joueurs ont joué ensemble ({together.map((t) => `« ${t.name} »`).join(', ')}). Ce sont donc deux personnes : donnez-leur des noms différents.
              </Alert>
            )}
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-300">Fiche à conserver</legend>
              {players.map((p) => {
                const n = played(p.id).length;
                return (
                  <label key={p.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3 ${keepId === p.id ? 'border-brand-600 bg-brand-50 dark:bg-brand-700/20' : 'border-slate-200 dark:border-slate-700'}`}>
                    <input type="radio" name="keep" className="mt-1 size-5 accent-brand-600" checked={keepId === p.id} onChange={() => setKeepId(p.id)} />
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block font-semibold">{playerName(p)}</span>
                      <span className="block text-slate-500">
                        {gnames(p)} · {n} tournoi{n > 1 ? 's' : ''}
                        {p.licence ? ` · licence ${p.licence}` : ''} · créé le {new Date(p.createdAt).toLocaleDateString('fr-FR')}
                      </span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
          </>
        ) : (
          <>
            <p className="text-sm">Ce sont des joueurs différents : donnez à chacun un nom qui les distingue (initiale, deuxième prénom…). Le nouveau nom apparaît aussi dans leurs tournois.</p>
            {players.map((p, i) => (
              <div key={p.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <p className="mb-2 text-xs text-slate-500">
                  {gnames(p)} · {played(p.id).length} tournoi(s)
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Prénom">
                    <Input value={names[i].firstName} onChange={(e) => setNames(names.map((n, k) => (k === i ? { ...n, firstName: e.target.value } : n)))} />
                  </Field>
                  <Field label="Nom">
                    <Input value={names[i].lastName} onChange={(e) => setNames(names.map((n, k) => (k === i ? { ...n, lastName: e.target.value } : n)))} />
                  </Field>
                </div>
              </div>
            ))}
            {renameError && <Alert tone="amber">{renameError}</Alert>}
          </>
        )}
      </div>
    </Modal>
  );
}
