import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db, now, J, tx, getSetting, setSetting, logEvent, applyBrandKit, stepTemplates } from './db.js';
import * as auth from './lib/auth.js';
import { PRESETS, presetFor, testMailbox, sendRaw, telegram, telegramFindChat } from './lib/mail.js';
import { renderTemplate } from './lib/render.js';
import { spamCheck } from './lib/spamcheck.js';
import { FIELDS, OPS, countSegment, rulesToSql, audienceContactIds } from './lib/segments.js';
import { stageFile, commitImport, CONTACT_FIELDS } from './lib/importer.js';
import { legacyAvailable, importLegacy } from './lib/legacy.js';
import { startWorker, checkInbox, materialize, audienceBreakdown, restartCampaign, sentToday, limitToday, checkUnsubToken, DEFAULT_SCHEDULE } from './worker.js';
import { seedDefaults, seedBrand, seedLetters, seedDesign, seedPersonal } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LEGACY_DB = process.env.LEGACY_DB || '/legacy/mailer.db';
const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '5mb' }));
app.use(cookieParser());
const upload = multer({ limits: { fileSize: 20 * 1024 * 1024 } });
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(e => { console.error(e); res.status(400).json({ error: e.message }); });
const r = express.Router();

// ===== Первый запуск и вход =====
r.get('/setup/status', (req, res) => res.json({ needsSetup: auth.needsSetup(), legacy: legacyAvailable(LEGACY_DB) }));
r.post('/setup', wrap(async (req, res) => {
  if (!auth.needsSetup()) return res.status(403).json({ error: 'Администратор уже создан' });
  const { name, email, password, importLegacy: doLegacy } = req.body;
  if (!email || !/@/.test(email)) throw new Error('Укажите email');
  if (!password || password.length < 8) throw new Error('Пароль должен быть не короче 8 символов');
  const id = Number(db.prepare('INSERT INTO users(email,name,pass_hash,role,created_at) VALUES(?,?,?,?,?)').run(email.trim().toLowerCase(), name || '', auth.hashPassword(password), 'admin', now()).lastInsertRowid);
  let legacy = null;
  if (doLegacy && legacyAvailable(LEGACY_DB)) legacy = importLegacy(LEGACY_DB);
  seedDefaults(); seedBrand(); seedLetters(); seedDesign(); seedPersonal();
  if (!getSetting('notifyEmail')) setSetting('notifyEmail', email.trim().toLowerCase());
  auth.createSession(res, id);
  res.json({ ok: true, legacy });
}));
r.post('/auth/login', wrap(async (req, res) => {
  const wait = auth.loginThrottle(req.ip);
  if (wait) return res.status(429).json({ error: `Слишком много попыток. Подождите ${wait} с.` });
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(String(req.body.email || '').trim().toLowerCase());
  if (!u || !auth.verifyPassword(req.body.password || '', u.pass_hash)) { auth.loginFailed(req.ip); return res.status(401).json({ error: 'Неверный email или пароль' }); }
  auth.loginOk(req.ip); auth.createSession(res, u.id); res.json({ ok: true });
}));
r.post('/auth/logout', (req, res) => { auth.destroySession(req, res); res.json({ ok: true }); });
r.get('/auth/me', (req, res) => { const u = auth.currentUser(req); u ? res.json(u) : res.status(401).json({ error: auth.needsSetup() ? 'setup' : 'auth' }); });

r.use(auth.requireAuth);

r.post('/auth/password', wrap(async (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  if (!auth.verifyPassword(req.body.current || '', u.pass_hash)) throw new Error('Текущий пароль неверный');
  if ((req.body.next || '').length < 8) throw new Error('Новый пароль короче 8 символов');
  db.prepare('UPDATE users SET pass_hash=? WHERE id=?').run(auth.hashPassword(req.body.next), u.id);
  res.json({ ok: true });
}));

// ===== Обзор =====
r.get('/dashboard', (req, res) => {
  const since = new Date(Date.now() - 29 * 864e5); since.setHours(0, 0, 0, 0);
  const days = db.prepare(`SELECT substr(at,1,10) d, direction, SUM(CASE WHEN status='bounced' THEN 1 ELSE 0 END) b, COUNT(*) n FROM messages WHERE at>=? AND (direction='in' OR campaign_id IS NOT NULL) GROUP BY 1,2`).all(since.toISOString());
  const tot = db.prepare(`SELECT
      (SELECT COUNT(*) FROM messages WHERE direction='out' AND campaign_id IS NOT NULL AND status='sent') sent,
      (SELECT COUNT(*) FROM messages WHERE direction='out' AND status='bounced') bounced,
      (SELECT COUNT(DISTINCT contact_id) FROM messages WHERE direction='in' AND COALESCE(label,'')<>'refused') replied,
      (SELECT COUNT(DISTINCT contact_id) FROM messages WHERE direction='in' AND label='refused') refused,
      (SELECT COUNT(*) FROM messages WHERE direction='in' AND is_read=0) unread,
      (SELECT COUNT(*) FROM contacts) contacts,
      (SELECT COUNT(*) FROM contacts WHERE status='active') active_contacts,
      (SELECT COUNT(*) FROM enrollments e JOIN campaigns c ON c.id=e.campaign_id WHERE c.status='running' AND e.status='active' AND e.step=0) queue`).get();
  const contacted = db.prepare(`SELECT COUNT(DISTINCT contact_id) n FROM messages WHERE direction='out' AND status='sent'`).get().n;
  res.json({
    totals: { ...tot, contacted, replyRate: contacted ? tot.replied / contacted : 0 },
    days, mailboxes: mailboxesView(),
    campaigns: db.prepare(`SELECT id, name, status FROM campaigns WHERE status IN ('running','paused') ORDER BY id DESC`).all().map(c => ({ ...c, ...campaignStats(c.id) })),
    replies: db.prepare(`SELECT m.id, m.contact_id, m.subject, substr(m.body_text,1,240) body, m.label, m.is_read, m.at, c.company, c.email, c.type FROM messages m JOIN contacts c ON c.id=m.contact_id WHERE m.direction='in' ORDER BY m.at DESC LIMIT 6`).all(),
  });
});

