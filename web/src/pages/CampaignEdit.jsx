import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2, X, Shuffle, Users, Filter, Mail, Clock, Rocket, CornerDownRight, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import AudienceNote from '../components/AudienceNote';
import { get, post, put, fmt } from '../lib/api';
import { DAYS } from '../lib/labels';
import { Card, CardHeader, Button, Input, Select, Field, Toggle, Badge, Loading, PageHeader, Confirm, cx, celebrate } from '../components/ui';

const EMPTY = { name: '', audience: { lists: [], segments: [] }, mailbox_ids: [], schedule: { days: [1, 2, 3, 4, 5], start: '09:30', end: '17:30', delayMin: 6, delayMax: 18 }, daily_cap: 0, stop_on_reply: true, skip_contacted_days: 30, steps: [{ template_ids: [null], delay_days: 0, as_reply: false }] };

function Chip({ active, onClick, children, color }) {
  return <button type="button" onClick={onClick} className={cx('press inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[13px]', active ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-2 hover:border-ink-3')}>
    {color && <span className="size-2 rounded-full" style={{ background: color }} />}{children}</button>;
}

export default function CampaignEdit() {
  const { id } = useParams(); const nav = useNavigate();
  const [c, setC] = useState(null); const [refs, setRefs] = useState(null); const [count, setCount] = useState(null); const [bd, setBd] = useState(null); const [busy, setBusy] = useState(''); const [ask, setAsk] = useState(false);
  useEffect(() => {
    Promise.all([get('/lists'), get('/segments'), get('/templates'), get('/mailboxes'), id ? get(`/campaigns/${id}`) : null]).then(([lists, segments, templates, mb, camp]) => {
      setRefs({ lists, segments, templates, mailboxes: mb.items });
      setC(camp ? { ...camp, stop_on_reply: !!camp.stop_on_reply, steps: camp.steps.map(s => ({ ...s, as_reply: !!s.as_reply, template_ids: s.template_ids?.length ? s.template_ids : [s.template_id || null] })) } : { ...EMPTY, mailbox_ids: mb.items.filter(m => m.enabled).map(m => m.id), steps: [{ template_ids: [templates.find(t => t.format === 'plain')?.id || null], delay_days: 0, as_reply: false }] });
    });
  }, [id]);
  useEffect(() => { if (!c) return; const t = setTimeout(() => post('/campaigns/audience-count', { audience: c.audience, skip_contacted_days: c.skip_contacted_days, id }).then(r => { setCount(r.count); setBd(r); }), 250); return () => clearTimeout(t); }, [c?.audience, c?.skip_contacted_days]);
  if (!c || !refs) return <Loading />;
  const set = patch => setC(x => ({ ...x, ...patch }));
  const toggleIn = (arr, v) => arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v];
  const setStep = (i, patch) => set({ steps: c.steps.map((s, k) => k === i ? { ...s, ...patch } : s) });
  const started = c.status && c.status !== 'draft';
  const daily = c.mailbox_ids.reduce((a, mid) => a + (refs.mailboxes.find(m => m.id === mid)?.daily_limit || 0), 0);

  const save = async (andStart) => {
    if (!c.name.trim()) return toast.error('Дайте кампании название');
    setBusy(andStart ? 'start' : 'save');
    try {
      let cid = id;
      if (id) await put(`/campaigns/${id}`, c); else cid = (await post('/campaigns', c)).id;
      if (andStart) { const r = await post(`/campaigns/${cid}/start`); celebrate(toast, `Кампания запущена: получателей ${r.added}`); }
      else toast.success('Сохранено');
      nav(`/campaigns/${cid}`);
    } catch (e) { toast.error(e.message); } finally { setBusy(''); }
  };

  return (
    <>
      <PageHeader back={<Link to={id ? `/campaigns/${id}` : '/campaigns'} className="mb-2 inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink"><ArrowLeft className="size-3.5" />Назад</Link>}
        title={id ? 'Настройки кампании' : 'Новая кампания'}
        actions={<>{(!started || c.status === 'paused') && <Button variant="primary" icon={Rocket} loading={busy === 'start'} onClick={() => { if (!c.name.trim()) return toast.error('Дайте кампании название'); setAsk(true); }}>{c.status === 'paused' ? 'Сохранить и продолжить' : 'Сохранить и запустить'}</Button>}<Button loading={busy === 'save'} onClick={() => save(false)}>Сохранить</Button></>} />
      <Confirm open={ask} onClose={() => setAsk(false)} onConfirm={() => save(true)} confirmText={c.status === 'paused' ? 'Да, продолжить' : 'Да, запустить'}
        title={c.status === 'paused' ? 'Продолжить рассылку?' : 'Запустить рассылку?'}
        text={`Письма начнут уходить настоящим компаниям в ближайшее рабочее время по расписанию. Получателей: ${count == null ? '…' : fmt.n(count)}, ящиков: ${c.mailbox_ids.length}, до ${c.daily_cap ? Math.min(c.daily_cap, daily) : daily} писем в день. Остановить можно кнопкой «Пауза» на странице кампании.`} />

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="flex flex-col gap-4">
          <Card className="p-5"><Field label="Название кампании"><Input value={c.name} onChange={e => set({ name: e.target.value })} placeholder="Например: Офисы Минска, декабрь" autoFocus={!id} /></Field></Card>

          <Card>
            <CardHeader title="Кому писать" sub="Выберите списки и сегменты. Получатели объединяются, дубли убираются." actions={count != null && <Badge tone="blue">{id ? `+${fmt.n(count)} новых` : `${fmt.n(count)} получателей`}</Badge>} />
            <div className="flex flex-col gap-4 p-5">
              <div><div className="mb-2 flex items-center gap-1.5 text-[13px] font-medium text-ink-2"><Users className="size-3.5" />Списки</div>
                <div className="flex flex-wrap gap-2">{refs.lists.map(l => <Chip key={l.id} color={l.color} active={c.audience.lists.includes(l.id)} onClick={() => set({ audience: { ...c.audience, lists: toggleIn(c.audience.lists, l.id) } })}>{l.name}<span className="text-ink-3 tabular">{fmt.n(l.active)}</span></Chip>)}
                  {!refs.lists.length && <span className="text-sm text-ink-3">Списков нет. <Link className="text-accent" to="/contacts">Создать</Link></span>}</div></div>
              <div><div className="mb-2 flex items-center gap-1.5 text-[13px] font-medium text-ink-2"><Filter className="size-3.5" />Сегменты</div>
                <div className="flex flex-wrap gap-2">{refs.segments.map(s => <Chip key={s.id} active={c.audience.segments.includes(s.id)} onClick={() => set({ audience: { ...c.audience, segments: toggleIn(c.audience.segments, s.id) } })}>{s.name}<span className="text-ink-3 tabular">{fmt.n(s.count)}</span></Chip>)}
                  {!refs.segments.length && <span className="text-sm text-ink-3">Сегментов нет. Их можно создать в разделе «Контакты».</span>}</div></div>
              <Field label="Не писать тем, кому уже писали за последние N дней" hint="0 — писать всем. Защищает от повторных писем из разных кампаний."><Input type="number" min="0" className="w-32" value={c.skip_contacted_days} onChange={e => set({ skip_contacted_days: +e.target.value })} /></Field>
              <AudienceNote b={bd} skipDays={c.skip_contacted_days} inCampaign={!!id} />
            </div>
          </Card>

          <Card>
            <CardHeader title="Цепочка писем" sub="Первое письмо и напоминания. Кто ответил, дальше писем не получает." />
            <div className="p-5">
              <ol className="flex flex-col gap-3">
                {c.steps.map((s, i) => (
                  <li key={i} className="rounded-xl border border-line p-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="grid size-6 place-items-center rounded-full bg-panel-2 text-xs font-semibold">{i + 1}</span>
                      {i > 0 && <span className="flex items-center gap-2 text-sm text-ink-2">через <Input type="number" min="1" className="w-16" value={s.delay_days} onChange={e => setStep(i, { delay_days: +e.target.value })} /> дн., если не ответили</span>}
                      {i === 0 && <span className="text-sm text-ink-2">Первое письмо</span>}
                      {i > 0 && <Button variant="ghost" size="icon" icon={Trash2} className="ml-auto" onClick={() => set({ steps: c.steps.filter((_, k) => k !== i) })} aria-label="Удалить шаг" />}
                    </div>
                    <div className="mt-3 flex flex-col gap-2">
                      {s.template_ids.map((tid, k) => (
                        <div key={k} className="flex flex-wrap items-center gap-3">
                          {s.template_ids.length > 1 && <span className="w-[4.5rem] shrink-0 text-[13px] text-ink-3 tabular">Вариант {k + 1}</span>}
                          <Select className="max-w-sm flex-1" value={tid || ''} onChange={e => setStep(i, { template_ids: s.template_ids.map((x, n) => n === k ? (+e.target.value || null) : x) })}>
                            <option value="">Выберите письмо…</option>
                            {refs.templates.filter(t => t.id === tid || !s.template_ids.includes(t.id)).map(t => <option key={t.id} value={t.id}>{t.name}{t.format === 'html' ? ' (HTML)' : ''}</option>)}
                          </Select>
                          {tid && <Link to={`/templates/${tid}`} className="text-[13px] text-accent">Открыть</Link>}
                          {s.template_ids.length > 1 && <Button variant="ghost" size="icon" icon={X} onClick={() => setStep(i, { template_ids: s.template_ids.filter((_, n) => n !== k) })} aria-label="Убрать вариант" title="Убрать вариант" />}
                        </div>
                      ))}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        {s.template_ids.length < refs.templates.length && <button type="button" className="press inline-flex items-center gap-1.5 text-[13px] font-medium text-accent hover:underline" onClick={() => setStep(i, { template_ids: [...s.template_ids, null] })}><Shuffle className="size-3.5" />Ещё вариант письма</button>}
                        {i > 0 && <Toggle checked={s.as_reply} onChange={v => setStep(i, { as_reply: v })} label={<span className="flex items-center gap-1 text-[13px] text-ink-2"><CornerDownRight className="size-3.5" />ответом в той же переписке</span>} />}
                      </div>
                      {s.template_ids.length > 1 && <p className="text-xs text-ink-3">{i === 0 ? 'Каждому получателю уйдёт одно письмо из вариантов, поровну на всех. При повторной отправке компания получит вариант, которого ещё не видела.' : 'Напоминание подбирается по номеру варианта первого письма: кто получил вариант 1, получит напоминание 1.'}</p>}
                    </div>
                  </li>
                ))}
              </ol>
              <Button size="sm" icon={Plus} className="mt-3" onClick={() => set({ steps: [...c.steps, { template_ids: [null], delay_days: 4, as_reply: true }] })}>Добавить напоминание</Button>
            </div>
          </Card>

          <Card>
            <CardHeader title="С каких ящиков" sub="Письма распределяются между ящиками. Каждый ящик держит свой дневной лимит и прогрев." />
            <div className="flex flex-col gap-2 p-5">
              {refs.mailboxes.map(m => (
                <label key={m.id} className={cx('flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5', c.mailbox_ids.includes(m.id) ? 'border-accent bg-accent-soft/50' : 'border-line')}>
                  <input type="checkbox" className="accent-[var(--accent)]" checked={c.mailbox_ids.includes(m.id)} onChange={() => set({ mailbox_ids: toggleIn(c.mailbox_ids, m.id) })} />
                  <Mail className="size-4 text-ink-3" /><span className="flex-1 text-sm">{m.email}</span>
                  {m.health !== 'ok' ? <Badge tone="red">Пауза</Badge> : !m.enabled ? <Badge>Выключен</Badge> : <span className="text-xs text-ink-3 tabular">до {m.daily_limit}/день</span>}
                </label>
              ))}
              {!refs.mailboxes.length && <div className="flex items-center gap-2 text-sm text-amber-600"><AlertTriangle className="size-4" />Нет ящиков. <Link to="/mailboxes" className="text-accent">Подключить</Link></div>}
            </div>
          </Card>

          <Card>
            <CardHeader title="Расписание" sub="Письма уходят по одному со случайной паузой: так они выглядят как ручные." />
            <div className="flex flex-col gap-4 p-5">
              <div className="flex flex-wrap gap-1.5">{[1, 2, 3, 4, 5, 6, 0].map(d => <Chip key={d} active={c.schedule.days.includes(d)} onClick={() => set({ schedule: { ...c.schedule, days: toggleIn(c.schedule.days, d) } })}>{DAYS[d]}</Chip>)}</div>
              <div className="flex flex-wrap gap-4">
                <Field label="С"><Input type="time" value={c.schedule.start} onChange={e => set({ schedule: { ...c.schedule, start: e.target.value } })} /></Field>
                <Field label="До"><Input type="time" value={c.schedule.end} onChange={e => set({ schedule: { ...c.schedule, end: e.target.value } })} /></Field>
                <Field label="Пауза, мин: от"><Input type="number" min="1" className="w-20" value={c.schedule.delayMin} onChange={e => set({ schedule: { ...c.schedule, delayMin: +e.target.value } })} /></Field>
                <Field label="до"><Input type="number" min="1" className="w-20" value={c.schedule.delayMax} onChange={e => set({ schedule: { ...c.schedule, delayMax: +e.target.value } })} /></Field>
                <Field label="Лимит кампании в день" hint="0 — без лимита"><Input type="number" min="0" className="w-24" value={c.daily_cap} onChange={e => set({ daily_cap: +e.target.value })} /></Field>
              </div>
              <Toggle checked={c.stop_on_reply} onChange={v => set({ stop_on_reply: v })} label="Остановить цепочку, если компания ответила" />
            </div>
          </Card>
        </div>

        <aside className="lg:sticky lg:top-4 lg:self-start">
          <Card className="p-5">
            <div className="text-[13px] font-medium text-ink-2">Итог</div>
            <dl className="mt-3 flex flex-col gap-2.5 text-sm">
              <div className="flex justify-between"><dt className="text-ink-2">{id ? 'Новых получателей' : 'Получателей'}</dt><dd className="tabular font-medium">{count == null ? '…' : fmt.n(count)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-2">Писем в цепочке</dt><dd className="tabular font-medium">{c.steps.length}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-2">Ящиков</dt><dd className="tabular font-medium">{c.mailbox_ids.length}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-2">До … писем в день</dt><dd className="tabular font-medium">{c.daily_cap ? Math.min(c.daily_cap, daily) : daily}</dd></div>
              {count > 0 && daily > 0 && <div className="flex justify-between"><dt className="text-ink-2">Первые письма уйдут за</dt><dd className="tabular font-medium">≈ {Math.ceil(count / (c.daily_cap ? Math.min(c.daily_cap, daily) : daily) / Math.max(1, c.schedule.days.length) * 7)} дн.</dd></div>}
            </dl>
            <div className="mt-4 flex items-start gap-2 rounded-lg bg-panel-2 p-3 text-xs text-ink-2"><Clock className="mt-0.5 size-3.5 shrink-0" />Новые ящики прогреваются: в первые дни отправляют меньше писем, затем выходят на лимит.</div>
          </Card>
        </aside>
      </div>
    </>
  );
}
