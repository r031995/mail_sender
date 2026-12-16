import { useEffect, useState } from 'react';
import { Palette, Bell, ShieldCheck, KeyRound, DatabaseZap, Send, Search, Save } from 'lucide-react';
import { toast } from 'sonner';
import { get, post, put } from '../lib/api';
import { Card, CardHeader, Button, Input, Textarea, Field, Select, Toggle, Loading, PageHeader, Confirm, useAsync } from '../components/ui';

const FONTS = [['Arial, Helvetica, sans-serif', 'Arial'], ['Helvetica, Arial, sans-serif', 'Helvetica'], ['Verdana, Geneva, sans-serif', 'Verdana'], ['Tahoma, Geneva, sans-serif', 'Tahoma'], ['Georgia, serif', 'Georgia'], ['"Trebuchet MS", sans-serif', 'Trebuchet']];

function BrandPreview({ b }) {
  return (
    <div className="rounded-lg p-4" style={{ background: b.background }}>
      <div className="mx-auto max-w-sm overflow-hidden rounded-lg border bg-white" style={{ fontFamily: b.font, color: b.text, borderColor: '#D5E0EA' }}>
        <img src="/brand/email-header-color.png" alt="" className="pixel block w-full border-b" style={{ borderColor: '#D5E0EA' }} />
        <div className="space-y-3 px-5 py-4 text-[13px] leading-relaxed">
          <div className="flex items-center gap-2 font-mono text-[10px] font-bold tracking-widest uppercase" style={{ color: b.primary }}><span className="size-2" style={{ background: b.accent }} />IT-обслуживание / Минск</div>
          <div className="text-lg leading-tight font-bold tracking-tight" style={{ color: b.primary }}>Час осмотра офиса за наш счёт</div>
          <div className="grid grid-cols-2 gap-1.5">{[['pc', 'Компьютеры'], ['wifi', 'Сети и Wi-Fi'], ['print', 'Принтеры и кассы'], ['camera', 'Камеры']].map(([k, n]) => <div key={k} className="rounded-md border p-2 text-[11px] font-bold" style={{ borderColor: '#D5E0EA', background: '#F0F9FC', color: b.primary }}><img src={`/brand/icons/${k}-light.svg`} alt="" width="24" height="24" className="pixel mb-1" />{n}</div>)}</div>
          <span className="inline-block rounded-[7px] px-4 py-2 text-[13px] font-bold" style={{ background: b.accent, color: b.primary }}>Выбрать день</span>
          <p className="text-xs whitespace-pre-line opacity-80">{b.signature}</p>
        </div>
        <div className="px-5 py-4 text-center text-[11px]" style={{ background: b.dark, color: '#CDDDEA' }}><img src="/brand/horizontal-dark.svg" alt="" className="pixel mx-auto mb-1.5 h-5" />{b.footer}</div>
      </div>
    </div>
  );
}

function Section({ icon: Icon, title, sub, children, footer }) {
  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><Icon className="size-4 text-ink-2" />{title}</span>} sub={sub} />
      <div className="p-5">{children}</div>
      {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
    </Card>
  );
}

