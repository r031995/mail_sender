import { useEffect, useRef, useState } from 'react';
import { ShieldCheck, AlertTriangle, Info, CheckCircle2, ChevronDown } from 'lucide-react';
import { Badge, cx } from './ui';

export const GRADE = { good: ['green', 'хорошо'], ok: ['amber', 'есть замечания'], bad: ['red', 'риск спама'] };
const ICON = {
  bad: <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-500" />,
  warn: <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" />,
  info: <Info className="mt-0.5 size-4 shrink-0 text-ink-3" />,
  ok: <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-accent" />,
};
const barTone = r => r >= 0.85 ? 'bg-accent' : r >= 0.6 ? 'bg-amber-500' : 'bg-red-500';

// Разбор оценки по разделам: что нашли, почему это мешает и как исправить
export function SpamDetails({ spam, compact }) {
  const cats = spam.categories || [];
  const [open, setOpen] = useState(() => new Set(cats.filter(c => c.items.some(i => i.level === 'bad' || i.level === 'warn')).map(c => c.key)));
  const toggle = k => setOpen(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  if (!cats.length) return <div className="text-[13px] text-ink-2">{spam.tips?.map(t => t.msg).join('. ')}</div>;
  return (
    <div className="space-y-1">
      {cats.map(c => {
        const issues = c.items.filter(i => i.level !== 'ok').length; const isOpen = open.has(c.key);
        return (
          <div key={c.key} className="rounded-lg">
            <button type="button" onClick={() => toggle(c.key)} aria-expanded={isOpen} className="press flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-panel-2">
              <span className="w-40 shrink-0 text-[13px] font-semibold">{c.name}</span>
              <span className="slot h-1.5 flex-1 overflow-hidden rounded-full bg-panel-2"><span className={cx('progress-fill block h-full w-full rounded-full', barTone(c.score / c.max))} style={{ transform: `scaleX(${c.score / c.max})` }} /></span>
              <span className="w-12 shrink-0 text-right text-xs text-ink-2 tabular">{c.score}/{c.max}</span>
              <ChevronDown className={cx('size-4 shrink-0 text-ink-3 transition-transform duration-200', isOpen && 'rotate-180')} />
            </button>
            {isOpen && (
              <ul className={cx('space-y-2.5 px-2 pt-1 pb-3', compact ? 'pl-2' : 'pl-3')}>
                {c.items.map((x, i) => (
                  <li key={i} className="flex gap-2 text-[13px]">
                    {ICON[x.level] || ICON.info}
                    <div className="min-w-0">
                      <div className="font-medium text-ink">{x.msg}</div>
                      {x.why && <div className="mt-0.5 leading-snug text-ink-2">{x.why}</div>}
                      {x.fix && <div className="mt-0.5 leading-snug text-ink-2"><span className="font-semibold text-ink">Как исправить: </span>{x.fix}</div>}
                    </div>
                  </li>
                ))}
                {!issues && !c.items.length && <li className="text-[13px] text-ink-3">Замечаний нет</li>}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Бейдж с оценкой: при наведении (или нажатии на телефоне) показывает разбор
export function SpamScore({ spam, align = 'left' }) {
  const [open, setOpen] = useState(false); const t = useRef(); const box = useRef();
  useEffect(() => {
    if (!open) return;
    const h = e => { if (e.key === 'Escape') setOpen(false); };
    const c = e => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    window.addEventListener('keydown', h); window.addEventListener('pointerdown', c);
    return () => { window.removeEventListener('keydown', h); window.removeEventListener('pointerdown', c); };
  }, [open]);
  if (!spam) return null;
  const g = GRADE[spam.grade] || GRADE.ok;
  const enter = () => { clearTimeout(t.current); t.current = setTimeout(() => setOpen(true), 120); };
  const leave = () => { clearTimeout(t.current); t.current = setTimeout(() => setOpen(false), 200); };
  const issues = (spam.categories || []).reduce((a, c) => a + c.items.filter(i => i.level === 'bad' || i.level === 'warn').length, 0);
  return (
    <span ref={box} className="relative inline-flex" onBlur={e => { if (open && !box.current?.contains(e.relatedTarget)) leave(); }} onPointerEnter={e => e.pointerType === 'mouse' && enter()} onPointerLeave={e => e.pointerType === 'mouse' && leave()}>
      <button type="button" onClick={() => setOpen(true)} onFocus={enter} aria-expanded={open} aria-haspopup="dialog" className="press rounded-md">
        <Badge tone={g[0]}><ShieldCheck className="size-3" />{spam.score}/100, {g[1]}{issues ? `, замечаний: ${issues}` : ''}</Badge>
      </button>
      {open && (
        <div role="dialog" aria-label="Разбор проверки на спам" onPointerEnter={enter}
          className={cx('spam-pop panel absolute top-full z-30 mt-2 w-[min(460px,calc(100vw-32px))] rounded-xl border border-line bg-panel p-3', align === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left')}>
          <div className="mb-2 flex items-baseline justify-between gap-3 px-2">
            <div className="display text-[28px] leading-none tabular">{spam.score}<span className="text-base text-ink-3">/100</span></div>
            <div className="text-right text-xs leading-snug text-ink-3">Модель по правилам Gmail и Яндекса.<br />Реальный фильтр учитывает ещё репутацию ящика.</div>
          </div>
          <div className="max-h-[60vh] overflow-y-auto"><SpamDetails spam={spam} compact /></div>
        </div>
      )}
    </span>
  );
}
