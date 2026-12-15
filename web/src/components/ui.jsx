import { useEffect, useRef, useState, forwardRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2 } from 'lucide-react';

export const cx = (...a) => a.filter(Boolean).join(' ');

const BTN = {
  // Ribbon: выточенные «таблетки», свет сверху; основная подсвечена акцентом
  primary: 'part-lit bg-accent text-accent-ink border border-accent hover:brightness-110',
  aqua: 'part-lit bg-aqua text-navy border border-aqua hover:brightness-105',
  secondary: 'part text-ink border border-line hover:border-ink-3',
  ghost: 'text-ink-2 hover:bg-panel-2 hover:text-ink',
  danger: 'part text-red-700 dark:text-red-300 border border-line hover:border-red-400',
  success: 'part-lit bg-accent text-accent-ink border border-accent hover:brightness-110',
};
export const Button = forwardRef(function Button({ variant = 'secondary', size = 'md', icon: Icon, loading, className, children, ...p }, ref) {
  const sz = size === 'sm' ? 'h-8 px-3.5 text-[13px] gap-1.5' : size === 'icon' ? 'h-8 w-8 justify-center' : 'h-9 px-4 text-sm gap-2';
  return (
    <button ref={ref} {...p} disabled={p.disabled || loading}
      className={cx('press inline-flex items-center rounded-full font-semibold whitespace-nowrap select-none disabled:opacity-50 disabled:cursor-not-allowed', sz, BTN[variant], className)}>
      {loading ? <Loader2 className="size-4 animate-spin" /> : Icon ? <Icon className="size-4 shrink-0" strokeWidth={2} /> : null}
      {children}
    </button>
  );
});

const field = 'slot rounded-lg border border-line bg-panel px-3 text-sm text-ink placeholder:text-ink-3 outline-none transition-[border-color,box-shadow] duration-150 focus:border-focus focus:ring-3 focus:ring-focus/20';
const w = c => /(^|\s)(w-|min-w-)/.test(c || '') ? '' : 'w-full';
export const Input = forwardRef((p, ref) => <input ref={ref} {...p} className={cx(field, w(p.className), 'h-9', p.className)} />);
export const Textarea = forwardRef((p, ref) => <textarea ref={ref} {...p} className={cx(field, w(p.className), 'py-2 leading-relaxed', p.className)} />);
export const Select = ({ className, children, ...p }) => <select {...p} className={cx(field, w(className), 'h-9 pr-8 appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 fill=%27none%27 stroke=%27%2394a3b8%27 stroke-width=%272%27%3E%3Cpath d=%27m4 6 4 4 4-4%27/%3E%3C/svg%3E")] bg-[right_8px_center] bg-no-repeat', className)}>{children}</select>;

