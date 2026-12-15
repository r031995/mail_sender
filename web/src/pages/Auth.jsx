import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Database } from 'lucide-react';
import { toast } from 'sonner';
import { get, post } from '../lib/api';
import { Button, Input, Field, Toggle, cx } from '../components/ui';

// Экран входа в духе первого экрана сайта: светлая полоса с сеткой и рабочим столом мастера
function Shell({ children, wide }) {
  return (
    <div className="grid min-h-full lg:grid-cols-[1fr_1.1fr]">
      <div className="grid place-items-center p-4 sm:p-8">
        <div className={cx('page-in w-full', wide ? 'max-w-lg' : 'max-w-sm')}>
          <div className="mb-7">
            <img src="/brand/horizontal-color.svg" alt="7level" width="150" height="40" className="pixel logo-light" />
            <img src="/brand/horizontal-dark.svg" alt="7level" width="150" height="40" className="pixel logo-dark" />
            <div className="mt-3 text-sm text-ink-3">Рассылки 7level</div>
          </div>
          <div className="panel rounded-2xl border border-line bg-panel p-6 sm:p-8">{children}</div>
        </div>
      </div>
      <div className="brand-art hidden items-center justify-center border-l border-line bg-panel-2 p-10 lg:flex">
        <img src="/brand/desk.png" alt="" width="724" height="543" className="w-full max-w-[560px] brightness-[.9] saturate-[1.1]" />
      </div>
    </div>
  );
}

export function Setup() {
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ name: '', email: '', password: '', password2: '', importLegacy: true });
  const [status, setStatus] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { get('/setup/status').then(s => { if (!s.needsSetup) nav('/login'); setStatus(s); }); }, []);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const submit = async () => {
    if (f.password !== f.password2) return toast.error('Пароли не совпадают');
    setBusy(true);
    try {
      const r = await post('/setup', f);
      if (r.legacy) toast.success(`Перенесено: ${r.legacy.contacts} контактов, ${r.legacy.mailboxes} ящика`);
      window.location.href = '/';
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const steps = ['Аккаунт', 'Данные'];
  return (
    <Shell wide>
      <div className="mb-6 flex items-center gap-2">
        {steps.map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <div className={cx('grid size-6 place-items-center rounded-full text-xs font-semibold transition-colors duration-200', i < step ? 'bg-aqua text-navy' : i === step ? 'bg-accent text-accent-ink' : 'bg-panel-2 text-ink-3')}>{i < step ? <Check className="size-3.5" /> : i + 1}</div>
            <span className={cx('text-sm', i === step ? 'font-medium' : 'text-ink-3')}>{s}</span>
            {i < steps.length - 1 && <div className="mx-1 h-px w-8 bg-line" />}
          </div>
        ))}
      </div>
      {step === 0 && (
        <form onSubmit={e => { e.preventDefault(); if (f.password.length < 8) return toast.error('Пароль не короче 8 символов'); if (f.password !== f.password2) return toast.error('Пароли не совпадают'); status.legacy ? setStep(1) : submit(); }} className="flex flex-col gap-4">
          <div><h1 className="text-[26px] leading-tight">Создайте аккаунт администратора</h1><p className="mt-1 text-sm text-ink-2">Это первый запуск. Аккаунт нужен для входа в панель.</p></div>
          <Field label="Имя"><Input value={f.name} onChange={set('name')} placeholder="Руслан" autoFocus /></Field>
          <Field label="Email для входа"><Input type="email" required value={f.email} onChange={set('email')} placeholder="you@gmail.com" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Пароль"><Input type="password" required value={f.password} onChange={set('password')} autoComplete="new-password" /></Field>
            <Field label="Повторите"><Input type="password" required value={f.password2} onChange={set('password2')} autoComplete="new-password" /></Field>
          </div>
          <Button variant="primary" type="submit" loading={busy} className="mt-2 w-full justify-center">{status.legacy ? 'Далее' : 'Создать и войти'}<ArrowRight className="size-4" /></Button>
        </form>
      )}
      {step === 1 && (
        <div className="flex flex-col gap-5">
          <div><h1 className="text-[26px] leading-tight">Перенести данные из первой версии?</h1><p className="mt-1 text-sm text-ink-2">Найдена база прошлого рассыльщика: подключённые ящики, компании, отправленные письма и ответы.</p></div>
          <div className="flex items-start gap-3 rounded-xl border border-line bg-panel-2/50 p-4">
            <Database className="mt-0.5 size-5 text-accent" />
            <div className="flex-1 text-sm"><div className="font-medium">Будет создана кампания «Холодная рассылка по Минску»</div><div className="mt-0.5 text-ink-2">Она продолжит с того места, где остановилась старая. Кампания будет на паузе, пока вы её не запустите.</div></div>
          </div>
          <Toggle checked={f.importLegacy} onChange={v => setF({ ...f, importLegacy: v })} label="Перенести данные" />
          <div className="flex gap-2">
            <Button onClick={() => setStep(0)}>Назад</Button>
            <Button variant="primary" loading={busy} onClick={submit} className="flex-1 justify-center">Создать и войти<ArrowRight className="size-4" /></Button>
          </div>
        </div>
      )}
    </Shell>
  );
}

export function Login() {
  const nav = useNavigate();
  const [f, setF] = useState({ email: '', password: '' }); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => { get('/setup/status').then(s => s.needsSetup && nav('/setup')); }, []);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await post('/auth/login', f); window.location.href = '/'; } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Shell>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h1 className="text-[26px] leading-tight">Вход</h1>
        <Field label="Email"><Input type="email" required autoFocus value={f.email} onChange={e => setF({ ...f, email: e.target.value })} autoComplete="username" /></Field>
        <Field label="Пароль"><Input type="password" required value={f.password} onChange={e => setF({ ...f, password: e.target.value })} autoComplete="current-password" /></Field>
        {err && <div className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">{err}</div>}
        <Button variant="primary" type="submit" loading={busy} className="w-full justify-center">Войти</Button>
      </form>
    </Shell>
  );
}
