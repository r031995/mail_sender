import { Link } from 'react-router-dom';
import { Send, Plus, Inbox as InboxIcon, AtSign } from 'lucide-react';
import { get, fmt } from '../lib/api';
import { CAMPAIGN_STATUS, LABELS } from '../lib/labels';
import { Card, CardHeader, Stat, Badge, Button, Loading, Empty, Progress, PageHeader, useAsync, cx } from '../components/ui';

function DailyChart({ days }) {
  const map = {};
  for (let i = 29; i >= 0; i--) { const d = new Date(Date.now() - i * 864e5).toLocaleDateString('sv-SE'); map[d] = { out: 0, in: 0 }; }
  days.forEach(r => { if (map[r.d]) map[r.d][r.direction] = r.n; });
  const rows = Object.entries(map); const max = Math.max(4, ...rows.map(([, v]) => v.out));
  const H = 160, W = 100 / rows.length;
  return (
    <div>
      <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" className="h-44 w-full" role="img" aria-label="Писем в день">
        {[0.25, 0.5, 0.75, 1].map(f => <line key={f} x1="0" x2="100" y1={H - f * (H - 8)} y2={H - f * (H - 8)} stroke="var(--line)" strokeWidth="0.3" vectorEffect="non-scaling-stroke" />)}
        {rows.map(([d, v], i) => {
          const h = (v.out / max) * (H - 8);
          return <g key={d}><title>{`${fmt.date(d)}: отправлено ${v.out}, ответов ${v.in}`}</title>
            <rect x={i * W + W * 0.18} width={W * 0.64} y={H - h} height={Math.max(h, 0.5)} rx="0.6" fill="var(--accent)" opacity={v.out ? 0.85 : 0.15} />
            {v.in > 0 && <circle cx={i * W + W / 2} cy={Math.max(6, H - h - 6)} r="1.6" fill="#10b981" />}
          </g>;
        })}
      </svg>
      <div className="mt-2 flex justify-between text-[11px] text-ink-3 tabular"><span>{fmt.date(rows[0][0])}</span><span>{fmt.date(rows[14][0])}</span><span>сегодня</span></div>
      <div className="mt-3 flex gap-4 text-xs text-ink-2"><span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-accent" />Отправлено</span><span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-emerald-500" />Были ответы</span></div>
    </div>
  );
}

export default function Dashboard() {
  const { data, loading } = useAsync(() => get('/dashboard'));
  if (loading || !data) return <Loading />;
  const t = data.totals;
  return (
    <>
      <PageHeader title="Обзор" sub="Как идут рассылки и кто ответил" actions={<Link to="/campaigns/new"><Button variant="primary" icon={Plus}>Новая кампания</Button></Link>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Отправлено писем" value={fmt.n(t.sent)} sub={`${fmt.n(t.contacted)} компаний`} />
        <Stat label="Ответили" value={fmt.n(t.replied)} sub={`отклик ${fmt.pct(t.replyRate)}`} tone="text-emerald-600 dark:text-emerald-400" />
        <Stat label="В очереди" value={fmt.n(t.queue)} sub="ждут первого письма" />
        <Stat label="Не доставлено" value={fmt.n(t.bounced)} sub={`отказов: ${fmt.n(t.refused)}`} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader title="Писем в день" sub="Последние 30 дней" /><div className="p-5"><DailyChart days={data.days} /></div></Card>
        <Card>
          <CardHeader title="Ящики сегодня" actions={<Link to="/mailboxes" className="text-[13px] text-accent">Все</Link>} />
          <div className="divide-y divide-line">
            {data.mailboxes.length ? data.mailboxes.map(m => (
              <div key={m.id} className="px-5 py-3.5">
                <div className="flex items-center justify-between gap-2 text-sm"><span className="truncate font-medium">{m.email}</span>
                  {m.health !== 'ok' ? <Badge tone="red" dot>Пауза</Badge> : !m.enabled ? <Badge>Выключен</Badge> : <span className="tabular text-ink-2">{m.sent_today}/{m.limit_today}</span>}</div>
                <Progress value={m.limit_today ? m.sent_today / m.limit_today : 0} className="mt-2" tone={m.health !== 'ok' ? 'bg-red-500' : 'bg-accent'} />
              </div>
            )) : <Empty icon={AtSign} title="Нет ящиков" action={<Link to="/mailboxes"><Button size="sm">Подключить</Button></Link>} />}
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Активные кампании" actions={<Link to="/campaigns" className="text-[13px] text-accent">Все</Link>} />
          {data.campaigns.length ? <div className="divide-y divide-line">{data.campaigns.map(c => (
            <Link key={c.id} to={`/campaigns/${c.id}`} className="row-hover block px-5 py-3.5">
              <div className="flex items-center justify-between gap-3"><span className="truncate text-sm font-medium">{c.name}</span><Badge tone={CAMPAIGN_STATUS[c.status][1]} dot>{CAMPAIGN_STATUS[c.status][0]}</Badge></div>
              <div className="mt-2 flex items-center gap-3"><Progress value={c.total ? c.contacted / c.total : 0} className="flex-1" /><span className="tabular text-xs text-ink-2">{fmt.n(c.contacted)} из {fmt.n(c.total)}</span></div>
              <div className="mt-1.5 text-xs text-ink-3 tabular">Ответили {c.replied} · отклик {fmt.pct(c.replyRate)}</div>
            </Link>))}</div> : <Empty seven="hello" title="Нет активных кампаний" text="Создайте кампанию: выберите, кому писать, какие письма и с каких ящиков." action={<Link to="/campaigns/new"><Button variant="primary" size="sm" icon={Plus}>Создать</Button></Link>} />}
        </Card>
        <Card>
          <CardHeader title="Последние ответы" actions={<Link to="/inbox" className="text-[13px] text-accent">Входящие</Link>} />
          {data.replies.length ? <div className="divide-y divide-line">{data.replies.map(r => (
            <Link key={r.id} to={`/inbox?open=${r.id}`} className="row-hover block px-5 py-3.5">
              <div className="flex items-center gap-2"><span className={cx('truncate text-sm', !r.is_read && 'font-semibold')}>{r.company || r.email}</span>{r.label && <Badge tone={LABELS[r.label]?.[1]}>{LABELS[r.label]?.[0]}</Badge>}<span className="ml-auto shrink-0 text-xs text-ink-3">{fmt.ago(r.at)}</span></div>
              <p className="mt-1 line-clamp-2 text-[13px] text-ink-2">{r.body}</p>
            </Link>))}</div> : <Empty seven="waiting" title="Ответов пока нет" text="Как только кто-то ответит, письмо появится здесь и придёт уведомление в Telegram." />}
        </Card>
      </div>
    </>
  );
}
