import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus, Copy, Trash2, LayoutTemplate, AlignLeft, Pencil, ExternalLink, Monitor, Smartphone, Shuffle, Search, ArrowLeft, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { get, post, del, fmt } from '../lib/api';
import { Card, Button, Badge, Loading, Empty, PageHeader, Input, Tabs, Confirm, Spinner, useAsync, cx } from '../components/ui';

// Короткая выдержка из письма для списка: первый вариант из {а|б}, без приветствия и переменных
function excerpt(t) {
  let x = t.format === 'html' ? (t.blocks || []).filter(b => ['heading', 'text'].includes(b.type)).map(b => b.text).join('\n') : t.body_text || '';
  x = x.replace(/\{\{\s*\w+\s*\|([^}]*)\}\}/g, '$1').replace(/\{\{[^}]*\}\}/g, '').replace(/\{([^{}|]*)\|[^{}]*\}/g, '$1').replace(/\*\*/g, '');
  return x.split(/\n+/).map(l => l.trim()).filter(l => l && !/^(здравствуйте|добрый день)/i.test(l)).join(' ').replace(/^(Здравствуйте|Добрый день)[^!]*!\s*/i, '').slice(0, 90) || 'Пустое письмо';
}
const byName = (a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true });
const GRADE = { good: ['green', 'хорошо'], ok: ['amber', 'есть замечания'], bad: ['red', 'риск спама'] };

// Предпросмотр письма: тема, отправитель и само письмо так, как его увидит получатель
function useRender(tpl, seed) {
  const [r, setR] = useState(null);
  useEffect(() => {
    if (!tpl) return; let live = true; setR(null);
    post('/templates/preview', { template: tpl }).then(x => live && setR(x)).catch(e => live && setR({ error: e.message }));
    return () => { live = false; };
  }, [tpl?.id, tpl?.updated_at, seed]);
  return r;
}

function Letter({ tpl, r, device, tall }) {
  if (!r) return <div className="grid h-96 place-items-center"><Spinner /></div>;
  if (r.error) return <div className="p-6 text-sm text-red-600">{r.error}</div>;
  return tpl.format === 'html'
    ? <iframe title="Предпросмотр письма" srcDoc={r.html} className={cx('mx-auto block rounded-lg border border-line bg-white', tall ? 'h-[calc(100vh-180px)]' : 'h-[620px]', device === 'mobile' ? 'w-[375px]' : 'w-full')} />
    : <div className={cx('mx-auto overflow-y-auto rounded-lg border border-line bg-white p-6 font-[Arial,sans-serif] text-[14px] leading-relaxed whitespace-pre-wrap text-neutral-800', tall ? 'h-[calc(100vh-180px)]' : 'h-[620px]', device === 'mobile' ? 'w-[375px]' : 'w-full max-w-[680px]')}>{r.text}</div>;
}