// ===== Ящики =====
function mailboxesView() {
  return db.prepare('SELECT * FROM mailboxes ORDER BY id').all().map(m => {
    const last = db.prepare(`SELECT status FROM messages WHERE direction='out' AND mailbox_id=? AND campaign_id IS NOT NULL ORDER BY id DESC LIMIT 100`).all(m.id);
    const { password, ...rest } = m;
    return { ...rest, has_password: !!password, sent_today: sentToday(m.id), limit_today: limitToday(m), sent_total: db.prepare(`SELECT COUNT(*) n FROM messages WHERE direction='out' AND mailbox_id=? AND status='sent'`).get(m.id).n, bounce_rate: last.length ? last.filter(x => x.status === 'bounced').length / last.length : 0 };
  });
}
r.get('/mailboxes', (req, res) => res.json({ items: mailboxesView(), presets: PRESETS }));
r.post('/mailboxes', wrap(async (req, res) => {
  const b = req.body; const p = presetFor(b.email) || {};
  const m = { email: String(b.email || '').trim().toLowerCase(), from_name: b.from_name || '', smtp_host: b.smtp_host || p.smtp_host, smtp_port: +(b.smtp_port || p.smtp_port || 465), imap_host: b.imap_host || p.imap_host, imap_port: +(b.imap_port || p.imap_port || 993), password: String(b.password || '').replace(/\s/g, '') };
  if (!m.smtp_host || !m.imap_host) throw new Error('Для этого домена укажите SMTP и IMAP вручную');
  if (b.verify !== false) { const t = await testMailbox(m); if (t.smtp !== 'ok' || t.imap !== 'ok') return res.status(400).json({ error: 'Не удалось подключиться', test: t }); }
  db.prepare(`INSERT INTO mailboxes(email,from_name,smtp_host,smtp_port,imap_host,imap_port,password,daily_limit,warmup_start,warmup_step,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
    .run(m.email, m.from_name, m.smtp_host, m.smtp_port, m.imap_host, m.imap_port, m.password, +(b.daily_limit || 20), +(b.warmup_start || 5), +(b.warmup_step || 2), now());
  logEvent('mailbox', `Подключён ящик ${m.email}`); res.json({ ok: true });
}));
r.put('/mailboxes/:id', wrap(async (req, res) => {
  const m = db.prepare('SELECT * FROM mailboxes WHERE id=?').get(req.params.id); if (!m) return res.sendStatus(404);
  const allowed = ['from_name', 'smtp_host', 'smtp_port', 'imap_host', 'imap_port', 'daily_limit', 'warmup_start', 'warmup_step', 'enabled'];
  for (const k of allowed) if (k in req.body) db.prepare(`UPDATE mailboxes SET ${k}=? WHERE id=?`).run(typeof req.body[k] === 'boolean' ? +req.body[k] : req.body[k], m.id);
  if (req.body.password) db.prepare('UPDATE mailboxes SET password=? WHERE id=?').run(String(req.body.password).replace(/\s/g, ''), m.id);
  res.json({ ok: true });
}));
r.post('/mailboxes/:id/test', wrap(async (req, res) => {
  const m = db.prepare('SELECT * FROM mailboxes WHERE id=?').get(req.params.id); if (!m) return res.sendStatus(404);
  const t = await testMailbox(m);
  db.prepare('UPDATE mailboxes SET last_error=? WHERE id=?').run(t.smtp === 'ok' && t.imap === 'ok' ? null : `SMTP: ${t.smtp}; IMAP: ${t.imap}`, m.id);
  res.json(t);
}));
r.post('/mailboxes/:id/resume', (req, res) => { db.prepare(`UPDATE mailboxes SET health='ok', paused_reason=NULL, last_error=NULL, next_send_at=NULL WHERE id=?`).run(req.params.id); res.json({ ok: true }); });
r.delete('/mailboxes/:id', (req, res) => { db.prepare('DELETE FROM mailboxes WHERE id=?').run(req.params.id); res.json({ ok: true }); });

// ===== Контакты =====
function contactsQuery(q) {
  const where = [], args = [];
  if (q.q) { where.push(`(c.company LIKE ? OR c.email LIKE ? OR c.type LIKE ? OR c.address LIKE ? OR c.phone LIKE ? OR c.tags LIKE ?)`); args.push(...Array(6).fill(`%${q.q}%`)); }
  if (q.status) { where.push('c.status=?'); args.push(q.status); }
  if (q.list) { where.push('c.id IN (SELECT contact_id FROM list_contacts WHERE list_id=?)'); args.push(+q.list); }
  if (q.segment) { const s = db.prepare('SELECT rules FROM segments WHERE id=?').get(q.segment); if (s) { const x = rulesToSql(J(s.rules)); where.push(x.where); args.push(...x.args); } }
  if (q.rules) { const x = rulesToSql(typeof q.rules === 'string' ? J(q.rules) : q.rules); where.push(x.where); args.push(...x.args); }
  return { where: where.length ? 'WHERE ' + where.join(' AND ') : '', args };
}
r.get('/contacts', (req, res) => {
  const { where, args } = contactsQuery(req.query);
  const per = Math.min(200, +(req.query.per || 50)), page = Math.max(1, +(req.query.page || 1));
  const sort = { company: 'c.company COLLATE NOCASE', recent: 'c.last_contacted_at DESC', replied: 'c.replied_at DESC', created: 'c.id DESC' }[req.query.sort] || 'c.id DESC';
  const total = db.prepare(`SELECT COUNT(*) n FROM contacts c ${where}`).get(...args).n;
  const items = db.prepare(`SELECT c.* FROM contacts c ${where} ORDER BY ${sort} NULLS LAST LIMIT ? OFFSET ?`).all(...args, per, (page - 1) * per).map(c => ({ ...c, tags: J(c.tags, []) }));
  res.json({ total, items, page, per });
});
r.get('/contacts/fields', (req, res) => res.json({ fields: FIELDS, ops: OPS, importFields: Object.keys(CONTACT_FIELDS) }));
r.get('/contacts/export.csv', (req, res) => {
  const { where, args } = contactsQuery(req.query);
  const cols = ['email', 'company', 'contact_name', 'type', 'priority', 'phone', 'address', 'district', 'website', 'tags', 'status', 'last_contacted_at', 'replied_at', 'notes'];
  const esc = s => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  const rows = db.prepare(`SELECT c.* FROM contacts c ${where} ORDER BY c.id`).all(...args);
  res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', 'attachment; filename="contacts.csv"').send('﻿' + [cols.join(';'), ...rows.map(r => cols.map(c => esc(r[c])).join(';'))].join('\r\n'));
});
r.get('/contacts/:id', (req, res) => {
  const c = db.prepare('SELECT * FROM contacts WHERE id=?').get(req.params.id); if (!c) return res.sendStatus(404);
  res.json({
    ...c, tags: J(c.tags, []),
    lists: db.prepare('SELECT l.id, l.name, l.color FROM lists l JOIN list_contacts lc ON lc.list_id=l.id WHERE lc.contact_id=?').all(c.id),
    messages: db.prepare(`SELECT m.*, k.name campaign FROM messages m LEFT JOIN campaigns k ON k.id=m.campaign_id WHERE m.contact_id=? ORDER BY m.at`).all(c.id),
    enrollments: db.prepare(`SELECT e.*, k.name campaign, k.status campaign_status FROM enrollments e JOIN campaigns k ON k.id=e.campaign_id WHERE e.contact_id=?`).all(c.id),
  });
});
const CONTACT_COLS = ['company', 'contact_name', 'type', 'priority', 'phone', 'address', 'district', 'website', 'notes', 'status'];
r.post('/contacts', wrap(async (req, res) => {
  const b = req.body; const email = String(b.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) throw new Error('Неверный email');
  const id = Number(db.prepare(`INSERT INTO contacts(email, ${CONTACT_COLS.join(',')}, tags, source, created_at) VALUES(?,${CONTACT_COLS.map(() => '?').join(',')},?,?,?)`)
    .run(email, ...CONTACT_COLS.map(k => k === 'status' ? (b.status || 'active') : (b[k] || null)), JSON.stringify(b.tags || []), 'manual', now()).lastInsertRowid);
  for (const l of b.lists || []) db.prepare('INSERT OR IGNORE INTO list_contacts VALUES(?,?)').run(l, id);
  res.json({ id });
}));
r.patch('/contacts/:id', (req, res) => {
  for (const k of CONTACT_COLS) if (k in req.body) db.prepare(`UPDATE contacts SET ${k}=? WHERE id=?`).run(req.body[k], req.params.id);
  if ('tags' in req.body) db.prepare('UPDATE contacts SET tags=? WHERE id=?').run(JSON.stringify(req.body.tags), req.params.id);
  if (req.body.status && req.body.status !== 'active') db.prepare(`UPDATE enrollments SET status='stopped', finished_at=? WHERE contact_id=? AND status='active'`).run(now(), req.params.id);
  res.json({ ok: true });
});
r.post('/contacts/bulk', wrap(async (req, res) => {
  const { action, value } = req.body;
  let ids = req.body.ids;
  if (req.body.filter) { const { where, args } = contactsQuery(req.body.filter); ids = db.prepare(`SELECT c.id FROM contacts c ${where}`).all(...args).map(r => r.id); }
  ids = (ids || []).map(Number);
  tx(() => {
    for (const id of ids) {
      if (action === 'addToList') db.prepare('INSERT OR IGNORE INTO list_contacts VALUES(?,?)').run(+value, id);
      else if (action === 'removeFromList') db.prepare('DELETE FROM list_contacts WHERE list_id=? AND contact_id=?').run(+value, id);
      else if (action === 'setStatus') { db.prepare('UPDATE contacts SET status=? WHERE id=?').run(value, id); if (value !== 'active') db.prepare(`UPDATE enrollments SET status='stopped' WHERE contact_id=? AND status='active'`).run(id); }
      else if (action === 'addTag') { const t = J(db.prepare('SELECT tags FROM contacts WHERE id=?').get(id)?.tags, []); if (!t.includes(value)) db.prepare('UPDATE contacts SET tags=? WHERE id=?').run(JSON.stringify([...t, value]), id); }
      else if (action === 'delete') db.prepare('DELETE FROM contacts WHERE id=?').run(id);
    }
  });
  res.json({ ok: true, count: ids.length });
}));
r.post('/contacts/import/stage', upload.single('file'), wrap(async (req, res) => { if (!req.file) throw new Error('Нет файла'); res.json(await stageFile(req.file.originalname, req.file.buffer)); }));
r.post('/contacts/import/commit', wrap(async (req, res) => { const x = commitImport(req.body.id, req.body.mapping, req.body); logEvent('import', `Импорт: новых ${x.added}, обновлено ${x.updated}, пропущено ${x.skipped}`); res.json(x); }));

// ===== Списки и сегменты =====
r.get('/lists', (req, res) => res.json(db.prepare(`SELECT l.*, (SELECT COUNT(*) FROM list_contacts lc JOIN contacts c ON c.id=lc.contact_id WHERE lc.list_id=l.id) total, (SELECT COUNT(*) FROM list_contacts lc JOIN contacts c ON c.id=lc.contact_id WHERE lc.list_id=l.id AND c.status='active') active FROM lists l ORDER BY l.id`).all()));
r.post('/lists', (req, res) => res.json({ id: Number(db.prepare('INSERT INTO lists(name,description,color,created_at) VALUES(?,?,?,?)').run(req.body.name || 'Новый список', req.body.description || '', req.body.color || '#64748b', now()).lastInsertRowid) }));
r.put('/lists/:id', (req, res) => { db.prepare('UPDATE lists SET name=?, description=?, color=? WHERE id=?').run(req.body.name, req.body.description || '', req.body.color || '#64748b', req.params.id); res.json({ ok: true }); });
r.delete('/lists/:id', (req, res) => { db.prepare('DELETE FROM lists WHERE id=?').run(req.params.id); res.json({ ok: true }); });

r.get('/segments', (req, res) => res.json(db.prepare('SELECT * FROM segments ORDER BY id').all().map(s => ({ ...s, rules: J(s.rules), count: countSegment(J(s.rules)) }))));
r.post('/segments', (req, res) => res.json({ id: Number(db.prepare('INSERT INTO segments(name,rules,created_at) VALUES(?,?,?)').run(req.body.name || 'Новый сегмент', JSON.stringify(req.body.rules || { match: 'all', conditions: [] }), now()).lastInsertRowid) }));
r.put('/segments/:id', (req, res) => { db.prepare('UPDATE segments SET name=?, rules=? WHERE id=?').run(req.body.name, JSON.stringify(req.body.rules), req.params.id); res.json({ ok: true }); });
r.delete('/segments/:id', (req, res) => { db.prepare('DELETE FROM segments WHERE id=?').run(req.params.id); res.json({ ok: true }); });
r.post('/segments/preview', (req, res) => {
  const { where, args } = rulesToSql(req.body.rules);
  res.json({ count: countSegment(req.body.rules), sample: db.prepare(`SELECT c.id, c.company, c.email, c.type FROM contacts c WHERE ${where} AND c.status='active' LIMIT 8`).all(...args) });
});

// ===== Шаблоны писем =====
const tplOut = t => t && ({ ...t, blocks: J(t.blocks, []) });
r.get('/templates', (req, res) => res.json(db.prepare(`SELECT t.*, (SELECT COUNT(*) FROM campaign_steps s WHERE s.template_id=t.id OR EXISTS(SELECT 1 FROM json_each(COALESCE(s.template_ids,'[]')) j WHERE j.value=t.id)) used FROM templates t ORDER BY t.updated_at DESC`).all().map(tplOut)));
r.get('/templates/:id', (req, res) => { const t = db.prepare('SELECT * FROM templates WHERE id=?').get(req.params.id); t ? res.json(tplOut(t)) : res.sendStatus(404); });
r.post('/templates', (req, res) => {
  const b = req.body;
  res.json({ id: Number(db.prepare('INSERT INTO templates(name,format,subjects,preheader,body_text,blocks,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(b.name || 'Новое письмо', b.format || 'plain', b.subjects || '', b.preheader || '', b.body_text || '', JSON.stringify(b.blocks || []), now(), now()).lastInsertRowid) });
});
r.put('/templates/:id', (req, res) => {
  const b = req.body;
  db.prepare('UPDATE templates SET name=?, format=?, subjects=?, preheader=?, body_text=?, blocks=?, updated_at=? WHERE id=?').run(b.name, b.format, b.subjects || '', b.preheader || '', b.body_text || '', JSON.stringify(b.blocks || []), now(), req.params.id);
  res.json({ ok: true });
});
r.post('/templates/:id/duplicate', (req, res) => {
  const t = db.prepare('SELECT * FROM templates WHERE id=?').get(req.params.id); if (!t) return res.sendStatus(404);
  res.json({ id: Number(db.prepare('INSERT INTO templates(name,format,subjects,preheader,body_text,blocks,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(t.name + ' (копия)', t.format, t.subjects, t.preheader, t.body_text, t.blocks, now(), now()).lastInsertRowid) });
});
r.delete('/templates/:id', wrap(async (req, res) => {
  if (db.prepare(`SELECT 1 FROM campaign_steps s WHERE s.template_id=?1 OR EXISTS(SELECT 1 FROM json_each(COALESCE(s.template_ids,'[]')) j WHERE j.value=?1)`).get(+req.params.id)) throw new Error('Шаблон используется в кампании');
  db.prepare('DELETE FROM templates WHERE id=?').run(req.params.id); res.json({ ok: true });
}));
// Что фильтр узнает об отправителе: ящики, лимиты, заголовки и история рассылок
function spamContext() {
  const pub = getSetting('publicUrl') || ''; const mode = getSetting('unsubHeader') || 'html';
  const st = db.prepare(`SELECT (SELECT COUNT(*) FROM messages WHERE direction='out' AND campaign_id IS NOT NULL) sent, (SELECT COUNT(*) FROM messages WHERE direction='out' AND status='bounced') bounced, (SELECT COUNT(DISTINCT contact_id) FROM messages WHERE direction='in' AND COALESCE(label,'')<>'refused') replied, (SELECT COUNT(DISTINCT contact_id) FROM messages WHERE direction='in' AND label='refused') + (SELECT COUNT(*) FROM contacts WHERE status='unsubscribed') refused`).get();
  return { mailboxes: db.prepare('SELECT email, daily_limit, enabled FROM mailboxes').all(), listUnsubscribe: mode === 'all', unsubDyn: /duckdns|no-ip|ddns|hopto|zapto|ngrok/i.test(pub), stats: st };
}
const sampleContact = id => (id && db.prepare('SELECT * FROM contacts WHERE id=?').get(id)) || { company: 'ООО «Пример»', type: 'Офис компании', district: 'Ленинский', email: 'info@example.by' };
r.post('/templates/preview', (req, res) => {
  const tpl = req.body.template; const out = renderTemplate(tpl, sampleContact(req.body.contactId), { unsubscribeUrl: tpl.format === 'html' && getSetting('publicUrl') ? getSetting('publicUrl') + '/u/demo' : null });
  res.json({ ...out, spam: spamCheck({ ...out, format: tpl.format, tpl, ctx: spamContext() }) });
});
r.post('/templates/test-send', wrap(async (req, res) => {
  const m = db.prepare('SELECT * FROM mailboxes WHERE id=?').get(req.body.mailboxId); if (!m) throw new Error('Выберите ящик');
  const out = renderTemplate(req.body.template, sampleContact(req.body.contactId));
  await sendRaw(m, { to: req.body.to, subject: '[Тест] ' + out.subject, text: out.text, html: out.html });
  logEvent('test', `Тестовое письмо ${m.email} → ${req.body.to}`, { mailbox_id: m.id }); res.json({ ok: true });
}));

// ===== Кампании =====
function campaignStats(id) {
  const e = Object.fromEntries(db.prepare('SELECT status, COUNT(*) n FROM enrollments WHERE campaign_id=? GROUP BY status').all(id).map(r => [r.status, r.n]));
  const total = Object.values(e).reduce((a, b) => a + b, 0);
  const sent = db.prepare(`SELECT COUNT(*) n FROM messages WHERE campaign_id=? AND direction='out' AND status='sent'`).get(id).n;
  const contacted = db.prepare(`SELECT COUNT(DISTINCT contact_id) n FROM messages WHERE campaign_id=? AND direction='out'`).get(id).n;
  const waiting = db.prepare(`SELECT COUNT(*) n FROM enrollments WHERE campaign_id=? AND status='active' AND step=0`).get(id).n;
  return { total, waiting, contacted, sent, replied: e.replied || 0, refused: e.refused || 0, bounced: e.bounced || 0, done: e.done || 0, inSequence: (e.active || 0) - waiting, replyRate: contacted ? (e.replied || 0) / contacted : 0 };
}
const campOut = c => ({ ...c, audience: J(c.audience, { lists: [], segments: [] }), mailbox_ids: J(c.mailbox_ids, []), schedule: { ...DEFAULT_SCHEDULE, ...J(c.schedule, {}) } });
r.get('/campaigns', (req, res) => res.json(db.prepare('SELECT * FROM campaigns ORDER BY id DESC').all().map(c => ({ ...campOut(c), stats: campaignStats(c.id), steps: db.prepare('SELECT COUNT(*) n FROM campaign_steps WHERE campaign_id=?').get(c.id).n }))));
r.get('/campaigns/:id', (req, res) => {
  const c = db.prepare('SELECT * FROM campaigns WHERE id=?').get(req.params.id); if (!c) return res.sendStatus(404);
  const steps = db.prepare('SELECT s.*, t.name template_name, t.format FROM campaign_steps s LEFT JOIN templates t ON t.id=s.template_id WHERE s.campaign_id=? ORDER BY position').all(c.id);
  const tname = db.prepare('SELECT name, format FROM templates WHERE id=?');
  steps.forEach(s => { s.template_ids = stepTemplates(s); s.variants = s.template_ids.map(t => ({ id: t, ...(tname.get(t) || { name: 'Письмо удалено' }) })); });
  const funnel = steps.map((s, i) => ({
    step: i, name: s.template_name,
    variants: s.template_ids.length > 1 || db.prepare(`SELECT 1 FROM messages WHERE campaign_id=? AND step=? AND direction='out' AND template_id IS NOT NULL AND template_id<>? LIMIT 1`).get(c.id, i, s.template_ids[0] || 0)
      ? db.prepare(`SELECT o.template_id id, COALESCE(t.name,'Письмо удалено') name, COUNT(*) sent,
          SUM(CASE WHEN EXISTS(SELECT 1 FROM messages x WHERE x.direction='in' AND x.enrollment_id=o.enrollment_id AND x.step=o.step AND COALESCE(x.label,'')<>'refused') THEN 1 ELSE 0 END) replied
          FROM messages o LEFT JOIN templates t ON t.id=o.template_id WHERE o.campaign_id=? AND o.step=? AND o.direction='out' AND o.status='sent' AND o.template_id IS NOT NULL GROUP BY o.template_id`).all(c.id, i)
          .concat(s.template_ids.map(t => ({ id: t, name: tname.get(t)?.name || 'Письмо удалено', sent: 0, replied: 0 })))
          .filter((v, k, a) => a.findIndex(x => x.id === v.id) === k)
      : null,
    sent: db.prepare(`SELECT COUNT(*) n FROM messages WHERE campaign_id=? AND direction='out' AND step=? AND status='sent'`).get(c.id, i).n,
    replied: db.prepare(`SELECT COUNT(DISTINCT contact_id) n FROM messages WHERE campaign_id=? AND direction='in' AND step=? AND COALESCE(label,'')<>'refused'`).get(c.id, i).n,
  }));
  const byType = db.prepare(`SELECT COALESCE(ct.type,'—') type, COUNT(*) n, SUM(CASE WHEN e.status='replied' THEN 1 ELSE 0 END) replied FROM enrollments e JOIN contacts ct ON ct.id=e.contact_id WHERE e.campaign_id=? AND e.step>0 GROUP BY 1 ORDER BY n DESC LIMIT 12`).all(c.id);
  const bySubject = db.prepare(`SELECT o.subject, COUNT(*) n, SUM(CASE WHEN EXISTS(SELECT 1 FROM messages i WHERE i.direction='in' AND i.enrollment_id=o.enrollment_id AND COALESCE(i.label,'')<>'refused') THEN 1 ELSE 0 END) replied FROM messages o WHERE o.campaign_id=? AND o.direction='out' AND o.step=0 AND o.status='sent' GROUP BY o.subject ORDER BY n DESC LIMIT 10`).all(c.id);
  const days = db.prepare(`SELECT substr(at,1,10) d, direction, COUNT(*) n FROM messages WHERE campaign_id=? GROUP BY 1,2 ORDER BY 1`).all(c.id);
  res.json({ ...campOut(c), steps, stats: campaignStats(c.id), funnel, byType, bySubject, days, audienceCount: audienceContactIds(J(c.audience, {})).length });
});
r.get('/campaigns/:id/recipients', (req, res) => {
  const st = req.query.status; const args = [req.params.id]; let w = '';
  if (st === 'waiting') w = `AND e.status='active' AND e.step=0`; else if (st === 'sequence') w = `AND e.status='active' AND e.step>0`; else if (st) { w = 'AND e.status=?'; args.push(st); }
  const page = Math.max(1, +(req.query.page || 1));
  res.json({
    total: db.prepare(`SELECT COUNT(*) n FROM enrollments e WHERE e.campaign_id=? ${w}`).get(...args).n,
    items: db.prepare(`SELECT e.*, c.company, c.email, c.type, m.email mailbox FROM enrollments e JOIN contacts c ON c.id=e.contact_id LEFT JOIN mailboxes m ON m.id=e.mailbox_id WHERE e.campaign_id=? ${w} ORDER BY COALESCE(e.finished_at, e.next_at) DESC LIMIT 50 OFFSET ?`).all(...args, (page - 1) * 50),
  });
});
function saveCampaign(id, b) {
  const cols = { name: b.name, audience: JSON.stringify(b.audience || { lists: [], segments: [] }), mailbox_ids: JSON.stringify(b.mailbox_ids || []), schedule: JSON.stringify({ ...DEFAULT_SCHEDULE, ...(b.schedule || {}) }), daily_cap: +(b.daily_cap || 0), stop_on_reply: b.stop_on_reply === false ? 0 : 1, skip_contacted_days: +(b.skip_contacted_days ?? 30) };
  tx(() => {
    if (!id) id = Number(db.prepare(`INSERT INTO campaigns(${Object.keys(cols).join(',')}, status, created_at) VALUES(${Object.keys(cols).map(() => '?').join(',')}, 'draft', ?)`).run(...Object.values(cols), now()).lastInsertRowid);
    else db.prepare(`UPDATE campaigns SET ${Object.keys(cols).map(k => `${k}=?`).join(',')} WHERE id=?`).run(...Object.values(cols), id);
    if (Array.isArray(b.steps)) {
      const sentSteps = db.prepare(`SELECT MAX(step) m FROM messages WHERE campaign_id=?`).get(id).m;
      if (sentSteps != null && b.steps.length <= sentSteps) throw new Error('Нельзя удалить шаги, по которым уже отправлены письма');
      db.prepare('DELETE FROM campaign_steps WHERE campaign_id=?').run(id);
      b.steps.forEach((s, i) => {
        const ids = [...new Set((Array.isArray(s.template_ids) && s.template_ids.length ? s.template_ids : [s.template_id]).filter(Boolean).map(Number))];
        db.prepare('INSERT INTO campaign_steps(campaign_id,position,delay_days,template_id,template_ids,as_reply) VALUES(?,?,?,?,?,?)').run(id, i, i === 0 ? 0 : +(s.delay_days || 3), ids[0] || null, JSON.stringify(ids), i === 0 ? 0 : (s.as_reply === false ? 0 : 1));
      });
    }
  });
  return id;
}
r.post('/campaigns', wrap(async (req, res) => res.json({ id: saveCampaign(null, req.body) })));
r.put('/campaigns/:id', wrap(async (req, res) => { saveCampaign(+req.params.id, req.body); res.json({ ok: true }); }));
r.post('/campaigns/audience-count', (req, res) => { const { eligible, ...b } = audienceBreakdown({ audience: req.body.audience, skip_contacted_days: +(req.body.skip_contacted_days ?? 0), campaignId: +(req.body.id || 0) }); res.json({ count: b.willAdd, ...b }); });
r.get('/campaigns/:id/breakdown', (req, res) => { const c = db.prepare('SELECT * FROM campaigns WHERE id=?').get(req.params.id); if (!c) return res.sendStatus(404); const { eligible, ...b } = audienceBreakdown({ audience: J(c.audience, {}), skip_contacted_days: c.skip_contacted_days || 0, campaignId: c.id }); res.json(b); });
r.post('/campaigns/:id/restart', wrap(async (req, res) => {
  const c = db.prepare('SELECT * FROM campaigns WHERE id=?').get(req.params.id); if (!c) return res.sendStatus(404);
  const r2 = restartCampaign(c.id, { onlyUnreplied: req.body.onlyUnreplied !== false });
  if (c.status === 'done') db.prepare(`UPDATE campaigns SET status='paused', finished_at=NULL WHERE id=?`).run(c.id);
  logEvent('campaign', `Кампания «${c.name}» перезапущена: снова в очереди ${r2.added}`, { campaign_id: c.id });
  res.json(r2);
}));
r.post('/campaigns/:id/start', wrap(async (req, res) => {
  const c = db.prepare('SELECT * FROM campaigns WHERE id=?').get(req.params.id); if (!c) return res.sendStatus(404);
  const steps = db.prepare('SELECT * FROM campaign_steps WHERE campaign_id=? ORDER BY position').all(c.id);
  if (!steps.length || steps.some(s => !stepTemplates(s).length)) throw new Error('Добавьте письмо в каждый шаг');
  if (!J(c.mailbox_ids, []).length) throw new Error('Выберите хотя бы один ящик');
  const added = materialize(c.id);
  db.prepare(`UPDATE campaigns SET status='running', started_at=COALESCE(started_at, ?) WHERE id=?`).run(now(), c.id);
  logEvent('campaign', `Кампания «${c.name}» запущена, добавлено получателей: ${added}`, { campaign_id: c.id });
  res.json({ ok: true, added });
}));
r.post('/campaigns/:id/pause', (req, res) => { db.prepare(`UPDATE campaigns SET status='paused' WHERE id=? AND status='running'`).run(req.params.id); logEvent('campaign', 'Кампания на паузе', { campaign_id: +req.params.id }); res.json({ ok: true }); });
r.post('/campaigns/:id/stop', (req, res) => { tx(() => { db.prepare(`UPDATE campaigns SET status='done', finished_at=? WHERE id=?`).run(now(), req.params.id); db.prepare(`UPDATE enrollments SET status='stopped', finished_at=? WHERE campaign_id=? AND status='active'`).run(now(), req.params.id); }); res.json({ ok: true }); });
r.post('/campaigns/:id/refresh', (req, res) => res.json({ added: materialize(+req.params.id) }));
r.post('/campaigns/:id/duplicate', (req, res) => {
  const c = campOut(db.prepare('SELECT * FROM campaigns WHERE id=?').get(req.params.id));
  const steps = db.prepare('SELECT * FROM campaign_steps WHERE campaign_id=? ORDER BY position').all(c.id);
  res.json({ id: saveCampaign(null, { ...c, name: c.name + ' (копия)', steps }) });
});
r.delete('/campaigns/:id', wrap(async (req, res) => {
  const c = db.prepare('SELECT status FROM campaigns WHERE id=?').get(req.params.id);
  if (c?.status === 'running') throw new Error('Сначала поставьте кампанию на паузу');
  db.prepare('DELETE FROM campaigns WHERE id=?').run(req.params.id); res.json({ ok: true });
}));

// ===== Входящие =====
r.get('/inbox', (req, res) => {
  const where = [`m.direction='in'`], args = [];
  if (req.query.label === 'none') where.push('m.label IS NULL'); else if (req.query.label) { where.push('m.label=?'); args.push(req.query.label); }
  if (req.query.unread) where.push('m.is_read=0');
  if (req.query.q) { where.push('(c.company LIKE ? OR c.email LIKE ? OR m.body_text LIKE ?)'); args.push(...Array(3).fill(`%${req.query.q}%`)); }
  const page = Math.max(1, +(req.query.page || 1));
  res.json({
    counts: db.prepare(`SELECT COALESCE(label,'none') label, COUNT(*) n, SUM(1-is_read) unread FROM messages WHERE direction='in' GROUP BY 1`).all(),
    items: db.prepare(`SELECT m.id, m.contact_id, m.subject, substr(m.body_text,1,300) body, m.label, m.is_read, m.at, m.mailbox_id, c.company, c.email, c.type, c.phone, k.name campaign, mb.email mailbox FROM messages m JOIN contacts c ON c.id=m.contact_id LEFT JOIN campaigns k ON k.id=m.campaign_id LEFT JOIN mailboxes mb ON mb.id=m.mailbox_id WHERE ${where.join(' AND ')} ORDER BY m.at DESC LIMIT 50 OFFSET ?`).all(...args, (page - 1) * 50),
  });
});
r.patch('/messages/:id', (req, res) => {
  if ('label' in req.body) db.prepare('UPDATE messages SET label=? WHERE id=?').run(req.body.label || null, req.params.id);
  if ('is_read' in req.body) db.prepare('UPDATE messages SET is_read=? WHERE id=?').run(req.body.is_read ? 1 : 0, req.params.id);
  if (req.body.label === 'refused') { const m = db.prepare('SELECT contact_id FROM messages WHERE id=?').get(req.params.id); if (m) db.prepare(`UPDATE contacts SET status='unsubscribed' WHERE id=?`).run(m.contact_id); }
  res.json({ ok: true });
});
r.post('/inbox/reply', wrap(async (req, res) => {
  const orig = db.prepare('SELECT * FROM messages WHERE id=?').get(req.body.messageId); if (!orig) throw new Error('Письмо не найдено');
  const m = db.prepare('SELECT * FROM mailboxes WHERE id=?').get(orig.mailbox_id) || db.prepare('SELECT * FROM mailboxes WHERE enabled=1 LIMIT 1').get();
  const contact = db.prepare('SELECT * FROM contacts WHERE id=?').get(orig.contact_id);
  const subject = 'Re: ' + String(orig.subject || '').replace(/^(Re:\s*)+/i, '');
  const info = await sendRaw(m, { to: contact.email, subject, text: req.body.text, inReplyTo: orig.message_id || undefined, references: orig.message_id ? [orig.message_id] : undefined });
  db.prepare(`INSERT INTO messages(direction,contact_id,mailbox_id,campaign_id,from_addr,to_addr,subject,body_text,message_id,in_reply_to,status,is_read,at) VALUES('out',?,?,NULL,?,?,?,?,?,?,'sent',1,?)`).run(contact.id, m.id, m.email, contact.email, subject, req.body.text, info.messageId, orig.message_id, now());
  db.prepare('UPDATE messages SET is_read=1 WHERE id=?').run(orig.id);
  res.json({ ok: true });
}));
r.post('/inbox/check', wrap(async (req, res) => res.json(await checkInbox())));

// ===== Настройки =====
r.get('/settings', (req, res) => {
  const t = getSetting('telegram');
  res.json({ brand: getSetting('brand'), telegram: { ...t, botToken: t.botToken ? '••••' + t.botToken.slice(-4) : '' }, notifyEmail: getSetting('notifyEmail'), stopWords: getSetting('stopWords'), publicUrl: getSetting('publicUrl'), unsubHeader: getSetting('unsubHeader'), checkMinutes: getSetting('checkMinutes'), legacy: legacyAvailable(LEGACY_DB) && !db.prepare(`SELECT 1 FROM contacts WHERE source='OpenStreetMap' LIMIT 1`).get() });
});
r.put('/settings', (req, res) => {
  const b = req.body;
  if (b.brand) setSetting('brand', { ...getSetting('brand'), ...b.brand });
  if (b.telegram) { const cur = getSetting('telegram'); const t = { ...cur, ...b.telegram }; if (!b.telegram.botToken || b.telegram.botToken.startsWith('••••')) t.botToken = cur.botToken; setSetting('telegram', t); }
  for (const k of ['notifyEmail', 'stopWords', 'publicUrl', 'unsubHeader', 'checkMinutes']) if (k in b) setSetting(k, b[k]);
  res.json({ ok: true });
});
r.post('/settings/telegram/chats', wrap(async (req, res) => res.json(await telegramFindChat(req.body.botToken && !req.body.botToken.startsWith('••••') ? req.body.botToken : getSetting('telegram').botToken))));
r.post('/settings/telegram/test', wrap(async (req, res) => { if (!(await telegram('✅ Рассыльщик 7level подключён. Сюда будут приходить ответы клиентов.'))) throw new Error('Не удалось отправить. Проверьте токен и чат.'); res.json({ ok: true }); }));
r.post('/settings/legacy-import', wrap(async (req, res) => { if (!legacyAvailable(LEGACY_DB)) throw new Error('Файл первой версии не найден'); res.json(importLegacy(LEGACY_DB)); }));

r.get('/events', (req, res) => res.json(db.prepare(`SELECT * FROM events ${req.query.kind ? 'WHERE kind=?' : ''} ORDER BY id DESC LIMIT 300`).all(...(req.query.kind ? [req.query.kind] : []))));

app.use('/api', r);

const WEB = path.resolve(process.env.WEB_DIR || path.resolve(__dirname, '../../web/dist'));

// ===== Отписка (публичная страница) =====
// GET только показывает кнопку: почтовые сканеры открывают ссылки сами, и отписка по GET срабатывала бы без человека.
// POST отписывает: это и кнопка на странице, и «отписаться в один клик» из Gmail/Яндекса (RFC 8058).
const BRAND_PAGE = '/brand';
const unsubPage = (title, text, { seven = 'hello', form = '' } = {}) => `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · 7level</title><link rel="icon" href="/favicon.ico"></head>
<body style="margin:0;font:16px/1.55 Arial,Helvetica,sans-serif;background:#F0F9FC;color:#091B36;display:grid;place-items:center;min-height:100vh;padding:16px;box-sizing:border-box">
<main style="background:#fff;border:1px solid #D5E0EA;padding:32px 28px;border-radius:8px;max-width:420px;width:100%;text-align:center;box-sizing:border-box">
<img src="${BRAND_PAGE}/horizontal-color.svg" alt="7level" width="150" height="40" style="image-rendering:pixelated">
<div style="margin:22px 0 10px"><img src="${BRAND_PAGE}/${seven === 'hello' || seven === 'done' ? 'icon-color.svg' : 'icons/' + ({ error: 'camera', waiting: 'wifi', diagnosis: 'pc', repair: 'print' }[seven] || 'pc') + '-light.svg'}" alt="" width="64" height="64" style="image-rendering:pixelated"></div>
<h1 style="font-size:22px;margin:0 0 8px;color:#091B36;letter-spacing:-0.5px">${title}</h1><p style="color:#354F68;margin:0">${text}</p>${form}</main></body></html>`;
function unsubscribeForm(req, res) {
  const id = checkUnsubToken(req.params.token);
  if (!id) return res.status(404).send(unsubPage('Ссылка недействительна', 'Возможно, она устарела. Просто ответьте на письмо словами «не пишите», и мы больше не побеспокоим.', { seven: 'error' }));
  const c = db.prepare('SELECT status FROM contacts WHERE id=?').get(id);
  if (c?.status === 'unsubscribed') return res.send(unsubPage('Вы уже отписаны', 'Писем от 7level больше не будет.', { seven: 'done' }));
  res.send(unsubPage('Отписаться от писем 7level?', 'Нажмите кнопку, и мы больше не будем вам писать.', {
    seven: 'waiting',
    form: `<form method="post" style="margin-top:24px"><button type="submit" style="font:700 15px Arial,sans-serif;background:#85CED1;color:#091B36;border:0;border-radius:7px;padding:14px 24px;cursor:pointer">Отписаться</button></form>`,
  }));
}
function unsubscribeDo(req, res) {
  const id = checkUnsubToken(req.params.token);
  if (!id) return res.status(404).send(unsubPage('Ссылка недействительна', 'Возможно, она устарела.', { seven: 'error' }));
  const c = db.prepare('SELECT email, company, status FROM contacts WHERE id=?').get(id);
  if (c && c.status !== 'unsubscribed') {
    tx(() => { db.prepare(`UPDATE contacts SET status='unsubscribed' WHERE id=?`).run(id); db.prepare(`UPDATE enrollments SET status='refused', finished_at=? WHERE contact_id=? AND status='active'`).run(now(), id); });
    logEvent('unsubscribe', `Отписка по ссылке: ${c.company || c.email}`, { contact_id: id });
    if (getSetting('telegram').notifyRefusals) telegram(`🚫 Отписался: ${c.company || ''} ${c.email}`).catch(() => {});
  }
  res.send(unsubPage('Вы отписаны', 'Мы больше не будем присылать вам письма. Извините за беспокойство.', { seven: 'done' }));
}
const unsubRoutes = a => {
  a.use(express.urlencoded({ extended: false, limit: '10kb' }));
  a.get('/u/:token', unsubscribeForm);
  a.post('/u/:token', unsubscribeDo);
};
unsubRoutes(app);

// Отдельный порт для интернета: только страница отписки и картинки бренда. Админка через него недоступна.
const PUBLIC_PORT = +(process.env.PUBLIC_PORT || 8781);
if (PUBLIC_PORT) {
  const pub = express();
  pub.disable('x-powered-by');
  pub.set('trust proxy', true);
  unsubRoutes(pub);
  pub.use('/brand', express.static(path.join(WEB, 'brand'), { maxAge: '7d', fallthrough: false }));
  pub.get('/favicon.ico', (req, res) => res.sendFile(path.join(WEB, 'favicon.ico')));
  pub.get('/', (req, res) => res.send(unsubPage('7level', 'Здесь находится страница отписки от писем 7level. Чтобы отписаться, откройте ссылку из письма.<br><br>Связаться с нами: <a href="https://t.me/rusminsk031" style="color:#006968">t.me/rusminsk031</a>')));
  pub.use((req, res) => res.status(404).send(unsubPage('Страница не найдена', 'Здесь только отписка от писем 7level.', { seven: 'error' })));
  pub.listen(PUBLIC_PORT, () => console.log(`mail_sender (публичная отписка): http://localhost:${PUBLIC_PORT}`));
}

// ===== Веб-интерфейс =====
if (fs.existsSync(WEB)) {
  app.use(express.static(WEB, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(WEB, 'index.html')));
}

applyBrandKit(); seedBrand(); seedLetters(); seedDesign(); seedPersonal();
startWorker();
const PORT = +(process.env.PORT || 8780);
app.listen(PORT, () => console.log(`mail_sender: http://localhost:${PORT}`));
