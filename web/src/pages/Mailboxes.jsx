import { useEffect, useState } from 'react';
import { Plus, AtSign, PlugZap, Play, Trash2, Settings2, CheckCircle2, XCircle, HelpCircle } from 'lucide-react';
import { toast } from 'sonner';
import { get, post, put, del, fmt } from '../lib/api';
import { Card, Button, Input, Field, Modal, Loading, Empty, PageHeader, Badge, Progress, Toggle, Confirm, useAsync } from '../components/ui';

const domainOf = e => (e || '').split('@')[1]?.toLowerCase() || '';

function MailboxModal({ box, presets, onClose, onSaved }) {
  const isNew = !box?.id;
  const [v, setV] = useState(null);
  const [adv, setAdv] = useState(false);
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState(null);
  useEffect(() => { if (box) { setV({ daily_limit: 20, warmup_start: 5, warmup_step: 2, from_name: 'Руслан Гимранов', ...box, password: '' }); setAdv(false); setTest(null); } }, [box]);
  if (!box || !v) return null;
  const preset = presets[domainOf(v.email)];
  const save = async () => {
    setBusy(true); setTest(null);
    try {
      if (isNew) await post('/mailboxes', v); else await put(`/mailboxes/${box.id}`, v);
      toast.success(isNew ? 'Ящик подключён' : 'Сохранено'); onSaved(); onClose();
    } catch (e) { if (e.data?.test) setTest(e.data.test); toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={isNew ? 'Подключить ящик' : v.email} width="max-w-xl"
      footer={<><Button onClick={onClose}>Отмена</Button><Button variant="primary" loading={busy} onClick={save}>{isNew ? 'Проверить и подключить' : 'Сохранить'}</Button></>}>
      <div className="space-y-4">
        {isNew && <Field label="Email"><Input autoFocus type="email" value={v.email || ''} onChange={e => setV({ ...v, email: e.target.value })} placeholder="name@gmail.com" /></Field>}
        <Field label="Имя отправителя" hint="Так вас увидят в списке писем"><Input value={v.from_name || ''} onChange={e => setV({ ...v, from_name: e.target.value })} /></Field>
        <Field label={isNew ? 'Пароль приложения' : 'Новый пароль приложения'} hint={isNew ? 'Не обычный пароль от почты, а отдельный пароль для программ' : 'Оставьте пустым, чтобы не менять'}>
          <Input type="password" autoComplete="new-password" value={v.password} onChange={e => setV({ ...v, password: e.target.value })} />
        </Field>
        {preset && <div className="flex gap-2 rounded-xl bg-accent-soft px-3 py-2.5 text-[13px] text-ink-2"><HelpCircle className="mt-0.5 size-4 shrink-0 text-accent" /><span>Где взять пароль: {preset.help}</span></div>}
        {isNew && v.email?.includes('@') && !preset && <div className="text-[13px] text-amber-600">Для этого домена укажите серверы вручную ниже.</div>}
        {test && <div className="space-y-1 rounded-xl border border-red-500/30 bg-red-500/5 px-3 py-2.5 text-[13px]"><div>SMTP: {test.smtp}</div><div>IMAP: {test.imap}</div></div>}

        <div className="rounded-xl border border-line p-4">
          <div className="mb-3 text-sm font-medium">Лимиты и прогрев</div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Писем в день, макс."><Input type="number" value={v.daily_limit} onChange={e => setV({ ...v, daily_limit: +e.target.value })} /></Field>
            <Field label="Старт прогрева"><Input type="number" value={v.warmup_start} onChange={e => setV({ ...v, warmup_start: +e.target.value })} /></Field>
            <Field label="+ в день"><Input type="number" value={v.warmup_step} onChange={e => setV({ ...v, warmup_step: +e.target.value })} /></Field>
          </div>
          <p className="mt-2 text-xs text-ink-3">Первый день — {v.warmup_start} писем, потом каждый день на {v.warmup_step} больше, пока не дойдёт до {v.daily_limit}. Для обычного Gmail и Яндекса безопасно 20–40 в день.</p>
        </div>

        <button type="button" onClick={() => setAdv(a => !a)} className="text-[13px] text-ink-2 hover:text-ink">{adv ? 'Скрыть' : 'Показать'} настройки серверов</button>
        {adv && (
          <div className="grid grid-cols-[1fr_100px] gap-3">
            <Field label="SMTP сервер"><Input value={v.smtp_host || preset?.smtp_host || ''} onChange={e => setV({ ...v, smtp_host: e.target.value })} /></Field>
            <Field label="Порт"><Input type="number" value={v.smtp_port || preset?.smtp_port || 465} onChange={e => setV({ ...v, smtp_port: +e.target.value })} /></Field>
            <Field label="IMAP сервер"><Input value={v.imap_host || preset?.imap_host || ''} onChange={e => setV({ ...v, imap_host: e.target.value })} /></Field>
            <Field label="Порт"><Input type="number" value={v.imap_port || preset?.imap_port || 993} onChange={e => setV({ ...v, imap_port: +e.target.value })} /></Field>
          </div>
        )}
      </div>
    </Modal>
  );
}

export default function Mailboxes() {
  const { data, loading, reload } = useAsync(() => get('/mailboxes'));
  const [edit, setEdit] = useState(null);
  const [testing, setTesting] = useState(null);
  const [rm, setRm] = useState(null);
  if (loading) return <Loading />;
  const runTest = async m => {
    setTesting(m.id);
    try { const r = await post(`/mailboxes/${m.id}/test`); r.smtp === 'ok' && r.imap === 'ok' ? toast.success(`${m.email}: всё работает`) : toast.error(`SMTP: ${r.smtp}. IMAP: ${r.imap}`); reload(); }
    finally { setTesting(null); }
  };
  return (
    <>
      <PageHeader title="Почтовые ящики" sub="С каких адресов уходят письма. Нагрузка распределяется между ними." actions={<Button variant="primary" icon={Plus} onClick={() => setEdit({})}>Подключить ящик</Button>} />
      {!data.items.length ? <Card><Empty seven="hello" title="Ящиков пока нет" text="Подключите Gmail, Яндекс или Mail.ru через пароль приложения." action={<Button variant="primary" icon={Plus} onClick={() => setEdit({})}>Подключить</Button>} /></Card> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {data.items.map(m => {
            const ok = m.health === 'ok' && !m.last_error;
            return (
              <Card key={m.id} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2"><span className="truncate text-[15px] font-semibold">{m.email}</span>
                      {!m.enabled ? <Badge>Выключен</Badge> : m.health === 'paused' ? <Badge tone="red" dot>Остановлен</Badge> : ok ? <Badge tone="green" dot>Работает</Badge> : <Badge tone="amber" dot>Ошибка</Badge>}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-3">{m.from_name || 'Без имени'} · всего отправлено {fmt.n(m.sent_total)}</div>
                  </div>
                  <Toggle checked={!!m.enabled} onChange={async v => { await put(`/mailboxes/${m.id}`, { enabled: v }); reload(); }} />
                </div>
                <div className="mt-4">
                  <div className="mb-1.5 flex justify-between text-xs text-ink-2"><span>Сегодня</span><span className="tabular">{m.sent_today} из {m.limit_today}{m.limit_today < m.daily_limit ? ` · прогрев до ${m.daily_limit}` : ''}</span></div>
                  <Progress value={m.limit_today ? m.sent_today / m.limit_today : 0} />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg bg-panel-2/60 px-3 py-2"><div className="text-ink-3">Недоставленных</div><div className={`mt-0.5 text-sm font-medium tabular ${m.bounce_rate > 0.05 ? 'text-red-600' : ''}`}>{fmt.pct(m.bounce_rate)}</div></div>
                  <div className="rounded-lg bg-panel-2/60 px-3 py-2"><div className="text-ink-3">Почта проверена</div><div className="mt-0.5 text-sm font-medium">{fmt.ago(m.last_check)}</div></div>
                </div>
                {(m.paused_reason || m.last_error) && <div className="mt-3 flex gap-2 rounded-lg bg-red-500/5 px-3 py-2 text-xs text-red-600"><XCircle className="size-4 shrink-0" />{m.paused_reason || m.last_error}</div>}
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" icon={PlugZap} loading={testing === m.id} onClick={() => runTest(m)}>Проверить связь</Button>
                  {m.health === 'paused' && <Button size="sm" variant="success" icon={Play} onClick={async () => { await post(`/mailboxes/${m.id}/resume`); toast.success('Ящик снова в работе'); reload(); }}>Возобновить</Button>}
                  <Button size="sm" icon={Settings2} onClick={() => setEdit(m)}>Настроить</Button>
                  <Button size="sm" variant="ghost" icon={Trash2} className="ml-auto" onClick={() => setRm(m)} />
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <Card className="mt-6 p-5 text-[13px] leading-relaxed text-ink-2">
        <div className="mb-2 flex items-center gap-2 text-sm font-medium text-ink"><CheckCircle2 className="size-4 text-emerald-500" />Как ящики защищены от бана</div>
        Новые ящики прогреваются постепенно. Письма уходят только в рабочее окно кампании, с паузами в несколько минут. Если доля недоставленных писем больше 10%, или почтовый сервис отказывает в отправке, ящик сам встаёт на паузу, и вам приходит уведомление.
      </Card>
      <MailboxModal box={edit} presets={data.presets} onClose={() => setEdit(null)} onSaved={reload} />
      <Confirm open={!!rm} onClose={() => setRm(null)} danger title={`Отключить ${rm?.email}?`} text="Ящик и его пароль будут удалены из рассыльщика. История писем сохранится." confirmText="Отключить" onConfirm={async () => { await del(`/mailboxes/${rm.id}`); toast.success('Ящик отключён'); reload(); }} />
    </>
  );
}