function Preview({ t, onBack, onDeleted }) {
  const nav = useNavigate();
  const [device, setDevice] = useState('desktop'); const [seed, setSeed] = useState(0); const [ask, setAsk] = useState(false);
  const r = useRender(t, seed);
  const grade = r?.spam && GRADE[r.spam.grade];
  return (
    <Card className="min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          {onBack && <button onClick={onBack} className="mb-2 inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink lg:hidden"><ArrowLeft className="size-3.5" />Все письма</button>}
          <h2 className="text-[22px] leading-tight">{t.name}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
            <Badge tone={t.format === 'html' ? 'violet' : 'gray'}>{t.format === 'html' ? 'С дизайном' : 'Простой текст'}</Badge>
            {grade && <Badge tone={grade[0]}><ShieldCheck className="size-3" />{r.spam.score}/100, {grade[1]}</Badge>}
            <span>{t.used ? `Используется в ${t.used} ${t.used === 1 ? 'кампании' : 'кампаниях'}` : 'Не используется'}</span>
            <span>Изменено {fmt.date(t.updated_at)}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="icon" variant="ghost" icon={Copy} title="Дублировать" onClick={async () => { const x = await post(`/templates/${t.id}/duplicate`); toast.success('Копия создана'); nav(`/templates/${x.id}`); }} />
          <Button size="icon" variant="ghost" icon={Trash2} title="Удалить" onClick={() => setAsk(true)} />
          <Button icon={ExternalLink} onClick={() => window.open(`/preview/${t.id}`, '_blank', 'noopener')}>В новом окне</Button>
          <Button variant="primary" icon={Pencil} onClick={() => nav(`/templates/${t.id}`)}>Редактировать</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-panel-2/50 px-5 py-2.5">
        <div className="min-w-0 text-[13px]">
          <span className="text-ink-3">Тема: </span><span className="font-semibold">{r?.subject || '…'}</span>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" icon={Shuffle} onClick={() => setSeed(s => s + 1)} title="Слова в {фигурных|скобках} выбираются случайно для каждого получателя">Другой вариант</Button>
          <Tabs value={device} onChange={setDevice} items={[['desktop', <Monitor key="d" className="size-4" aria-label="Компьютер" />], ['mobile', <Smartphone key="m" className="size-4" aria-label="Телефон" />]]} />
        </div>
      </div>
      <div className="bg-panel-2/40 p-4"><Letter tpl={t} r={r} device={device} /></div>
      <Confirm open={ask} onClose={() => setAsk(false)} danger title="Удалить письмо?" confirmText="Удалить"
        text={t.used ? 'Письмо используется в кампании, поэтому удалить его нельзя. Сначала уберите его из цепочки.' : `«${t.name}» будет удалено без возможности восстановить.`}
        onConfirm={async () => { try { await del(`/templates/${t.id}`); toast.success('Удалено'); onDeleted(); } catch (e) { toast.error(e.message); } }} />
    </Card>
  );
}

function Row({ t, active, onClick }) {
  return (
    <button onClick={onClick} aria-current={active || undefined}
      className={cx('press relative flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left', active ? 'part' : 'hover:bg-panel-2')}>
      {active && <span className="absolute inset-y-2.5 left-0 w-[2px] rounded-full bg-accent" />}
      {t.format === 'html' ? <LayoutTemplate className="mt-0.5 size-4 shrink-0 text-ink-3" /> : <AlignLeft className="mt-0.5 size-4 shrink-0 text-ink-3" />}
      <div className="min-w-0 flex-1">
        <div className={cx('truncate text-sm', active ? 'font-semibold' : 'font-medium')}>{t.name}</div>
        <div className="mt-0.5 line-clamp-2 text-xs leading-snug text-ink-3">{excerpt(t)}</div>
      </div>
      {t.used > 0 && <span className="mt-0.5 shrink-0 rounded-full bg-accent-soft px-1.5 text-[11px] leading-5 font-semibold text-accent" title="Используется в кампаниях">{t.used}</span>}
    </button>
  );
}

