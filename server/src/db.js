import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'mail_sender.db'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');

const MIGRATIONS = [
  `
  CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT, pass_hash TEXT NOT NULL, role TEXT DEFAULT 'admin', created_at TEXT);
  CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL);
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);

  CREATE TABLE mailboxes (
    id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, from_name TEXT,
    smtp_host TEXT, smtp_port INTEGER, imap_host TEXT, imap_port INTEGER, password TEXT,
    daily_limit INTEGER DEFAULT 20, warmup_start INTEGER DEFAULT 5, warmup_step INTEGER DEFAULT 2,
    enabled INTEGER DEFAULT 1, health TEXT DEFAULT 'ok', last_error TEXT, paused_reason TEXT,
    last_uid INTEGER DEFAULT 0, last_check TEXT, next_send_at TEXT, created_at TEXT);

  CREATE TABLE contacts (
    id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, company TEXT, contact_name TEXT, type TEXT, priority TEXT,
    phone TEXT, address TEXT, district TEXT, website TEXT, tags TEXT DEFAULT '[]', notes TEXT,
    status TEXT DEFAULT 'active', source TEXT, last_contacted_at TEXT, replied_at TEXT, created_at TEXT);
  CREATE INDEX contacts_status ON contacts(status);

  CREATE TABLE lists (id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT, color TEXT, created_at TEXT);
  CREATE TABLE list_contacts (list_id INTEGER REFERENCES lists(id) ON DELETE CASCADE, contact_id INTEGER REFERENCES contacts(id) ON DELETE CASCADE, PRIMARY KEY(list_id, contact_id));

  CREATE TABLE segments (id INTEGER PRIMARY KEY, name TEXT NOT NULL, rules TEXT NOT NULL, created_at TEXT);

  CREATE TABLE templates (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, format TEXT DEFAULT 'plain', subjects TEXT DEFAULT '', preheader TEXT,
    body_text TEXT DEFAULT '', blocks TEXT DEFAULT '[]', updated_at TEXT, created_at TEXT);

  CREATE TABLE campaigns (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, status TEXT DEFAULT 'draft',
    audience TEXT DEFAULT '{"lists":[],"segments":[]}', mailbox_ids TEXT DEFAULT '[]',
    schedule TEXT, daily_cap INTEGER DEFAULT 0, stop_on_reply INTEGER DEFAULT 1, skip_contacted_days INTEGER DEFAULT 30,
    created_at TEXT, started_at TEXT, finished_at TEXT);
  CREATE TABLE campaign_steps (
    id INTEGER PRIMARY KEY, campaign_id INTEGER REFERENCES campaigns(id) ON DELETE CASCADE,
    position INTEGER, delay_days INTEGER DEFAULT 0, template_id INTEGER REFERENCES templates(id), as_reply INTEGER DEFAULT 1);
  CREATE TABLE enrollments (
    id INTEGER PRIMARY KEY, campaign_id INTEGER REFERENCES campaigns(id) ON DELETE CASCADE, contact_id INTEGER REFERENCES contacts(id) ON DELETE CASCADE,
    mailbox_id INTEGER, step INTEGER DEFAULT 0, status TEXT DEFAULT 'active', next_at TEXT, thread_message_id TEXT, thread_subject TEXT,
    sort_key REAL, created_at TEXT, finished_at TEXT, UNIQUE(campaign_id, contact_id));
  CREATE INDEX enroll_due ON enrollments(status, next_at);

  CREATE TABLE messages (
    id INTEGER PRIMARY KEY, direction TEXT, campaign_id INTEGER, step INTEGER, enrollment_id INTEGER, contact_id INTEGER, mailbox_id INTEGER,
    from_addr TEXT, to_addr TEXT, subject TEXT, body_text TEXT, body_html TEXT, message_id TEXT, in_reply_to TEXT,
    status TEXT, error TEXT, label TEXT, is_read INTEGER DEFAULT 0, at TEXT);
  CREATE INDEX messages_contact ON messages(contact_id);
  CREATE INDEX messages_dir ON messages(direction, at);
  CREATE INDEX messages_msgid ON messages(message_id);

  CREATE TABLE events (id INTEGER PRIMARY KEY, at TEXT, kind TEXT, text TEXT, campaign_id INTEGER, contact_id INTEGER, mailbox_id INTEGER);
  `,
  // Несколько писем в одном шаге: получатели получают их по очереди
  `ALTER TABLE campaign_steps ADD COLUMN template_ids TEXT;
  ALTER TABLE enrollments ADD COLUMN variant INTEGER;
  ALTER TABLE messages ADD COLUMN template_id INTEGER;
  UPDATE campaign_steps SET template_ids = json_array(template_id) WHERE template_id IS NOT NULL;`,
];

