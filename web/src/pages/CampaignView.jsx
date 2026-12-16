import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pause, Play, Square, Pencil, RefreshCw, Trash2, Mail, CornerDownRight, ExternalLink, Repeat } from 'lucide-react';
import { toast } from 'sonner';
import AudienceNote from '../components/AudienceNote';
import { get, post, del, fmt } from '../lib/api';
import { CAMPAIGN_STATUS, ENROLL_STATUS, DAYS } from '../lib/labels';
import { Card, CardHeader, Button, Badge, Stat, Loading, PageHeader, Progress, Tabs, Confirm, Empty, useAsync, celebrate, Modal, Toggle } from '../components/ui';

function Bars({ days }) {
  const map = {};
  for (const d of days) { map[d.d] = map[d.d] || { out: 0, in: 0 }; map[d.d][d.direction] += d.n; }
  const keys = Object.keys(map).sort().slice(-30);
  if (!keys.length) return <div className="px-5 py-10 text-center text-sm text-ink-3">Писем ещё не было</div>;
  const max = Math.max(...keys.map(k => map[k].out), 1);
  return (
    <div className="flex h-36 items-end gap-1 px-5 pt-4 pb-3">
      {keys.map(k => (
        <div key={k} className="group relative flex h-full max-w-6 flex-1 flex-col justify-end" title={`${fmt.date(k)}: отправлено ${map[k].out}, ответов ${map[k].in}`}>
          <div className="rounded-t bg-accent/80" style={{ height: `${(map[k].out / max) * 100}%`, minHeight: 2 }} />
          {map[k].in > 0 && <div className="mt-0.5 h-1 rounded bg-accent/45" />}
        </div>
      ))}
    </div>
  );
}

