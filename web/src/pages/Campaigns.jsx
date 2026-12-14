import { Link, useNavigate } from 'react-router-dom';
import { Plus, Send, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { get, post, fmt } from '../lib/api';
import { CAMPAIGN_STATUS } from '../lib/labels';
import { Card, Badge, Button, Loading, Empty, Progress, PageHeader, useAsync } from '../components/ui';

export default function Campaigns() {
  const nav = useNavigate();
  const { data, loading } = useAsync(() => get('/campaigns'));
  if (loading) return <Loading />;
  return (
    <>
      <PageHeader title="Кампании" sub="Кому, какие письма, с каких ящиков и когда" actions={<Link to="/campaigns/new"><Button variant="primary" icon={Plus}>Новая кампания</Button></Link>} />
      {!data.length ? <Card><Empty seven="hello" title="Кампаний пока нет" text="Кампания — это аудитория, цепочка писем и расписание. Создайте первую." action={<Link to="/campaigns/new"><Button variant="primary" icon={Plus}>Создать кампанию</Button></Link>} /></Card> : (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[1fr_120px_200px_90px_90px_40px] gap-4 border-b border-line px-5 py-2.5 text-xs font-medium text-ink-3 md:grid">
            <span>Кампания</span><span>Статус</span><span>Прогресс</span><span className="text-right">Ответили</span><span className="text-right">Отклик</span><span />
          </div>
          {data.map(c => (
            <div key={c.id} className="row-hover grid cursor-pointer grid-cols-1 gap-2 border-b border-line px-5 py-4 last:border-0 md:grid-cols-[1fr_120px_200px_90px_90px_40px] md:items-center md:gap-4" onClick={() => nav(`/campaigns/${c.id}`)}>
              <div className="min-w-0"><div className="truncate text-sm font-medium">{c.name}</div><div className="mt-0.5 text-xs text-ink-3">{c.steps} {c.steps === 1 ? 'письмо' : c.steps < 5 ? 'письма' : 'писем'} · {c.mailbox_ids.length} ящ. · создана {fmt.date(c.created_at)}</div></div>
              <div><Badge tone={CAMPAIGN_STATUS[c.status][1]} dot>{CAMPAIGN_STATUS[c.status][0]}</Badge></div>
              <div className="flex items-center gap-2"><Progress value={c.stats.total ? c.stats.contacted / c.stats.total : 0} className="flex-1" /><span className="w-20 text-right text-xs text-ink-2 tabular">{fmt.n(c.stats.contacted)}/{fmt.n(c.stats.total)}</span></div>
              <div className="text-sm tabular md:text-right">{fmt.n(c.stats.replied)}</div>
              <div className="text-sm tabular text-ink-2 md:text-right">{fmt.pct(c.stats.replyRate)}</div>
              <div onClick={e => e.stopPropagation()}><Button variant="ghost" size="icon" icon={Copy} title="Дублировать" onClick={async () => { const r = await post(`/campaigns/${c.id}/duplicate`); toast.success('Копия создана'); nav(`/campaigns/${r.id}/edit`); }} /></div>
            </div>
          ))}
        </Card>
      )}
    </>
  );
}
