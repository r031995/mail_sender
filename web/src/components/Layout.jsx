import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Send, Inbox, Users, FileText, AtSign, Settings, LogOut, Search, Menu, X, Moon, Sun } from 'lucide-react';
import { get, post } from '../lib/api';
import { cx, usePresence } from './ui';
import { toast } from 'sonner';
import { useTheme, setTheme } from '../lib/theme';

function ThemeToggle() {
  const t = useTheme(); const dark = t === 'dark';
  return <button onClick={() => setTheme(dark ? 'light' : 'dark')} className="press part grid size-9 shrink-0 place-items-center rounded-full border border-line text-ink-2 hover:text-ink" aria-label={dark ? 'Включить светлую тему' : 'Включить тёмную тему'} title={dark ? 'Светлая тема' : 'Тёмная тема'}>{dark ? <Sun className="size-4" /> : <Moon className="size-4" />}</button>;
}

export const NAV = [
  ['/', 'Обзор', LayoutDashboard],
  ['/campaigns', 'Кампании', Send],
  ['/inbox', 'Входящие', Inbox],
  ['/contacts', 'Контакты', Users],
  ['/templates', 'Письма', FileText],
  ['/mailboxes', 'Ящики', AtSign],
  ['/settings', 'Настройки', Settings],
];

function Sidebar({ user, unread, onNavigate }) {
  const nav = useNavigate();
  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-5 pb-6">
        <img src="/brand/horizontal-color.svg" alt="7level" width="120" height="32" className="pixel logo-light" />
        <img src="/brand/horizontal-dark.svg" alt="7level" width="120" height="32" className="pixel logo-dark" />
        <div className="mt-2.5 text-[13px] font-medium text-ink-3">Рассылки</div>
      </div>
      <nav className="flex flex-1 flex-col gap-0.5 px-2">
        {NAV.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end={to === '/'} onClick={onNavigate}
            className={({ isActive }) => cx('press relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm', isActive ? 'part font-semibold text-ink before:absolute before:inset-y-2 before:left-0 before:w-[2px] before:rounded-full before:bg-accent' : 'font-medium text-ink-2 hover:bg-panel-2/60 hover:text-ink')}>
            <Icon className="size-4" />
            <span className="flex-1">{label}</span>
            {to === '/inbox' && unread > 0 && <span className="tabular rounded-full bg-accent px-1.5 text-[11px] font-semibold leading-5 text-accent-ink">{unread}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-line p-3">
        <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
          <div className="grid size-7 place-items-center part rounded-full text-xs font-semibold text-ink-2">{(user?.name || user?.email || '?')[0].toUpperCase()}</div>
          <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-medium">{user?.name || 'Администратор'}</div><div className="truncate text-xs text-ink-3">{user?.email}</div></div>
          <button className="press rounded-md p-1.5 text-ink-3 hover:bg-panel-2 hover:text-ink" title="Выйти" onClick={async () => { await post('/auth/logout'); nav('/login'); }}><LogOut className="size-4" /></button>
        </div>
      </div>
    </div>
  );
}

// Командная палитра: Ctrl+K. Без анимаций — её открывают десятки раз в день.
function CommandPalette({ open, onClose }) {
  const nav = useNavigate(); const [q, setQ] = useState(''); const [i, setI] = useState(0); const [found, setFound] = useState([]);
  const input = useRef();
  useEffect(() => { if (open) { setQ(''); setI(0); setTimeout(() => input.current?.focus(), 0); } }, [open]);
  useEffect(() => {
    if (!open || q.length < 2) { setFound([]); return; }
    const t = setTimeout(() => get(`/contacts?per=6&q=${encodeURIComponent(q)}`).then(r => setFound(r.items)).catch(() => {}), 150);
    return () => clearTimeout(t);
  }, [q, open]);
  const actions = useMemo(() => [
    ...NAV.map(([to, label, Icon]) => ({ label: `Перейти: ${label}`, Icon, run: () => nav(to) })),
    { label: 'Новая кампания', Icon: Send, run: () => nav('/campaigns/new') },
    { label: 'Новое письмо', Icon: FileText, run: () => nav('/templates/new') },
    { label: 'Импорт контактов', Icon: Users, run: () => nav('/contacts?import=1') },
    ...found.map(c => ({ label: `${c.company || c.email}`, hint: c.email, Icon: Users, run: () => nav(`/contacts?open=${c.id}`) })),
  ].filter(a => !q || found.some(f => f.company === a.label || f.email === a.label) || a.label.toLowerCase().includes(q.toLowerCase())), [q, found, nav]);
  if (!open) return null;
  const go = a => { a.run(); onClose(); };
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[12vh]" onClick={onClose}>
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-line bg-panel shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Search className="size-4 text-ink-3" />
          <input ref={input} value={q} onChange={e => { setQ(e.target.value); setI(0); }} placeholder="Поиск компаний и действий…"
            onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setI(x => Math.min(actions.length - 1, x + 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setI(x => Math.max(0, x - 1)); } if (e.key === 'Enter' && actions[i]) go(actions[i]); if (e.key === 'Escape') onClose(); }}
            className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3" />
          <kbd className="rounded border border-line px-1.5 text-[11px] text-ink-3">Esc</kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-1.5">
          {actions.map((a, k) => (
            <button key={k} onMouseMove={() => setI(k)} onClick={() => go(a)} className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm', k === i ? 'bg-panel-2' : '')}>
              <a.Icon className="size-4 text-ink-3" /><span className="flex-1 truncate">{a.label}</span>{a.hint && <span className="truncate text-xs text-ink-3">{a.hint}</span>}
            </button>
          ))}
          {!actions.length && <div className="px-3 py-6 text-center text-sm text-ink-3">Ничего не найдено</div>}
        </div>
      </div>
    </div>
  );
}

