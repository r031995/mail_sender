import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { getSetting, logEvent } from '../db.js';

export const PRESETS = {
  'gmail.com': { smtp_host: 'smtp.gmail.com', smtp_port: 465, imap_host: 'imap.gmail.com', imap_port: 993, help: 'Аккаунт Google → Безопасность → Двухэтапная аутентификация → Пароли приложений' },
  'yandex.ru': { smtp_host: 'smtp.yandex.ru', smtp_port: 465, imap_host: 'imap.yandex.ru', imap_port: 993, help: 'id.yandex.ru → Безопасность → Пароли приложений → Почта. В настройках почты включите IMAP.' },
  'mail.ru': { smtp_host: 'smtp.mail.ru', smtp_port: 465, imap_host: 'imap.mail.ru', imap_port: 993, help: 'Настройки → Безопасность → Пароли для внешних приложений' },
  'yandex360': { smtp_host: 'smtp.yandex.ru', smtp_port: 465, imap_host: 'imap.yandex.ru', imap_port: 993, help: 'Свой домен на Яндекс 360: пароль приложения в id.yandex.ru' },
};
for (const d of ['yandex.by', 'ya.ru', 'yandex.com']) PRESETS[d] = PRESETS['yandex.ru'];
for (const d of ['bk.ru', 'inbox.ru', 'list.ru', 'internet.ru']) PRESETS[d] = PRESETS['mail.ru'];
export const presetFor = email => PRESETS[(email || '').split('@')[1]?.toLowerCase()] || null;

export const transport = m => nodemailer.createTransport({
  host: m.smtp_host, port: m.smtp_port, secure: Number(m.smtp_port) === 465, requireTLS: Number(m.smtp_port) !== 465,
  auth: { user: m.email, pass: m.password }, connectionTimeout: 20000, greetingTimeout: 15000, socketTimeout: 30000,
});
export const imapClient = m => new ImapFlow({ host: m.imap_host, port: m.imap_port, secure: true, auth: { user: m.email, pass: m.password }, logger: false, socketTimeout: 60000 });

export async function testMailbox(m) {
  const r = { smtp: 'ok', imap: 'ok' };
  try { await transport(m).verify(); } catch (e) { r.smtp = e.message; }
  const c = imapClient(m);
  try { await c.connect(); await c.logout(); } catch (e) { r.imap = e.message; }
  return r;
}

export async function sendRaw(m, { to, subject, text, html, inReplyTo, references, headers }) {
  return transport(m).sendMail({
    from: { name: m.from_name || '', address: m.email }, to, subject, text, html: html || undefined,
    inReplyTo, references, headers,
  });
}

// ===== Уведомления =====
export async function telegram(text) {
  const t = getSetting('telegram');
  if (!t.botToken || !t.chatId) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${t.botToken}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: t.chatId, text: text.slice(0, 4000), disable_web_page_preview: true }),
    });
    const j = await r.json();
    if (!j.ok) throw new Error(j.description);
    return true;
  } catch (e) { logEvent('error', 'Telegram: ' + e.message); return false; }
}
export async function telegramFindChat(botToken) {
  const r = await fetch(`https://api.telegram.org/bot${botToken}/getUpdates`);
  const j = await r.json();
  if (!j.ok) throw new Error(j.description || 'Неверный токен');
  const chats = new Map();
  for (const u of j.result || []) { const c = (u.message || u.my_chat_member || {}).chat; if (c) chats.set(c.id, c.title || [c.first_name, c.last_name].filter(Boolean).join(' ') || c.username); }
  return [...chats].map(([id, name]) => ({ id: String(id), name }));
}