export default function SettingsPage() {
  const { data, loading, reload } = useAsync(() => get('/settings'));
  const [s, setS] = useState(null);
  const [chats, setChats] = useState(null);
  const [pw, setPw] = useState({ current: '', next: '' });
  const [legacy, setLegacy] = useState(false);
  const [busy, setBusy] = useState('');
  useEffect(() => { if (data) setS(data); }, [data]);
  if (loading || !s) return <Loading />;
  const b = s.brand;
  const setB = p => setS({ ...s, brand: { ...b, ...p } });
  const setT = p => setS({ ...s, telegram: { ...s.telegram, ...p } });
  const save = async (part, keys) => {
    setBusy(part);
    try { await put('/settings', Object.fromEntries(keys.map(k => [k, s[k]]))); toast.success('Сохранено'); reload(); }
    catch (e) { toast.error(e.message); } finally { setBusy(''); }
  };
  const findChats = async () => {
    setBusy('chats');
    try { const r = await post('/settings/telegram/chats', { botToken: s.telegram.botToken }); setChats(r); if (!r.length) toast('Чатов не найдено. Напишите боту любое сообщение и нажмите ещё раз.'); else if (r.length === 1) setT({ chatId: r[0].id }); }
    catch (e) { toast.error(e.message); } finally { setBusy(''); }
  };

  return (
    <>
      <PageHeader title="Настройки" />
      <div className="grid gap-4 xl:grid-cols-2">
        <Section icon={Palette} title="Бренд" sub="Применяется ко всем письмам с дизайном" footer={<Button variant="primary" icon={Save} loading={busy === 'brand'} onClick={() => save('brand', ['brand'])}>Сохранить</Button>}>
          <div className="grid gap-5 md:grid-cols-2">
            <div className="space-y-4">
              <Field label="Название компании"><Input value={b.companyName} onChange={e => setB({ companyName: e.target.value })} /></Field>
              <Field label="Логотип" hint="Пусто — фирменный логотип 7level из бренд-кита. Свой — ссылка на PNG в интернете (SVG почта не показывает)."><Input value={b.logoUrl || ''} onChange={e => setB({ logoUrl: e.target.value })} placeholder="Фирменный 7level" /></Field>
              <div className="grid grid-cols-5 gap-2">
                <Field label="Основной"><Input type="color" className="h-9 w-full p-1" value={b.primary} onChange={e => setB({ primary: e.target.value })} /></Field>
                <Field label="Акцент"><Input type="color" className="h-9 w-full p-1" value={b.accent || '#85CED1'} onChange={e => setB({ accent: e.target.value })} /></Field>
                <Field label="Текст"><Input type="color" className="h-9 w-full p-1" value={b.text} onChange={e => setB({ text: e.target.value })} /></Field>
                <Field label="Подвал"><Input type="color" className="h-9 w-full p-1" value={b.dark || '#091B36'} onChange={e => setB({ dark: e.target.value })} /></Field>
                <Field label="Фон"><Input type="color" className="h-9 w-full p-1" value={b.background} onChange={e => setB({ background: e.target.value })} /></Field>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setB({ logoUrl: '', primary: '#091B36', accent: '#85CED1', text: '#354F68', dark: '#091B36', background: '#F0F9FC', font: 'Arial, Helvetica, sans-serif' })}>Вернуть цвета из гайдбука 7level</Button>
              <Field label="Шрифт"><Select value={b.font} onChange={e => setB({ font: e.target.value })}>{FONTS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</Select></Field>
              <Field label="Подпись" hint="Подставляется вместо {{signature}} и в блок «Подпись»"><Textarea rows={5} value={b.signature} onChange={e => setB({ signature: e.target.value })} /></Field>
              <Field label="Подвал письма"><Textarea rows={2} value={b.footer} onChange={e => setB({ footer: e.target.value })} /></Field>
            </div>
            <div className="md:sticky md:top-4 md:self-start"><BrandPreview b={b} /></div>
          </div>
        </Section>

        <div className="space-y-4">
          <Section icon={Bell} title="Уведомления" sub="Куда сообщать об ответах клиентов и проблемах"
            footer={<><Button icon={Send} loading={busy === 'tgtest'} onClick={async () => { setBusy('tgtest'); try { await put('/settings', { telegram: s.telegram }); await post('/settings/telegram/test'); toast.success('Сообщение отправлено в Telegram'); } catch (e) { toast.error(e.message); } finally { setBusy(''); } }}>Тест Telegram</Button><Button variant="primary" icon={Save} loading={busy === 'notify'} onClick={() => save('notify', ['telegram', 'notifyEmail'])}>Сохранить</Button></>}>
            <div className="space-y-4">
              <ol className="list-decimal space-y-1 pl-5 text-[13px] text-ink-2">
                <li>Откройте <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="text-accent hover:underline">@BotFather</a>, отправьте /newbot и скопируйте токен.</li>
                <li>Напишите своему боту любое сообщение.</li>
                <li>Вставьте токен и нажмите «Найти чат».</li>
              </ol>
              <Field label="Токен бота"><Input value={s.telegram.botToken || ''} onChange={e => setT({ botToken: e.target.value })} placeholder="123456:ABC-DEF…" /></Field>
              <div className="flex items-end gap-2">
                <Field label="Чат" className="flex-1">
                  {chats?.length > 1 ? <Select value={s.telegram.chatId} onChange={e => setT({ chatId: e.target.value })}><option value="">—</option>{chats.map(c => <option key={c.id} value={c.id}>{c.name} ({c.id})</option>)}</Select>
                    : <Input value={s.telegram.chatId || ''} onChange={e => setT({ chatId: e.target.value })} placeholder="chat id" />}
                </Field>
                <Button icon={Search} loading={busy === 'chats'} onClick={findChats}>Найти чат</Button>
              </div>
              <div className="flex flex-col gap-2.5">
                <Toggle checked={s.telegram.notifyReplies !== false} onChange={v => setT({ notifyReplies: v })} label="Ответы клиентов" />
                <Toggle checked={s.telegram.notifyRefusals !== false} onChange={v => setT({ notifyRefusals: v })} label="Отказы" />
                <Toggle checked={s.telegram.notifyErrors !== false} onChange={v => setT({ notifyErrors: v })} label="Ошибки ящиков и автопаузы" />
              </div>
              <Field label="Дублировать на email" hint="Пусто — не отправлять"><Input type="email" value={s.notifyEmail || ''} onChange={e => setS({ ...s, notifyEmail: e.target.value })} /></Field>
            </div>
          </Section>

          <Section icon={ShieldCheck} title="Доставляемость" footer={<Button variant="primary" icon={Save} loading={busy === 'deliv'} onClick={() => save('deliv', ['stopWords', 'publicUrl', 'unsubHeader', 'checkMinutes'])}>Сохранить</Button>}>
            <div className="space-y-4">
              <Field label="Стоп-слова в ответах" hint="Регулярное выражение. Если ответ похож на отказ, контакт помечается «Отказ», и ему больше не пишем."><Input value={s.stopWords || ''} onChange={e => setS({ ...s, stopWords: e.target.value })} /></Field>
              <Field label="Заголовок «Отписаться» в почтовике" hint="Gmail и Яндекс показывают кнопку отписки у писем с этим заголовком. Его ставят массовые рассылки, поэтому личное простое письмо с ним выглядит как рассылка и чаще попадает в спам."><Select value={s.unsubHeader || 'html'} onChange={e => setS({ ...s, unsubHeader: e.target.value })}><option value="html">Только в письмах с дизайном (рекомендуется)</option><option value="all">Во всех письмах</option><option value="none">Не ставить</option></Select></Field>
              <Field label="Адрес страницы отписки" hint="Внешний адрес, проброшенный на порт 8781 (там открыта только отписка, админка недоступна). Используется в заголовке «Отписаться» у всех писем и в подвале писем с дизайном. Пусто — отписка только ответом на письмо."><Input value={s.publicUrl || ''} onChange={e => setS({ ...s, publicUrl: e.target.value })} placeholder="https://unsubscribe.r031995.duckdns.org" /></Field>
              <Field label="Проверять почту каждые, мин"><Input type="number" min={2} className="w-28" value={s.checkMinutes || 10} onChange={e => setS({ ...s, checkMinutes: +e.target.value })} /></Field>
            </div>
          </Section>

          <Section icon={KeyRound} title="Пароль входа" footer={<Button variant="primary" loading={busy === 'pw'} onClick={async () => { setBusy('pw'); try { await post('/auth/password', pw); toast.success('Пароль изменён'); setPw({ current: '', next: '' }); } catch (e) { toast.error(e.message); } finally { setBusy(''); } }}>Сменить пароль</Button>}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Текущий"><Input type="password" autoComplete="current-password" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} /></Field>
              <Field label="Новый" hint="Не короче 8 символов"><Input type="password" autoComplete="new-password" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} /></Field>
            </div>
          </Section>

          {s.legacy && (
            <Section icon={DatabaseZap} title="Перенос из первой версии" sub="Ящики, база компаний, тексты писем и история отправок">
              <Button onClick={() => setLegacy(true)}>Перенести данные</Button>
            </Section>
          )}
        </div>
      </div>
      <Confirm open={legacy} onClose={() => setLegacy(false)} title="Перенести данные из первой версии?" confirmText="Перенести"
        text="Будут добавлены ящики, контакты, письма и кампания «Холодная рассылка по Минску». Кампания перенесётся на паузе. Первую версию после этого нужно остановить, чтобы письма не дублировались."
        onConfirm={async () => { try { const r = await post('/settings/legacy-import'); toast.success(`Перенесено контактов: ${r.contacts ?? '—'}`); reload(); } catch (e) { toast.error(e.message); } }} />
    </>
  );
}