function Recipients({ id }) {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, loading } = useAsync(() => get(`/campaigns/${id}/recipients?status=${status}&page=${page}`), [status, page]);
  const nav = useNavigate();
  const tabs = [['', 'Все'], ['waiting', 'Ждут'], ['sequence', 'В цепочке'], ['replied', 'Ответили'], ['refused', 'Отказ'], ['bounced', 'Не доставлено'], ['done', 'Пройдено']];
  return (
    <Card>
      <CardHeader title="Получатели" actions={<div className="hidden md:block"><Tabs value={status} onChange={v => { setStatus(v); setPage(1); }} items={tabs} /></div>} />
      <div className="px-3 py-2 md:hidden"><Tabs value={status} onChange={v => { setStatus(v); setPage(1); }} items={tabs.slice(0, 4)} /></div>
      {loading ? <Loading /> : !data.items.length ? <Empty seven="waiting" title="Пусто" text="Здесь пока никого нет." /> : (
        <div>
          {data.items.map(e => {
            const st = e.status === 'active' && e.step === 0 ? ['Ждёт', 'gray'] : e.status === 'active' ? [`Шаг ${e.step + 1}`, 'violet'] : ENROLL_STATUS[e.status] || [e.status, 'gray'];
            return (
              <div key={e.id} className="row-hover grid cursor-pointer grid-cols-[1fr_auto] items-center gap-3 border-b border-line px-5 py-3 text-sm last:border-0 md:grid-cols-[1fr_180px_130px_120px]" onClick={() => nav(`/contacts?open=${e.contact_id}`)}>
                <div className="min-w-0"><div className="truncate font-medium">{e.company || e.email}</div><div className="truncate text-xs text-ink-3">{e.email}{e.type ? `, ${e.type}` : ''}</div></div>
                <div className="hidden truncate text-xs text-ink-2 md:block">{e.mailbox || '—'}</div>
                <div><Badge tone={st[1]} dot>{st[0]}</Badge></div>
                <div className="hidden text-right text-xs text-ink-3 tabular md:block">{e.status === 'active' ? (e.next_at ? fmt.ago(e.next_at) : '—') : fmt.dt(e.finished_at)}</div>
              </div>
            );
          })}
          {data.total > 50 && (
            <div className="flex items-center justify-between px-5 py-3 text-sm text-ink-2">
              <span className="tabular">{(page - 1) * 50 + 1}–{Math.min(page * 50, data.total)} из {fmt.n(data.total)}</span>
              <div className="flex gap-2"><Button size="sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>Назад</Button><Button size="sm" disabled={page * 50 >= data.total} onClick={() => setPage(p => p + 1)}>Дальше</Button></div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export default function CampaignView() {
  const { id } = useParams(); const nav = useNavigate();
  const { data: c, loading, reload } = useAsync(() => get(`/campaigns/${id}`), [id]);
  const [confirm, setConfirm] = useState(null);
  const bd = useAsync(() => get(`/campaigns/${id}/breakdown`), [id]);
  const [again, setAgain] = useState({ open: false, onlyUnreplied: true });
  const [busy, setBusy] = useState('');
  if (loading || !c) return <Loading />;
  const act = async (what, msg, party) => {
    setBusy(what);
    try {
      const r = await post(`/campaigns/${id}/${what}`); const text = typeof msg === 'function' ? msg(r) : msg;
      if (r.added === 0 && (what === 'start' || what === 'refresh')) toast('Новых получателей нет — причины ниже, под цифрами');
      else party ? celebrate(toast, text) : toast.success(text);
      reload(); bd.reload();
    }
    catch (e) { toast.error(e.message); } finally { setBusy(''); }
  };
  const s = c.stats; const [label, tone] = CAMPAIGN_STATUS[c.status];
  const sch = c.schedule;
  const maxFunnel = Math.max(...c.funnel.map(f => f.sent), 1);
  return (
    <>
      <PageHeader
        back={<Link to="/campaigns" className="mb-2 inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink"><ArrowLeft className="size-3.5" />Кампании</Link>}
        title={<span className="flex items-center gap-3">{c.name}<Badge tone={tone} dot>{label}</Badge></span>}
        sub={`${sch.days.map(d => DAYS[d]).join(', ')}, ${sch.start}–${sch.end}, пауза ${sch.delayMin}–${sch.delayMax} мин`}
        actions={<>
          {c.status === 'running' && <Button icon={Pause} loading={busy === 'pause'} onClick={() => act('pause', 'Кампания на паузе')}>Пауза</Button>}
          {(c.status === 'paused' || c.status === 'draft') && <Button variant="success" icon={Play} loading={busy === 'start'} onClick={() => setConfirm('start')}>{c.status === 'draft' ? 'Запустить' : 'Продолжить'}</Button>}
          {c.status !== 'done' && <Button icon={RefreshCw} title="Добавить новых контактов из аудитории" loading={busy === 'refresh'} onClick={() => act('refresh', r => `Добавлено получателей: ${r.added}`)}>Обновить аудиторию</Button>}
          <Button icon={Repeat} onClick={() => setAgain({ open: true, onlyUnreplied: true })}>Отправить повторно</Button>
          <Link to={`/campaigns/${id}/edit`}><Button icon={Pencil}>Изменить</Button></Link>
          {c.status !== 'done' && c.status !== 'draft' && <Button variant="ghost" icon={Square} onClick={() => setConfirm('stop')}>Завершить</Button>}
          {c.status !== 'running' && <Button variant="ghost" size="icon" icon={Trash2} title="Удалить" onClick={() => setConfirm('delete')} />}
        </>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="В аудитории" value={fmt.n(s.total)} sub={`ждут первого письма: ${fmt.n(s.waiting)}`} />
        <Stat label="Написали" value={fmt.n(s.contacted)} sub={`всего писем: ${fmt.n(s.sent)}`} />
        <Stat label="Ответили" value={fmt.n(s.replied)} sub={`отклик ${fmt.pct(s.replyRate)}`} tone="text-accent" />
        <Stat label="Отказались" value={fmt.n(s.refused)} sub="больше не пишем" />
        <Stat label="Не доставлено" value={fmt.n(s.bounced)} sub={s.contacted ? fmt.pct(s.bounced / s.contacted) : '—'} tone={s.contacted && s.bounced / s.contacted > 0.05 ? 'text-red-600' : ''} />
      </div>
      <Progress className="mt-4" value={s.total ? s.contacted / s.total : 0} />
      {bd.data && bd.data.willAdd === 0 && s.waiting === 0 && c.status !== 'done' && <div className="mt-4"><AudienceNote b={bd.data} skipDays={c.skip_contacted_days} inCampaign /></div>}

      <div className="mt-6 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader title="Цепочка писем" sub="Сколько отправлено и сколько ответили на каждом шаге" />
          <div className="divide-y divide-line">
            {c.funnel.map((f, i) => (
              <div key={i} className="px-5 py-3.5">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <div className="flex min-w-0 items-center gap-2">
                    {i === 0 ? <Mail className="size-4 shrink-0 text-ink-3" /> : <CornerDownRight className="size-4 shrink-0 text-ink-3" />}
                    {f.variants ? <span className="truncate font-medium">{f.variants.length} {f.variants.length < 5 ? 'варианта' : 'вариантов'} по очереди</span>
                      : c.steps[i]?.template_id
                      ? <a href={`/templates/${c.steps[i].template_id}`} target="_blank" rel="noopener" title="Открыть письмо в новой вкладке" className="group/tpl inline-flex min-w-0 items-center gap-1.5 font-medium hover:text-accent hover:underline"><span className="truncate">{f.name}</span><ExternalLink className="size-3.5 shrink-0 text-ink-3 group-hover/tpl:text-accent" /></a>
                      : <span className="truncate font-medium">Письмо не выбрано</span>}
                    {i > 0 && <span className="shrink-0 text-xs text-ink-3">через {c.steps[i]?.delay_days} дн.</span>}
                  </div>
                  <span className="shrink-0 text-xs text-ink-2 tabular">{fmt.n(f.sent)} отпр., <span className="text-accent">{fmt.n(f.replied)} отв.</span></span>
                </div>
                <Progress className="mt-2" value={f.sent / maxFunnel} />
                {f.variants && <ul className="mt-2.5 flex flex-col gap-1.5 border-l border-line pl-3 ml-2">
                  {f.variants.map((v, k) => (
                    <li key={v.id} className="flex items-center justify-between gap-3 text-[13px]">
                      <a href={`/templates/${v.id}`} target="_blank" rel="noopener" title="Открыть письмо в новой вкладке" className="group/tpl inline-flex min-w-0 items-center gap-1.5 text-ink-2 hover:text-accent hover:underline"><span className="shrink-0 text-ink-3 tabular">{k + 1}.</span><span className="truncate">{v.name}</span><ExternalLink className="size-3 shrink-0 text-ink-3 group-hover/tpl:text-accent" /></a>
                      <span className="shrink-0 text-xs text-ink-2 tabular">{fmt.n(v.sent)} отпр., <span className="text-accent">{fmt.n(v.replied)} отв.</span>{v.sent > 0 && <b className="ml-1.5 text-ink">{fmt.pct(v.replied / v.sent)}</b>}</span>
                    </li>
                  ))}
                </ul>}
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <CardHeader title="По дням" sub="Синие — отправлено, зелёная черта — были ответы" />
          <Bars days={c.days} />
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Какая тема работает" sub="Первое письмо, по вариантам темы" />
          {!c.bySubject.length ? <div className="px-5 py-8 text-center text-sm text-ink-3">Данных пока нет</div> : c.bySubject.map(x => (
            <div key={x.subject} className="flex items-center justify-between gap-3 border-b border-line px-5 py-2.5 text-sm last:border-0">
              <span className="min-w-0 truncate">{x.subject}</span>
              <span className="shrink-0 text-xs text-ink-2 tabular">{fmt.n(x.n)}, <b className="text-ink">{fmt.pct(x.n ? x.replied / x.n : 0)}</b></span>
            </div>
          ))}
        </Card>
        <Card>
          <CardHeader title="Кто отвечает" sub="По типу бизнеса" />
          {!c.byType.length ? <div className="px-5 py-8 text-center text-sm text-ink-3">Данных пока нет</div> : c.byType.map(x => (
            <div key={x.type} className="flex items-center justify-between gap-3 border-b border-line px-5 py-2.5 text-sm last:border-0">
              <span className="min-w-0 truncate">{x.type}</span>
              <span className="shrink-0 text-xs text-ink-2 tabular">{fmt.n(x.n)}, <b className="text-ink">{fmt.pct(x.n ? x.replied / x.n : 0)}</b></span>
            </div>
          ))}
        </Card>
      </div>

      <div className="mt-4"><Recipients id={id} /></div>

      <Confirm open={confirm === 'start'} onClose={() => setConfirm(null)} title={c.status === 'draft' ? 'Запустить кампанию?' : 'Продолжить рассылку?'}
        text={`Письма начнут уходить в рабочее окно (${sch.start}–${sch.end}) с паузами ${sch.delayMin}–${sch.delayMax} минут, в пределах лимитов ящиков. Остановить можно в любой момент.`}
        confirmText="Запустить" onConfirm={() => act('start', r => `Запущено, новых получателей: ${r.added}`, true)} />
      <Modal open={again.open} onClose={() => setAgain({ ...again, open: false })} title="Отправить повторно" sub="Те же люди из этой кампании получат цепочку писем заново, с первого письма."
        footer={<><Button onClick={() => setAgain({ ...again, open: false })}>Отмена</Button><Button variant="primary" icon={Repeat} loading={busy === 'restart'} onClick={async () => {
          setBusy('restart');
          try { const r = await post(`/campaigns/${id}/restart`, { onlyUnreplied: again.onlyUnreplied }); toast.success(r.added ? `Снова в очереди: ${r.added}. ${c.status === 'running' ? 'Письма уже начнут уходить.' : 'Нажмите «Продолжить», чтобы начать.'}` : 'Некого добавить — причины под цифрами'); setAgain({ ...again, open: false }); reload(); bd.reload(); }
          catch (e) { toast.error(e.message); } finally { setBusy(''); }
        }}>Поставить в очередь</Button></>}>
        <div className="space-y-4 text-sm">
          <Toggle checked={again.onlyUnreplied} onChange={v => setAgain({ ...again, onlyUnreplied: v })} label="Только тем, кто не ответил" />
          <ul className="list-disc space-y-1 pl-5 text-[13px] text-ink-2">
            <li>Правило «не писать тем, кому писали за {c.skip_contacted_days} дн.» здесь не действует: вы сами решили написать снова.</li>
            <li>Отписавшимся и несуществующим адресам письма не уйдут никогда. Свой тестовый адрес можно вернуть в карточке контакта (статус «Активен»).</li>
            <li>Получатели, которые ещё в очереди, останутся на своём месте.</li>
          </ul>
        </div>
      </Modal>
      <Confirm open={confirm === 'stop'} onClose={() => setConfirm(null)} title="Завершить кампанию?" danger
        text="Оставшиеся письма не будут отправлены. История и статистика сохранятся." confirmText="Завершить" onConfirm={() => act('stop', 'Кампания завершена')} />
      <Confirm open={confirm === 'delete'} onClose={() => setConfirm(null)} title="Удалить кампанию?" danger
        text="Кампания и её очередь будут удалены. Отправленные письма останутся в истории контактов." confirmText="Удалить"
        onConfirm={async () => { await del(`/campaigns/${id}`); toast.success('Удалено'); nav('/campaigns'); }} />
    </>
  );
}