export default function Layout({ user }) {
  const [unread, setUnread] = useState(0); const [pal, setPal] = useState(false); const [mob, setMob] = useState(false);
  const mobP = usePresence(mob, 200);
  const loc = useLocation();
  useEffect(() => {
    const load = () => get('/inbox?unread=1').then(r => setUnread(r.counts.reduce((a, c) => a + (c.unread || 0), 0))).catch(() => {});
    load(); const t = setInterval(load, 60e3); window.addEventListener('inbox:changed', load); return () => { clearInterval(t); window.removeEventListener('inbox:changed', load); };
  }, [loc.pathname]);
  // Если сервис обновили, пока вкладка открыта, предлагаем перезагрузить страницу: иначе видна старая версия
  useEffect(() => {
    const mine = document.querySelector('script[type=module][src*="/assets/index-"]')?.getAttribute('src');
    if (!mine) return;
    let shown = false;
    const check = () => { if (shown || document.hidden) return; fetch('/', { cache: 'no-store' }).then(r => r.text()).then(h => {
      const cur = h.match(/\/assets\/index-[^"']+\.js/)?.[0];
      if (cur && !mine.endsWith(cur)) { shown = true; toast('Вышла новая версия сервиса', { duration: Infinity, id: 'new-version', action: { label: 'Обновить', onClick: () => location.reload() } }); }
    }).catch(() => {}); };
    check(); const t = setInterval(check, 5 * 60e3);
    window.addEventListener('focus', check); document.addEventListener('visibilitychange', check);
    return () => { clearInterval(t); window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); };
  }, []);
  useEffect(() => {
    const h = e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPal(p => !p); } };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, []);
  return (
    <div className="flex h-full">
      <aside className="hidden w-60 shrink-0 border-r border-line bg-panel-2 lg:block"><Sidebar user={user} unread={unread} /></aside>
      {mobP.mounted && <div className={cx('fixed inset-0 z-40 lg:hidden', mobP.closing && 'closing pointer-events-none')}><div className="modal-backdrop absolute inset-0 bg-black/40" onClick={() => setMob(false)} /><aside className="drawer-left absolute inset-y-0 left-0 w-64 border-r border-line bg-panel-2"><Sidebar user={user} unread={unread} onNavigate={() => setMob(false)} /></aside></div>}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-bg/85 px-4 backdrop-blur lg:px-8">
          <button className="press rounded-md p-1.5 text-ink-2 lg:hidden" onClick={() => setMob(true)} aria-label="Меню">{mob ? <X className="size-5" /> : <Menu className="size-5" />}</button>
          <button onClick={() => setPal(true)} className="press slot flex h-9 w-full max-w-md items-center gap-2 rounded-full border border-line bg-panel px-3.5 text-sm text-ink-3 hover:text-ink-2">
            <Search className="size-4" /><span className="flex-1 text-left">Поиск компаний и действий</span><kbd className="hidden rounded border border-line bg-panel px-1.5 text-[11px] sm:block">Ctrl K</kbd>
          </button>
          <div className="flex-1" />
          <ThemeToggle />
        </header>
        <main className="flex-1 overflow-y-auto">
          <div key={loc.pathname} className="page-in mx-auto max-w-7xl px-4 py-6 lg:px-8 lg:py-8"><Outlet /></div>
        </main>
      </div>
      <CommandPalette open={pal} onClose={() => setPal(false)} />
    </div>
  );
}
