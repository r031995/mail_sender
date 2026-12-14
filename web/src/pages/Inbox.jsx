import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Inbox as InboxIcon, RefreshCw, Send, Phone, ArrowLeft, ThumbsUp, Clock, ThumbsDown, Search } from 'lucide-react';
import { toast } from 'sonner';
import { get, post, patch, fmt } from '../lib/api';
import { LABELS } from '../lib/labels';
import { Card, Button, Badge, Loading, Empty, Textarea, Input, Tabs, PageHeader, cx, useAsync } from '../components/ui';

const LABEL_ICONS = { interested: ThumbsUp, later: Clock, refused: ThumbsDown };

function Thread({ item, onChanged, onBack }) {
  const { data: contact, loading, reload } = useAsync(() => get(`/contacts/${item.contact_id}`), [item.contact_id]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [label, setLabel] = useState(item.label);
  useEffect(() => { setLabel(item.label); setText(''); }, [item.id]);
  const setL = async l => {
    const v = label === l ? null : l; setLabel(v);
    await patch(`/messages/${item.id}`, { label: v });
    if (v === 'refused') toast('Контакт отмечен как «отказ», писем ему больше не будет');
    onChanged();
  };
  const reply = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { await post('/inbox/reply', { messageId: item.id, text }); toast.success('Ответ отправлен'); setText(''); reload(); onChanged(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <button onClick={onBack} className="mb-1 inline-flex items-center gap-1 text-[13px] text-ink-2 lg:hidden"><ArrowLeft className="size-3.5" />Назад</button>
          <Link to={`/contacts?open=${item.contact_id}`} className="block truncate text-[15px] font-semibold hover:underline">{item.company || item.email}</Link>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-ink-3">
            <span>{item.email}</span>{item.phone && <a href={`tel:${item.phone}`} className="inline-flex items-center gap-1 hover:text-ink"><Phone className="size-3" />{item.phone}</a>}{item.type && <span>{item.type}</span>}
          </div>
        </div>
        <div className="flex shrink-0 gap-1.5">
          {Object.entries(LABELS).map(([k, [name]]) => {
            const Icon = LABEL_ICONS[k];
            return <Button key={k} size="sm" variant={label === k ? 'primary' : 'secondary'} icon={Icon} onClick={() => setL(k)}><span className="hidden sm:inline">{name}</span></Button>;
          })}
        </div>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto bg-panel-2/40 px-5 py-5">
        {loading ? <Loading /> : contact.messages.map(m => (
          <div key={m.id} className={cx('max-w-[85%] rounded-xl border px-4 py-3 text-sm', m.direction === 'in' ? 'border-line bg-panel' : 'ml-auto border-accent/20 bg-accent-soft')}>
            <div className="mb-1.5 flex items-center justify-between gap-4 text-xs text-ink-3">
              <span className="truncate">{m.direction === 'in' ? 'Клиент' : ['Вы', m.from_addr].filter(Boolean).join(' · ')}{m.campaign ? ` · ${m.campaign}` : ''}</span>
              <span className="shrink-0 tabular">{fmt.dt(m.at)}</span>
            </div>
            {m.subject && <div className="mb-1 font-medium">{m.subject}</div>}
            <div className="whitespace-pre-wrap break-words leading-relaxed text-ink-2">{(m.body_text || '').trim().slice(0, 4000)}</div>
            {m.status === 'bounced' && <Badge tone="red" className="mt-2">Не доставлено</Badge>}
          </div>
        ))}
      </div>
      <div className="border-t border-line p-4">
        <Textarea rows={4} placeholder="Ответить клиенту… Письмо уйдёт с того же ящика в ту же переписку." value={text} onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) reply(); }} />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-xs text-ink-3">Ctrl+Enter — отправить</span>
          <Button variant="primary" icon={Send} loading={busy} disabled={!text.trim()} onClick={reply}>Отправить</Button>
        </div>
      </div>
    </div>
  );
}

