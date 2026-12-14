import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Save, Send, Monitor, Smartphone, GripVertical, Trash2, ChevronUp, ChevronDown, Plus, Image, Type, Heading, MousePointerClick, Minus, MoveVertical, PenLine, PanelTop, PanelBottom, ShieldCheck, AlertTriangle, Info, Braces, Smile, GalleryHorizontal, Tag, LayoutGrid, ListOrdered } from 'lucide-react';
import { toast } from 'sonner';
import { get, post, put } from '../lib/api';
import { Card, CardHeader, Button, Input, Textarea, Select, Field, Modal, Loading, PageHeader, Badge, Tabs, Toggle, Seven, cx } from '../components/ui';

const BLOCKS = {
  header: { label: 'Шапка с логотипом', icon: PanelTop, make: () => ({}) },
  banner: { label: 'Шапка-баннер', icon: GalleryHorizontal, make: () => ({ variant: 'color' }) },
  eyebrow: { label: 'Подпись раздела', icon: Tag, make: () => ({ text: 'IT-обслуживание / Минск' }) },
  services: { label: 'Услуги со значками', icon: LayoutGrid, make: () => ({ items: ['pc', 'wifi', 'print', 'camera'] }) },
  steps: { label: 'Шаги 01 / 02 / 03', icon: ListOrdered, make: () => ({ text: 'Приезжаю — около часа смотрю компьютеры и сеть\nРассказываю — что нашёл, простыми словами\nПрисылаю список — что поправить, а что подождёт' }) },
  seven: { label: 'Севен (старый стиль)', icon: Smile, make: () => ({ state: 'hello', align: 'center', width: 120 }) },
  heading: { label: 'Заголовок', icon: Heading, make: () => ({ text: 'Заголовок письма' }) },
  text: { label: 'Текст', icon: Type, make: () => ({ text: 'Текст письма. **Жирный**, [ссылка](https://t.me/rusminsk031), строки с • станут списком.' }) },
  button: { label: 'Кнопка', icon: MousePointerClick, make: () => ({ label: 'Написать в Telegram', url: 'https://t.me/rusminsk031' }) },
  image: { label: 'Картинка', icon: Image, make: () => ({ url: '', alt: '' }) },
  divider: { label: 'Линия', icon: Minus, make: () => ({}) },
  spacer: { label: 'Отступ', icon: MoveVertical, make: () => ({ height: 24 }) },
  signature: { label: 'Подпись', icon: PenLine, make: () => ({}) },
  footer: { label: 'Подвал', icon: PanelBottom, make: () => ({}) },
};
const SEVEN = [['hello', 'Приветствие'], ['diagnosis', 'Диагностика'], ['repair', 'Ремонт'], ['waiting', 'Ожидание'], ['done', 'Готово'], ['error', 'Ошибка']];
const uid = () => Math.random().toString(36).slice(2, 9);
const VARS = [['{{company}}', 'название компании'], ['{{company|вашей компании}}', 'с запасным текстом, если пусто'], ['{{type}}', 'тип бизнеса'], ['{{district}}', 'район'], ['{{name}}', 'контактное лицо'], ['{{signature}}', 'подпись из настроек'], ['{Здравствуйте|Добрый день}', 'случайный вариант'], ['[[shuffle]] … [[/shuffle]]', 'перемешать строки списка']];