export default function Templates() {
  const nav = useNavigate(); const [sp, setSp] = useSearchParams();
  const { data, loading, reload } = useAsync(() => get('/templates'));
  const [q, setQ] = useState('');
  const kind = sp.get('kind') || 'all';
  const list = useMemo(() => (data || []).filter(t => (kind === 'all' || t.format === kind) && (!q || `${t.name} ${t.subjects}`.toLowerCase().includes(q.toLowerCase()))).sort(byName), [data, kind, q]);
  const groups = [['plain', 'Простой текст'], ['html', 'С дизайном']].map(([f, n]) => [n, list.filter(t => t.format === f)]).filter(([, l]) => l.length);
  const selId = Number(sp.get('id')) || null;
  const sel = (data || []).find(t => t.id === selId) || (window.matchMedia?.('(min-width: 1024px)').matches ? groups[0]?.[1][0] : null);
  const pick = (id, extra = {}) => setSp(p => { const n = new URLSearchParams(p); id ? n.set('id', id) : n.delete('id'); Object.entries(extra).forEach(([k, v]) => v ? n.set(k, v) : n.delete(k)); return n; }, { replace: true });
  if (loading) return <Loading />;
  return (
    <>
      <PageHeader title="Письма" sub="Шаблоны для кампаний. Выберите письмо слева, чтобы посмотреть, как его увидит получатель."
        actions={<>
          <Button icon={AlignLeft} onClick={() => nav('/templates/new?format=plain')}>Простое письмо</Button>
          <Button variant="primary" icon={LayoutTemplate} onClick={() => nav('/templates/new?format=html')}>Письмо с дизайном</Button>
        </>} />
      {!data.length ? <Card><Empty seven="repair" title="Писем пока нет" text="Создайте простое письмо для первого касания или письмо с дизайном." action={<Link to="/templates/new"><Button variant="primary" icon={Plus}>Создать</Button></Link>} /></Card> : (
        <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          <Card className={cx('p-2 lg:sticky lg:top-4', sel && 'hidden lg:block')}>
            <div className="space-y-2 p-1.5 pb-2">
              <Tabs value={kind} onChange={k => pick(null, { kind: k === 'all' ? '' : k })} items={[['all', 'Все', data.length], ['plain', 'Текст', data.filter(t => t.format === 'plain').length], ['html', 'Дизайн', data.filter(t => t.format === 'html').length]]} />
              <div className="relative"><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" /><Input value={q} onChange={e => setQ(e.target.value)} placeholder="Поиск по названию и теме" className="pl-9" /></div>
            </div>
            <nav className="max-h-[calc(100vh-260px)] overflow-y-auto" aria-label="Список писем">
              {groups.map(([name, items]) => (
                <div key={name} className="mb-2">
                  <div className="px-3 pt-2 pb-1 text-[13px] font-medium text-ink-3">{name}</div>
                  {items.map(t => <Row key={t.id} t={t} active={sel?.id === t.id} onClick={() => pick(t.id)} />)}
                </div>
              ))}
              {!list.length && <div className="px-3 py-8 text-center text-sm text-ink-3">Ничего не найдено</div>}
            </nav>
          </Card>
          {sel ? <Preview key={sel.id} t={sel} onBack={() => pick(null)} onDeleted={() => { pick(null); reload(); }} />
            : <Card className="hidden lg:block"><Empty seven="repair" title="Выберите письмо" text="Слева список писем. Нажмите на любое, чтобы посмотреть его." /></Card>}
        </div>
      )}
    </>
  );
}

// Отдельное окно: письмо целиком, как у получателя
export function TemplatePreviewPage() {
  const { id } = useParams();
  const [t, setT] = useState(null); const [err, setErr] = useState(''); const [device, setDevice] = useState('desktop'); const [seed, setSeed] = useState(0);
  useEffect(() => { get(`/templates/${id}`).then(setT).catch(e => setErr(e.message)); }, [id]);
  const r = useRender(t, seed);
  useEffect(() => { if (t) document.title = `${t.name}: предпросмотр`; }, [t]);
  if (err) return <div className="grid h-full place-items-center p-6 text-sm text-ink-2">Не удалось открыть письмо: {err}. Войдите в сервис и попробуйте ещё раз.</div>;
  if (!t) return <Loading />;
  return (
    <div className="min-h-full bg-panel-2/40">
      <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-bg/90 px-5 py-3 backdrop-blur">
        <div className="min-w-0">
          <h1 className="truncate text-[20px] leading-tight">{t.name}</h1>
          <div className="mt-0.5 truncate text-[13px] text-ink-3">Тема: <span className="font-semibold text-ink">{r?.subject || '…'}</span></div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" icon={Shuffle} onClick={() => setSeed(s => s + 1)}>Другой вариант</Button>
          <Tabs value={device} onChange={setDevice} items={[['desktop', <Monitor key="d" className="size-4" aria-label="Компьютер" />], ['mobile', <Smartphone key="m" className="size-4" aria-label="Телефон" />]]} />
          <Link to={`/templates/${t.id}`}><Button variant="primary" icon={Pencil}>Редактировать</Button></Link>
        </div>
      </header>
      <main className="mx-auto max-w-[760px] p-4"><Letter tpl={t} r={r} device={device} tall /></main>
    </div>
  );
}