export default function InboxPage() {
  const [sp, setSp] = useSearchParams();
  const [label, setLabel] = useState('');
  const [unread, setUnread] = useState(false);
  const [q, setQ] = useState('');
  const [qd, setQd] = useState('');
  useEffect(() => { const t = setTimeout(() => setQd(q), 250); return () => clearTimeout(t); }, [q]);
  const { data, loading, reload, setData } = useAsync(() => get(`/inbox?label=${label}${unread ? '&unread=1' : ''}&q=${encodeURIComponent(qd)}`), [label, unread, qd]);
  const [checking, setChecking] = useState(false);
  const openId = +sp.get('open') || null;
  const open = data?.items.find(i => i.id === openId);

  const select = async item => {
    setSp({ open: item.id });
    if (!item.is_read) { setData(d => ({ ...d, items: d.items.map(i => i.id === item.id ? { ...i, is_read: 1 } : i) })); await patch(`/messages/${item.id}`, { is_read: true }); window.dispatchEvent(new Event('inbox:changed')); }
  };
  const check = async () => {
    setChecking(true);
    try { const r = await post('/inbox/check'); toast.success(r?.found ? `Новых писем: ${r.found}` : 'Новых ответов нет'); reload(); }
    catch (e) { toast.error(e.message); } finally { setChecking(false); }
  };
  const cnt = k => data?.counts.find(c => c.label === k)?.n || 0;
  const all = data?.counts.reduce((a, c) => a + c.n, 0) || 0;

  return (
    <>
      <PageHeader title="Входящие" sub="Ответы клиентов со всех ящиков" actions={<Button icon={RefreshCw} loading={checking} onClick={check}>Проверить почту</Button>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={label} onChange={setLabel} items={[['', 'Все', all], ['none', 'Без метки', cnt('none')], ['interested', 'Интересно', cnt('interested')], ['later', 'Позже', cnt('later')], ['refused', 'Отказ', cnt('refused')]]} />
        <button onClick={() => setUnread(u => !u)} className={cx('press rounded-lg border px-3 py-1.5 text-[13px]', unread ? 'border-accent bg-accent-soft' : 'border-line text-ink-2')}>Только непрочитанные</button>
        <div className="relative ml-auto w-full sm:w-64"><Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-ink-3" /><Input className="pl-9" placeholder="Поиск" value={q} onChange={e => setQ(e.target.value)} /></div>
      </div>
      <Card className="grid h-[calc(100dvh-230px)] min-h-[480px] overflow-hidden lg:grid-cols-[380px_1fr]">
        <div className={cx('overflow-y-auto border-line lg:border-r', open && 'hidden lg:block')}>
          {loading && !data ? <Loading /> : !data.items.length ? <Empty icon={InboxIcon} title="Писем нет" text="Ответы клиентов появятся здесь. Почта проверяется автоматически." /> : data.items.map(i => (
            <button key={i.id} onClick={() => select(i)} className={cx('row-hover block w-full border-b border-line px-4 py-3 text-left', open?.id === i.id && 'bg-accent-soft')}>
              <div className="flex items-center justify-between gap-2">
                <span className={cx('flex min-w-0 items-center gap-2 truncate text-sm', !i.is_read && 'font-semibold')}>{!i.is_read && <span className="size-2 shrink-0 rounded-full bg-accent" />}<span className="truncate">{i.company || i.email}</span></span>
                <span className="shrink-0 text-xs text-ink-3 tabular">{fmt.ago(i.at)}</span>
              </div>
              <div className="mt-0.5 truncate text-[13px] text-ink-2">{i.subject}</div>
              <div className="mt-0.5 line-clamp-2 text-xs text-ink-3">{i.body}</div>
              {i.label && <Badge tone={LABELS[i.label][1]} className="mt-1.5">{LABELS[i.label][0]}</Badge>}
            </button>
          ))}
        </div>
        <div className={cx('min-h-0', !open && 'hidden lg:block')}>
          {open ? <Thread item={open} onChanged={reload} onBack={() => setSp({})} /> : <div className="grid h-full place-items-center text-sm text-ink-3">Выберите письмо слева</div>}
        </div>
      </Card>
    </>
  );
}