function BlockEditor({ b, onChange }) {
  const set = p => onChange({ ...b, ...p });
  const align = <Field label="Выравнивание"><Select value={b.align || 'left'} onChange={e => set({ align: e.target.value })}><option value="left">Слева</option><option value="center">По центру</option></Select></Field>;
  switch (b.type) {
    case 'header': return <div className="grid gap-3 sm:grid-cols-2"><Field label="Логотип"><Select value={b.logo || 'horizontal'} onChange={e => set({ logo: e.target.value })}><option value="horizontal">Знак и надпись 7level</option><option value="wordmark">Только надпись 7level</option></Select></Field><Field label="Свой логотип (ссылка)" hint="Пусто — фирменный логотип 7level"><Input value={b.logoUrl || ''} onChange={e => set({ logoUrl: e.target.value })} placeholder="https://…/logo.png" /></Field>{align}</div>;
    case 'seven': return (
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {SEVEN.map(([k, n]) => (
            <button key={k} type="button" onClick={() => set({ state: k })} className={cx('press flex flex-col items-center gap-1 rounded-lg border p-2 text-[11px]', (b.state || 'hello') === k ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-2 hover:border-ink-3')}>
              <Seven state={k} size={40} />{n}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Размер"><Select value={b.width || 120} onChange={e => set({ width: +e.target.value })}><option value={80}>Маленький</option><option value={120}>Средний</option><option value={160}>Крупный</option></Select></Field>
          {align}
          <Field label="Подпись под Севеном"><Input value={b.caption || ''} onChange={e => set({ caption: e.target.value })} placeholder="Например, Готово!" /></Field>
        </div>
        <Toggle checked={b.animated !== false} onChange={v => set({ animated: v })} label="Анимация (GIF)" />
      </div>
    );
    case 'banner': return <div className="grid gap-3 sm:grid-cols-2"><Field label="Вариант"><Select value={b.variant || 'color'} onChange={e => set({ variant: e.target.value })}><option value="color">Светлая шапка</option><option value="dark">Тёмная шапка</option></Select></Field><Field label="Своя картинка 1200 × 300" hint="Пусто — шапка из гайдбука 7level"><Input value={b.url || ''} onChange={e => set({ url: e.target.value })} placeholder="https://…/header.png" /></Field></div>;
    case 'eyebrow': return <div className="grid gap-3 sm:grid-cols-2"><Field label="Текст" hint="Короткая подпись над заголовком, например «Минск / 01»"><Input value={b.text} onChange={e => set({ text: e.target.value })} /></Field>{align}</div>;
    case 'services': {
      const all = [['pc', 'Компьютеры и ноутбуки'], ['wifi', 'Сети и Wi-Fi'], ['print', 'Принтеры, МФУ и кассы'], ['camera', 'Видеонаблюдение']];
      const items = b.items || all.map(x => x[0]);
      return <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{all.map(([k, n]) => { const on = items.includes(k); return (
        <button key={k} type="button" onClick={() => set({ items: on ? items.filter(x => x !== k) : all.map(x => x[0]).filter(x => x === k || items.includes(x)) })} className={cx('press flex flex-col items-start gap-2 rounded-lg border p-2.5 text-left text-[12px] font-bold', on ? 'border-ink bg-accent-soft text-ink' : 'border-line text-ink-3')}>
          <img src={`/brand/icons/${k}-light.svg`} alt="" width="32" height="32" className="pixel logo-light" /><img src={`/brand/icons/${k}-dark.svg`} alt="" width="32" height="32" className="pixel logo-dark" />{n}
        </button>); })}</div>;
    }
    case 'steps': return <Field hint="Каждая строка — шаг. Через тире: «Заголовок — пояснение»"><Textarea rows={4} value={b.text} onChange={e => set({ text: e.target.value })} /></Field>;
    case 'heading': return <div className="space-y-3"><Input value={b.text} onChange={e => set({ text: e.target.value })} /><div className="grid gap-3 sm:grid-cols-2"><Field label="Размер"><Select value={b.size || 24} onChange={e => set({ size: +e.target.value })}><option value={20}>Средний</option><option value={24}>Крупный</option><option value={30}>Очень крупный</option></Select></Field>{align}</div></div>;
    case 'text': return <Textarea rows={Math.min(14, Math.max(4, (b.text || '').split('\n').length + 1))} value={b.text} onChange={e => set({ text: e.target.value })} />;
    case 'button': return <div className="grid gap-3 sm:grid-cols-2"><Field label="Текст кнопки"><Input value={b.label} onChange={e => set({ label: e.target.value })} /></Field><Field label="Ссылка"><Input value={b.url} onChange={e => set({ url: e.target.value })} /></Field><Field label="Стиль"><Select value={b.color ? 'custom' : b.style || 'aqua'} onChange={e => set(e.target.value === 'custom' ? { color: b.color || '#091B36' } : { style: e.target.value, color: '' })}><option value="aqua">Бирюзовая (основное действие)</option><option value="dark">Тёмная</option><option value="custom">Свой цвет</option></Select></Field>{b.color ? <Field label="Цвет"><Input type="color" className="h-9 w-20 p-1" value={b.color} onChange={e => set({ color: e.target.value })} /></Field> : null}{align}</div>;
    case 'image': return <div className="grid gap-3 sm:grid-cols-2"><Field label="Ссылка на картинку" className="sm:col-span-2"><Input value={b.url} onChange={e => set({ url: e.target.value })} placeholder="https://…/photo.jpg" /></Field><Field label="Описание (alt)"><Input value={b.alt || ''} onChange={e => set({ alt: e.target.value })} /></Field><Field label="Ссылка при клике"><Input value={b.link || ''} onChange={e => set({ link: e.target.value })} /></Field></div>;
    case 'spacer': return <Field label="Высота, px"><Input type="number" value={b.height || 24} onChange={e => set({ height: +e.target.value })} className="w-28" /></Field>;
    case 'signature': return <Field hint="Пусто — подпись из настроек бренда"><Textarea rows={4} value={b.text || ''} onChange={e => set({ text: e.target.value })} placeholder="Подпись из настроек" /></Field>;
    case 'footer': return <Field hint="Пусто — подвал из настроек бренда. Ссылка «Отписаться» добавляется сама."><Textarea rows={2} value={b.text || ''} onChange={e => set({ text: e.target.value })} placeholder="Подвал из настроек" /></Field>;
    default: return <div className="text-xs text-ink-3">Нет настроек</div>;
  }
}

function TestSend({ open, onClose, tpl }) {
  const [mb, setMb] = useState(null); const [v, setV] = useState({ mailboxId: '', to: '' }); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open && !mb) get('/mailboxes').then(r => { setMb(r.items); setV(x => ({ ...x, mailboxId: r.items[0]?.id || '', to: x.to || r.items[0]?.email || '' })); }); }, [open]);
  const send = async () => {
    setBusy(true);
    try { await post('/templates/test-send', { template: tpl, mailboxId: v.mailboxId, to: v.to }); toast.success('Тестовое письмо отправлено'); onClose(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Тестовая отправка" sub="Письмо уйдёт с пометкой [Тест] в теме. Переменные заполнятся примером."
      footer={<><Button onClick={onClose}>Отмена</Button><Button variant="primary" icon={Send} loading={busy} onClick={send}>Отправить</Button></>}>
      <div className="space-y-4">
        <Field label="С какого ящика"><Select value={v.mailboxId} onChange={e => setV({ ...v, mailboxId: e.target.value })}>{mb?.map(m => <option key={m.id} value={m.id}>{m.email}</option>)}</Select></Field>
        <Field label="Кому" hint="Проверьте, как письмо выглядит в Gmail, Яндексе и на телефоне"><Input type="email" value={v.to} onChange={e => setV({ ...v, to: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export default function TemplateEdit() {
  const { id } = useParams(); const nav = useNavigate(); const [sp] = useSearchParams();
  const [t, setT] = useState(null); const [prev, setPrev] = useState(null);
  const [device, setDevice] = useState('desktop'); const [sel, setSel] = useState(null);
  const [dirty, setDirty] = useState(false); const [saving, setSaving] = useState(false); const [test, setTest] = useState(false);
  const [showVars, setShowVars] = useState(false);
  const dragFrom = useRef(null);
  // FLIP: при перестановке блоки плавно съезжают на новые места, а не перескакивают
  const listRef = useRef(null); const rects = useRef(new Map());
  const snapshot = () => { rects.current = new Map([...(listRef.current?.children || [])].filter(n => n.dataset.bid).map(n => [n.dataset.bid, n.getBoundingClientRect().top])); };
  useLayoutEffect(() => {
    if (!rects.current.size || matchMedia('(prefers-reduced-motion: reduce)').matches) { rects.current.clear(); return; }
    for (const n of listRef.current?.children || []) {
      const before = rects.current.get(n.dataset.bid); if (before == null) continue;
      const dy = before - n.getBoundingClientRect().top;
      if (Math.abs(dy) > 1) n.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
    rects.current.clear();
  }, [t?.blocks]);

  useEffect(() => {
    if (id) get(`/templates/${id}`).then(setT);
    else {
      const html = sp.get('format') === 'html';
      setT({ name: html ? 'Новое письмо с дизайном' : 'Новое письмо', format: html ? 'html' : 'plain', subjects: '', preheader: '', body_text: html ? '' : '{Здравствуйте!|Добрый день!}\n\n\n\n{{signature}}', blocks: html ? ['header', 'heading', 'text', 'button', 'signature', 'footer'].map(type => ({ id: uid(), type, ...BLOCKS[type].make() })) : [] });
      setDirty(true);
    }
  }, [id]);
  useEffect(() => {
    if (!t) return;
    const h = setTimeout(() => post('/templates/preview', { template: t }).then(setPrev).catch(() => {}), 350);
    return () => clearTimeout(h);
  }, [t]);
  useEffect(() => {
    const h = e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  });
  if (!t) return <Loading />;

  const set = p => { setT(x => ({ ...x, ...p })); setDirty(true); };
  const setBlock = (i, b) => set({ blocks: t.blocks.map((x, k) => k === i ? b : x) });
  const move = (from, to) => { if (to < 0 || to >= t.blocks.length) return; snapshot(); const a = [...t.blocks]; const [x] = a.splice(from, 1); a.splice(to, 0, x); set({ blocks: a }); };
  const add = type => { const b = { id: uid(), type, ...BLOCKS[type].make() }; const at = sel != null ? sel + 1 : t.blocks.length; const a = [...t.blocks]; a.splice(at, 0, b); set({ blocks: a }); setSel(at); };
  async function save() {
    if (!t.subjects.trim()) return toast.error('Добавьте хотя бы одну тему письма');
    setSaving(true);
    try {
      if (id) await put(`/templates/${id}`, t); else { const r = await post('/templates', t); nav(`/templates/${r.id}`, { replace: true }); }
      setDirty(false); toast.success('Сохранено');
    } catch (e) { toast.error(e.message); } finally { setSaving(false); }
  }
  const spam = prev?.spam;
  const gradeTone = spam ? { good: 'green', ok: 'amber', bad: 'red' }[spam.grade] : 'gray';
  const gradeName = spam ? { good: 'хорошо', ok: 'терпимо', bad: 'плохо' }[spam.grade] : '';

  return (
    <>
      <PageHeader
        back={<Link to="/templates" className="mb-2 inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink"><ArrowLeft className="size-3.5" />Письма</Link>}
        title={<input value={t.name} onChange={e => set({ name: e.target.value })} className="w-full min-w-0 rounded-md bg-transparent outline-none focus:bg-panel-2 sm:w-[36ch]" />}
        actions={<>
          {dirty && <span className="text-xs text-ink-3">Есть несохранённые изменения</span>}
          <Button icon={Send} onClick={() => setTest(true)}>Тест</Button>
          <Button variant="primary" icon={Save} loading={saving} onClick={save}>Сохранить</Button>
        </>} />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card className="space-y-4 p-5">
            <Field label="Темы письма" hint="Каждая строка — отдельный вариант. Для каждого получателя выбирается случайный: так письма меньше похожи на рассылку."><Textarea rows={3} value={t.subjects} onChange={e => set({ subjects: e.target.value })} placeholder={'Аудит компьютеров и сети для {{company|вашего офиса}}\nПроверка IT в вашем офисе'} /></Field>
            {t.format === 'html' && <Field label="Прехедер" hint="Серая строка рядом с темой в списке писем"><Input value={t.preheader || ''} onChange={e => set({ preheader: e.target.value })} placeholder="Приеду на час, посмотрю компьютеры и сеть. Вы ничего не платите" /></Field>}
            <div className="flex items-center justify-between">
              <Tabs value={t.format} onChange={f => set({ format: f, blocks: f === 'html' && !t.blocks.length ? ['header', 'text', 'signature', 'footer'].map(type => ({ id: uid(), type, ...BLOCKS[type].make(), ...(type === 'text' ? { text: t.body_text.replace(/\n*\{\{signature\}\}\s*$/, '') } : {}) })) : t.blocks })} items={[['plain', 'Простой текст'], ['html', 'С дизайном']]} />
              <button onClick={() => setShowVars(v => !v)} className="press inline-flex items-center gap-1.5 text-[13px] text-ink-2 hover:text-ink"><Braces className="size-4" />Переменные</button>
            </div>
            {showVars && (
              <div className="grid gap-1.5 rounded-xl bg-panel-2/60 p-3 text-xs sm:grid-cols-2">
                {VARS.map(([k, d]) => <button key={k} onClick={() => { navigator.clipboard?.writeText(k); toast(`Скопировано: ${k}`); }} className="press flex items-baseline gap-2 text-left"><code className="rounded bg-panel px-1.5 py-0.5 text-accent">{k}</code><span className="text-ink-3">{d}</span></button>)}
              </div>
            )}
            {t.format === 'plain' && (
              <div>
                <Textarea rows={20} className="font-mono text-[13px]" value={t.body_text} onChange={e => set({ body_text: e.target.value })} />
                <p className="mt-2 text-xs text-ink-3">Простое письмо выглядит как личное, его реже отправляют в спам. Для холодных писем это лучший выбор.</p>
              </div>
            )}
          </Card>

          {t.format === 'html' && (
            <Card>
              <CardHeader title="Блоки письма" sub="Перетаскивайте за ручку, чтобы поменять порядок" />
              <div className="space-y-2 p-3" ref={listRef}>
                {t.blocks.map((b, i) => {
                  const B = BLOCKS[b.type] || { label: b.type, icon: Type };
                  const open = sel === i;
                  return (
                    <div key={b.id || i} data-bid={b.id || i} draggable onDragStart={() => { dragFrom.current = i; }} onDragOver={e => e.preventDefault()} onDrop={() => { if (dragFrom.current != null) move(dragFrom.current, i); dragFrom.current = null; setSel(i); }}
                      className={cx('rounded-xl border bg-panel transition-[border-color] duration-150', open ? 'border-accent' : 'border-line')}>
                      <div className="flex items-center gap-2 px-2 py-2">
                        <GripVertical className="size-4 shrink-0 cursor-grab text-ink-3" />
                        <button onClick={() => setSel(open ? null : i)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm">
                          <B.icon className="size-4 shrink-0 text-ink-2" /><span className="font-medium">{B.label}</span>
                          <span className="truncate text-xs text-ink-3">{b.text || b.label || b.url || ''}</span>
                        </button>
                        <Button size="icon" variant="ghost" icon={ChevronUp} onClick={() => move(i, i - 1)} disabled={i === 0} />
                        <Button size="icon" variant="ghost" icon={ChevronDown} onClick={() => move(i, i + 1)} disabled={i === t.blocks.length - 1} />
                        <Button size="icon" variant="ghost" icon={Trash2} onClick={() => { set({ blocks: t.blocks.filter((_, k) => k !== i) }); setSel(null); }} />
                      </div>
                      {open && <div className="border-t border-line p-3"><BlockEditor b={b} onChange={nb => setBlock(i, nb)} /></div>}
                    </div>
                  );
                })}
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {Object.entries(BLOCKS).map(([k, B]) => <Button key={k} size="sm" variant="ghost" icon={B.icon} onClick={() => add(k)}>{B.label}</Button>)}
                </div>
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <div className="min-w-0"><div className="truncate text-sm font-medium">{prev?.subject || '…'}</div><div className="text-xs text-ink-3">Предпросмотр на примере «ООО Пример»</div></div>
              {t.format === 'html' && <Tabs value={device} onChange={setDevice} items={[['desktop', <Monitor key="d" className="size-4" />], ['mobile', <Smartphone key="m" className="size-4" />]]} />}
            </div>
            <div className="grid place-items-center bg-panel-2/60 p-3">
              {t.format === 'html'
                ? <iframe title="preview" srcDoc={prev?.html || ''} className={cx('h-[640px] rounded-lg border border-line bg-white', device === 'mobile' ? 'w-[375px]' : 'w-full')} />
                : <div className="h-[560px] w-full overflow-y-auto rounded-lg border border-line bg-white p-5 font-[Arial,sans-serif] text-[14px] leading-relaxed whitespace-pre-wrap text-neutral-800">{prev?.text}</div>}
            </div>
          </Card>
          {spam && (
            <Card>
              <CardHeader title={<span className="flex items-center gap-2"><ShieldCheck className="size-4" />Проверка на спам</span>} actions={<Badge tone={gradeTone}>{spam.score}/100 · {gradeName}</Badge>} />
              <div className="space-y-2 px-5 py-4">
                {spam.tips.map((x, i) => (
                  <div key={i} className="flex gap-2 text-[13px]">
                    {x.level === 'bad' || x.level === 'high' ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-500" /> : x.level === 'warn' || x.level === 'mid' ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" /> : x.level === 'ok' ? <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-500" /> : <Info className="mt-0.5 size-4 shrink-0 text-ink-3" />}
                    <span className="text-ink-2">{x.msg}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
      <TestSend open={test} onClose={() => setTest(false)} tpl={t} />
    </>
  );
}
