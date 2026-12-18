import { useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { href } from '../lib/router';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
const variants: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-700',
  secondary: 'bg-slate-200 text-slate-900 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700',
  danger: 'bg-red-700 text-white hover:bg-red-800',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700',
  ghost: 'bg-transparent text-slate-700 hover:bg-slate-200 dark:text-slate-200 dark:hover:bg-slate-800',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  const sizes = { sm: 'min-h-9 px-3 text-sm', md: 'min-h-12 px-4 text-base', lg: 'min-h-14 px-5 text-lg' };
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition select-none disabled:cursor-not-allowed disabled:opacity-40 ${sizes[size]} ${variants[variant]} ${className}`}
    />
  );
}

export function LinkButton({ to, variant = 'secondary', className = '', children }: { to: string; variant?: Variant; className?: string; children: ReactNode }) {
  return (
    <a href={href(to)} className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 font-semibold transition ${variants[variant]} ${className}`}>
      {children}
    </a>
  );
}

export function Card({ children, className = '', title, actions }: { children?: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode }) {
  return (
    <section className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 ${className}`}>
      {(title || actions) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-lg font-bold">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{hint}</span>}
      {error && <span className="mt-1 block text-xs font-semibold text-red-600 dark:text-red-400">{error}</span>}
    </label>
  );
}

const inputCls =
  'w-full min-h-12 rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} data-autofocus={props.autoFocus ? '' : undefined} className={`${inputCls} ${props.className ?? ''}`} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${inputCls} ${props.className ?? ''}`} />;
}

export function Checkbox({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; description?: ReactNode }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800">
      <input type="checkbox" className="size-6 accent-brand-600" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="flex-1">
        <span className="block">{label}</span>
        {description && <span className="block text-xs text-slate-500 dark:text-slate-400">{description}</span>}
      </span>
    </label>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, ariaLabel }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; ariaLabel?: string }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex flex-wrap gap-1 rounded-xl bg-slate-200 p-1 dark:bg-slate-800">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-10 flex-1 rounded-lg px-3 text-sm font-semibold transition ${
            o.value === value ? 'bg-white text-slate-900 shadow dark:bg-slate-600 dark:text-white' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // le contenu est déjà rendu : on place le curseur tout de suite, puis on vérifie à l'image suivante
      // (showModal peut donner le focus au bouton Fermer, le premier élément focusable)
      const focus = () => {
        const el = d.querySelector<HTMLElement>('[data-autofocus]');
        if (el && document.activeElement !== el) el.focus();
      };
      focus();
      requestAnimationFrame(focus);
      setTimeout(focus, 50);
    }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      // l'événement « close » peut arriver en retard : s'il concerne une fermeture précédente
      // alors que la fenêtre a été rouverte entre-temps, on l'ignore
      onClose={(e) => {
        if (!e.currentTarget.open) onClose();
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-3xl bg-white p-0 text-slate-900 backdrop:bg-black/60 sm:m-auto sm:max-w-lg sm:rounded-3xl dark:bg-slate-900 dark:text-slate-100"
    >
      {open && (
        <div className="flex max-h-[92dvh] flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <h2 className="text-lg font-bold">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Fermer" className="size-10 rounded-full text-2xl leading-none hover:bg-slate-200 dark:hover:bg-slate-800">
              ×
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4">{children}</div>
          {footer && <div className="safe-bottom flex gap-2 border-t border-slate-200 p-3 dark:border-slate-800">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
      <p>{children}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Badge({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'green' | 'amber' | 'red' | 'blue' | 'brand' }) {
  const tones = {
    slate: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200',
    red: 'bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-200',
    blue: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200',
    brand: 'bg-brand-50 text-brand-700 dark:bg-brand-700/30 dark:text-brand-400',
  };
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>;
}

export function Alert({ tone = 'amber', children }: { tone?: 'amber' | 'red' | 'blue' | 'green'; children: ReactNode }) {
  const tones = {
    amber: 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-100',
    red: 'border-red-400 bg-red-50 text-red-900 dark:border-red-600 dark:bg-red-950/50 dark:text-red-100',
    blue: 'border-sky-400 bg-sky-50 text-sky-900 dark:border-sky-600 dark:bg-sky-950/50 dark:text-sky-100',
    green: 'border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-100',
  };
  return (
    <div role="status" className={`rounded-xl border-l-4 p-3 text-sm ${tones[tone]}`}>
      {children}
    </div>
  );
}

export function PageHeader({ title, back, actions }: { title: ReactNode; back?: string; actions?: ReactNode }) {
  return (
    <header className="no-print sticky top-0 z-20 -mx-4 mb-4 flex min-h-14 items-center gap-2 border-b border-slate-200 bg-slate-50/95 px-4 backdrop-blur dark:border-slate-800 dark:bg-[#0b1220]/95">
      {back && (
        <a href={href(back)} aria-label="Retour" className="-ml-2 flex size-11 items-center justify-center rounded-full text-2xl hover:bg-slate-200 dark:hover:bg-slate-800">
          ‹
        </a>
      )}
      <h1 className="min-w-0 flex-1 truncate text-xl font-bold">{title}</h1>
      {actions}
    </header>
  );
}

/** Bouton d'ajout flottant, centré en bas de l'écran, juste au-dessus de la barre de navigation. */
export function Fab({ onClick, children, label }: { onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <div className="no-print pointer-events-none fixed inset-x-0 z-30 flex justify-center" style={{ bottom: 'calc(4.75rem + env(safe-area-inset-bottom))' }}>
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className="pointer-events-auto inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-brand-600 px-6 text-base font-bold text-white shadow-lg shadow-brand-600/30 transition select-none hover:bg-brand-700 active:bg-brand-700"
      >
        {children}
      </button>
    </div>
  );
}
