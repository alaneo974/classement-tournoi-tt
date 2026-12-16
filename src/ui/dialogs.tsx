import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { Button, Modal } from './kit';

interface ConfirmOpts {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}
interface State {
  confirm?: ConfirmOpts & { resolve: (v: boolean) => void };
  toasts: { id: number; text: string; tone: 'ok' | 'error'; action?: ToastAction }[];
}

let state: State = { toasts: [] };
const listeners = new Set<() => void>();
const set = (s: Partial<State>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};

/** Boîte de confirmation (promesse résolue à true si l'utilisateur confirme). */
export function confirmDialog(opts: ConfirmOpts): Promise<boolean> {
  return new Promise((resolve) => set({ confirm: { ...opts, resolve } }));
}

export interface ToastAction {
  label: string;
  onClick: () => void;
}

let toastId = 0;
export function toast(text: string, tone: 'ok' | 'error' = 'ok', action?: ToastAction) {
  const id = ++toastId;
  set({ toasts: [...state.toasts, { id, text, tone, action }] });
  setTimeout(() => set({ toasts: state.toasts.filter((t) => t.id !== id) }), action ? 6000 : 3500);
}

export function DialogHost() {
  const s = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
  const c = s.confirm;
  const toastRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = toastRef.current;
    if (!el?.showPopover) return;
    // ré-affiche le conteneur pour qu’il passe au-dessus des boîtes de dialogue ouvertes
    if (el.matches(":popover-open")) el.hidePopover();
    if (s.toasts.length) el.showPopover();
  }, [s.toasts]);
  const close = (v: boolean) => {
    c?.resolve(v);
    set({ confirm: undefined });
  };
  return (
    <>
      <Modal
        open={!!c}
        onClose={() => close(false)}
        title={c?.title ?? ''}
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => close(false)}>
              {c?.cancelLabel ?? 'Annuler'}
            </Button>
            <Button variant={c?.danger ? 'danger' : 'primary'} className="flex-1" onClick={() => close(true)}>
              {c?.confirmLabel ?? 'Confirmer'}
            </Button>
          </>
        }
      >
        <div className="space-y-2">{c?.message}</div>
      </Modal>
      <div ref={toastRef} popover="manual" aria-live="polite" className="no-print pointer-events-none fixed inset-x-0 top-auto bottom-24 z-50 m-0 flex w-full flex-col items-center gap-2 border-0 bg-transparent px-4">
        {s.toasts.map((t) => (
          <div key={t.id} className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-lg ${t.tone === 'ok' ? 'bg-emerald-700' : 'bg-red-700'}`}>
            <span>{t.text}</span>
            {t.action && (
              <button
                type="button"
                className="pointer-events-auto min-h-10 rounded-lg bg-white/20 px-3 font-bold uppercase"
                onClick={() => {
                  t.action!.onClick();
                  set({ toasts: state.toasts.filter((x) => x.id !== t.id) });
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