export function Field({ label, hint, children, className }) {
  return (
    <label className={cx('flex flex-col gap-1.5', className)}>
      {label && <span className="text-[13px] font-semibold text-ink-2">{label}</span>}
      {children}
      {hint && <span className="text-xs text-ink-3">{hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
      className="press inline-flex items-center gap-2.5 text-sm text-ink disabled:opacity-50">
      <span className={cx('relative h-5 w-9 rounded-full transition-colors duration-200', checked ? 'bg-accent' : 'slot bg-panel-3')}>
        <span className={cx('part absolute top-0.5 left-0.5 size-4 rounded-full transition-transform duration-200 ease-[var(--ease-out)]', checked && 'translate-x-4')} />
      </span>
      {label}
    </button>
  );
}

export function Card({ className, children, ...p }) {
  return <div {...p} className={cx('panel rounded-xl border border-line bg-panel', className)}>{children}</div>;
}
export function CardHeader({ title, sub, actions }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
      <div><h3 className="display-500 text-[16px] text-ink">{title}</h3>{sub && <p className="mt-0.5 text-[13px] text-ink-2">{sub}</p>}</div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

const TONES = {
  gray: 'bg-panel-2 text-ink-2', blue: 'bg-blue-500/10 text-blue-600 dark:text-blue-400', green: 'bg-accent-soft text-accent',
  amber: 'bg-amber-500/12 text-amber-700 dark:text-amber-400', red: 'bg-red-500/10 text-red-600 dark:text-red-400', violet: 'bg-accent-soft text-ink',
};
export function Badge({ tone = 'gray', dot, children, className }) {
  return <span className={cx('inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap', TONES[tone], className)}>{dot && <span className="size-1.5 rounded-full bg-current" />}{children}</span>;
}

export function Stat({ label, value, sub, tone }) {
  return (
    <Card className="px-5 py-4">
      <div className="text-[13px] font-medium text-ink-2">{label}</div>
      <div className={cx('display mt-1 text-[34px] leading-none tabular', tone)}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-ink-3">{sub}</div>}
    </Card>
  );
}

// Редкое событие (запуск кампании) — фирменный знак вместо обычной галочки
export function celebrate(toastFn, msg) {
  toastFn.success(msg, { icon: <Seven state="done" size={28} className="seven-pop -ml-1.5" /> });
}

// Пиксельные знаки из гайдбука: компьютер 7level и четыре направления услуг
const GLYPH = { hello: '/brand/icon', done: '/brand/icon', diagnosis: '/brand/icons/pc', repair: '/brand/icons/print', waiting: '/brand/icons/wifi', error: '/brand/icons/camera' };
export function Seven({ state = 'hello', size = 64, className }) {
  const base = GLYPH[state] || GLYPH.hello; const logo = base === '/brand/icon';
  const p = { alt: '', width: size, height: size, draggable: false };
  return <span className={cx('inline-block shrink-0 select-none', className)} style={{ width: size, height: size }}>
    <img {...p} src={`${base}-${logo ? 'color' : 'light'}.svg`} className="pixel logo-light" />
    <img {...p} src={`${base}-dark.svg`} className="pixel logo-dark" />
  </span>;
}

export function Empty({ icon: Icon, seven, title, text, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {seven ? <Seven state={seven} size={72} className="mb-3" /> : Icon && <div className="mb-4 grid size-11 place-items-center rounded-xl bg-panel-2 text-ink-2"><Icon className="size-5" /></div>}
      <div className="display-500 text-[16px]">{title}</div>
      {text && <p className="mt-1 max-w-sm text-sm text-ink-2">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Spinner({ className }) { return <Loader2 className={cx('size-5 animate-spin text-ink-3', className)} />; }
export function Loading() { return <div className="grid h-64 place-items-center"><Spinner /></div>; }

function useEsc(open, onClose) {
  useEffect(() => {
    if (!open) return;
    const h = e => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
}

// Держит элемент в DOM на время анимации выхода
export function usePresence(open, ms = 200) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const last = useRef(null);
  useEffect(() => {
    if (open) { setMounted(true); setClosing(false); return; }
    if (!mounted) return;
    setClosing(true);
    const t = setTimeout(() => { setMounted(false); setClosing(false); }, ms);
    return () => clearTimeout(t);
  }, [open]); // eslint-disable-line
  return { mounted, closing, last };
}
// Последнее непустое значение — чтобы содержимое не пропадало, пока окно уходит
export function useLatest(v) { const r = useRef(v); if (v) r.current = v; return r.current; }

export function Modal({ open, onClose, title, sub, children, footer, width = 'max-w-lg' }) {
  useEsc(open, onClose);
  const { mounted, closing } = usePresence(open, 150);
  const kept = useRef({});
  if (open) kept.current = { title, sub, children, footer };
  if (!mounted) return null;
  ({ title, sub, children, footer } = kept.current);
  return createPortal(
    <div className={cx('fixed inset-0 z-50 grid place-items-center p-4', closing && 'closing pointer-events-none')}>
      <div className="modal-backdrop absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cx('modal-card relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl', width)} role="dialog" aria-modal>
        <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-3">
          <div><h2 className="text-[22px] leading-tight">{title}</h2>{sub && <p className="mt-0.5 text-sm text-ink-2">{sub}</p>}</div>
          <Button variant="ghost" size="icon" icon={X} onClick={onClose} aria-label="Закрыть" />
        </div>
        <div className="overflow-y-auto px-6 pb-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line bg-panel-2/50 px-6 py-3">{footer}</div>}
      </div>
    </div>, document.body);
}

export function Drawer({ open, onClose, title, children, width = 'max-w-xl' }) {
  useEsc(open, onClose);
  const { mounted, closing } = usePresence(open, 200);
  const kept = useRef({});
  if (open) kept.current = { title, children };
  if (!mounted) return null;
  ({ title, children } = kept.current);
  return createPortal(
    <div className={cx('fixed inset-0 z-40', closing && 'closing pointer-events-none')}>
      <div className="modal-backdrop absolute inset-0 bg-black/30" onClick={onClose} />
      <aside className={cx('drawer absolute inset-y-0 right-0 flex w-full flex-col border-l border-line bg-panel shadow-2xl', width)}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="truncate text-[19px]">{title}</h2>
          <Button variant="ghost" size="icon" icon={X} onClick={onClose} aria-label="Закрыть" />
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </aside>
    </div>, document.body);
}

export function Tabs({ value, onChange, items }) {
  return (
    <div className="slot inline-flex rounded-full bg-panel-2 p-0.5">
      {items.map(([k, label, count]) => (
        <button key={k} onClick={() => onChange(k)}
          className={cx('press flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium', value === k ? 'part text-ink font-semibold' : 'text-ink-2 hover:text-ink')}>
          {label}{count != null && <span className="tabular text-ink-3">{count}</span>}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({ title, sub, actions, back }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back}
        <h1 className="text-[32px] leading-[1.04]">{title}</h1>
        {sub && <p className="mt-1 text-sm text-ink-2">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Progress({ value, className, tone = 'bg-accent' }) {
  return <div className={cx('slot h-1.5 overflow-hidden rounded-full bg-panel-2', className)}><div className={cx('progress-fill h-full w-full rounded-full', tone)} style={{ transform: `scaleX(${Math.min(1, Math.max(0, value || 0))})` }} /></div>;
}

export function useAsync(fn, deps = []) {
  const [state, set] = useState({ loading: true, data: null, error: null });
  const ref = useRef(0);
  const run = async () => {
    const id = ++ref.current;
    try { const data = await fn(); if (id === ref.current) set({ loading: false, data, error: null }); }
    catch (error) { if (id === ref.current) set(s => ({ ...s, loading: false, error })); }
  };
  useEffect(() => { run(); }, deps); // eslint-disable-line
  return { ...state, reload: run, setData: d => set(s => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })) };
}

export function Confirm({ open, onClose, onConfirm, title, text, confirmText = 'Подтвердить', danger }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title={title} width="max-w-md"
      footer={<><Button onClick={onClose}>Отмена</Button><Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={async () => { setBusy(true); try { await onConfirm(); onClose(); } finally { setBusy(false); } }}>{confirmText}</Button></>}>
      <p className="text-sm text-ink-2">{text}</p>
    </Modal>
  );
}