db.exec('CREATE TABLE IF NOT EXISTS _migrations (n INTEGER PRIMARY KEY)');
const done = new Set(db.prepare('SELECT n FROM _migrations').all().map(r => r.n));
MIGRATIONS.forEach((sql, i) => {
  if (done.has(i)) return;
  db.exec('BEGIN'); db.exec(sql); db.prepare('INSERT INTO _migrations(n) VALUES(?)').run(i); db.exec('COMMIT');
});

export const now = () => new Date().toISOString();
export const today = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: process.env.TZ || 'Europe/Minsk' });
export const J = (s, d = null) => { try { return s == null ? d : JSON.parse(s); } catch { return d; } };

// Все варианты писем шага (template_ids), с запасным вариантом из старого template_id
export const stepTemplates = s => { const a = J(s?.template_ids, null); return Array.isArray(a) && a.length ? a.filter(Boolean).map(Number) : s?.template_id ? [s.template_id] : []; };

export function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

const SETTING_DEFAULTS = {
  brand: {
    companyName: '7level', logoUrl: '', primary: '#091B36', accent: '#85CED1', dark: '#091B36', text: '#354F68', background: '#F0F9FC', font: 'Arial, Helvetica, sans-serif',
    signature: 'Руслан Гимранов\n7level, компьютеры и сети для офисов в Минске\n+375 25 773-81-13 (звонки, Telegram, Viber)',
    footer: '7level, Минск. +375 25 773-81-13 (звонки, Telegram, Viber)',
  },
  telegram: { botToken: '', chatId: '', notifyReplies: true, notifyRefusals: false, notifyErrors: true },
  notifyEmail: '',
  stopWords: 'не надо|не нужно|не интерес|неинтерес|не пишите|удалите|отпиш|unsubscribe|спам|не актуально|неактуально',
  publicUrl: '',
  // Заголовок List-Unsubscribe: html — только в письмах с дизайном, all — во всех, none — нигде
  unsubHeader: 'html',
  checkMinutes: 10,
};
export function getSetting(key) {
  const r = db.prepare('SELECT value FROM settings WHERE key=?').get(key);
  const def = SETTING_DEFAULTS[key];
  const v = r ? J(r.value, def) : def;
  return def && typeof def === 'object' && !Array.isArray(def) ? { ...def, ...v } : v;
}
// Переход на фирменный стиль 7level: старые цвета по умолчанию заменяем фирменными
export function applyBrandKit() {
  const r = db.prepare(`SELECT value FROM settings WHERE key='brand'`).get(); if (!r) return;
  const b = J(r.value, {});
  // Старые цвета (синий по умолчанию, фиолетовый бренд-кит) меняем на гайдбук 7level: ночной синий + Aqua Splash
  if (!b.primary || ['#2563eb', '#500a85'].includes(b.primary.toLowerCase())) {
    setSetting('brand', { ...b, primary: '#091B36', accent: '#85CED1', dark: '#091B36', text: '#354F68', background: '#F0F9FC' });
  }
  // Ссылки t.me в подписи и подвале строже оцениваются фильтрами: оставляем ник без ссылки
  const cur = J(db.prepare(`SELECT value FROM settings WHERE key='brand'`).get().value, {});
  const fix = v => typeof v === 'string' ? v.replace(/(https?:\/\/)?t\.me\/(rusminsk031)/g, '@$2') : v;
  if (/t\.me\/rusminsk031/.test(`${cur.signature} ${cur.footer}`)) setSetting('brand', { ...cur, signature: fix(cur.signature), footer: fix(cur.footer) });
}
export function setSetting(key, value) {
  db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value));
}
export function logEvent(kind, text, ids = {}) {
  db.prepare('INSERT INTO events(at,kind,text,campaign_id,contact_id,mailbox_id) VALUES(?,?,?,?,?,?)')
    .run(now(), kind, text, ids.campaign_id ?? null, ids.contact_id ?? null, ids.mailbox_id ?? null);
  console.log(`[${kind}] ${text}`);
}
