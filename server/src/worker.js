// Фоновая отправка писем кампаний и проверка входящих ответов.
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import { simpleParser } from 'mailparser';
import { db, now, today, J, getSetting, setSetting, logEvent, tx, stepTemplates } from './db.js';
import { sendRaw, imapClient, telegram } from './lib/mail.js';
import { renderTemplate } from './lib/render.js';
import { audienceContactIds } from './lib/segments.js';

const TZ = process.env.TZ || 'Europe/Minsk';
const localNow = () => { const d = new Date(); const s = d.toLocaleString('sv-SE', { timeZone: TZ }); return { dow: new Date(s.replace(' ', 'T')).getDay(), min: +s.slice(11, 13) * 60 + +s.slice(14, 16) }; };
const hm = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
export const DEFAULT_SCHEDULE = { days: [1, 2, 3, 4, 5], start: '09:30', end: '17:30', delayMin: 6, delayMax: 18 };

// ===== Лимиты ящиков =====
export function sentToday(mailboxId) {
  const from = new Date(today() + 'T00:00:00').toISOString();
  return db.prepare(`SELECT COUNT(*) n FROM messages WHERE direction='out' AND mailbox_id=? AND status='sent' AND campaign_id IS NOT NULL AND at>=?`).get(mailboxId, from).n;
}
export function limitToday(m) {
  const first = db.prepare(`SELECT MIN(at) a FROM messages WHERE direction='out' AND mailbox_id=? AND status='sent'`).get(m.id).a;
  const days = first ? Math.floor((Date.now() - new Date(first)) / 864e5) : 0;
  return Math.max(1, Math.min(m.daily_limit, m.warmup_start + m.warmup_step * days));
}
function campaignSentToday(cid) {
  const from = new Date(today() + 'T00:00:00').toISOString();
  return db.prepare(`SELECT COUNT(*) n FROM messages WHERE direction='out' AND campaign_id=? AND status='sent' AND at>=?`).get(cid, from).n;
}

// ===== Токен отписки =====
function secret() { let s = getSetting('secret'); if (!s) { s = crypto.randomBytes(24).toString('hex'); setSetting('secret', s); } return s; }
export const unsubToken = cid => `${cid}.${crypto.createHmac('sha256', secret()).update(String(cid)).digest('base64url').slice(0, 16)}`;
export const checkUnsubToken = t => { const [id] = String(t).split('.'); return unsubToken(id) === t ? Number(id) : null; };

// ===== Аудитория кампании =====
// Кто из аудитории попадёт в кампанию, а кто нет и почему
export function audienceBreakdown({ audience, skip_contacted_days = 0, campaignId = 0, ignoreRecent = false }) {
  const all = audienceContactIds(audience || {}, { includeInactive: true });
  const st = new Map(); const chunk = 500;
  for (let i = 0; i < all.length; i += chunk) {
    const part = all.slice(i, i + chunk);
    db.prepare(`SELECT id, status, last_contacted_at FROM contacts WHERE id IN (${part.map(() => '?').join(',')})`).all(...part).forEach(r => st.set(r.id, r));
  }
  const cutoff = !ignoreRecent && skip_contacted_days ? new Date(Date.now() - skip_contacted_days * 864e5).toISOString() : null;
  const busy = new Set(db.prepare(`SELECT e.contact_id FROM enrollments e JOIN campaigns k ON k.id=e.campaign_id WHERE k.status IN ('running','paused') AND k.id<>? AND e.status='active'`).all(campaignId).map(r => r.contact_id));
  const already = new Set(campaignId ? db.prepare('SELECT contact_id FROM enrollments WHERE campaign_id=?').all(campaignId).map(r => r.contact_id) : []);
  const out = { total: all.length, unsubscribed: 0, bounced: 0, blocked: 0, recent: 0, busy: 0, already: 0, eligible: [] };
  for (const id of all) {
    const c = st.get(id); if (!c) continue;
    if (c.status !== 'active') { out[c.status] = (out[c.status] || 0) + 1; continue; }
    if (already.has(id)) { out.already++; continue; }
    if (busy.has(id)) { out.busy++; continue; }
    if (cutoff && c.last_contacted_at && c.last_contacted_at >= cutoff) { out.recent++; continue; }
    out.eligible.push(id);
  }
  out.willAdd = out.eligible.length;
  return out;
}

export function materialize(campaignId, { ignoreRecent = false } = {}) {
  const c = db.prepare('SELECT * FROM campaigns WHERE id=?').get(campaignId); if (!c) return 0;
  const b = audienceBreakdown({ audience: J(c.audience, {}), skip_contacted_days: c.skip_contacted_days || 0, campaignId, ignoreRecent });
  const ins = db.prepare(`INSERT OR IGNORE INTO enrollments(campaign_id, contact_id, step, status, next_at, sort_key, created_at) VALUES(?,?,0,'active',?,?,?)`);
  let added = 0;
  tx(() => { for (const id of b.eligible) added += ins.run(campaignId, id, now(), Math.random(), now()).changes; });
  return added;
}

// Повторная отправка: убираем завершённые записи этой кампании, чтобы те же люди получили цепочку заново.
// Отписавшиеся и несуществующие адреса не вернутся — им писать нельзя.
export function restartCampaign(campaignId, { onlyUnreplied = true } = {}) {
  const statuses = onlyUnreplied ? ['done', 'stopped'] : ['done', 'stopped', 'replied'];
  const removed = db.prepare(`DELETE FROM enrollments WHERE campaign_id=? AND status IN (${statuses.map(() => '?').join(',')})`).run(campaignId, ...statuses).changes;
  const added = materialize(campaignId, { ignoreRecent: true });
  return { removed, added };
}

// ===== Проверка домена получателя =====
// Письмо на несуществующий домен гарантированно вернётся отказом, а отказы портят репутацию ящика.
// Проверяем MX (или A, если MX нет). Сбой DNS (таймаут) считаем «не знаем» и письмо не блокируем.
const domainCache = new Map();
export async function domainAccepts(domain) {
  domain = String(domain || '').toLowerCase();
  const hit = domainCache.get(domain); if (hit && Date.now() - hit.at < 864e5) return hit.ok;
  // Если DNS не работает вообще (нет сети), ничего не помечаем
  if (domain !== 'gmail.com' && !(await domainAccepts('gmail.com'))) return true;
  let ok = true;
  try { const mx = await dns.resolveMx(domain); ok = mx.some(x => x.exchange && x.exchange !== '.'); }
  catch (e) {
    if (e.code === 'ENOTFOUND' || e.code === 'NXDOMAIN') ok = false;
    else if (e.code === 'ENODATA') { try { await dns.resolve4(domain); } catch (e2) { if (['ENOTFOUND', 'ENODATA', 'NXDOMAIN'].includes(e2.code)) ok = false; } }
  }
  if (domain !== 'gmail.com' || ok) domainCache.set(domain, { ok, at: Date.now() });
  return ok;
}
function markDead(contactId, enrollmentId, reason) {
  tx(() => {
    db.prepare(`UPDATE contacts SET status='bounced', notes=TRIM(COALESCE(notes,'') || char(10) || ?) WHERE id=? AND status='active'`).run(reason, contactId);
    if (enrollmentId) db.prepare(`UPDATE enrollments SET status='bounced', finished_at=? WHERE id=?`).run(now(), enrollmentId);
    else db.prepare(`UPDATE enrollments SET status='bounced', finished_at=? WHERE contact_id=? AND status='active'`).run(now(), contactId);
  });
}
// Проверка всей базы раз в сутки: адреса с мёртвыми доменами помечаем недействительными заранее
let domainSweep = 0;
export async function sweepDomains() {
  const rows = db.prepare(`SELECT id, email FROM contacts WHERE status='active'`).all();
  const byDomain = new Map();
  for (const r of rows) { const d = r.email.split('@')[1]?.toLowerCase(); if (d) (byDomain.get(d) || byDomain.set(d, []).get(d)).push(r); }
  const dead = [];
  for (const [d, list] of byDomain) if (!(await domainAccepts(d))) for (const r of list) { markDead(r.id, null, `Домен ${d} не принимает почту (проверка ${today()})`); dead.push(r.email); }
  if (dead.length) logEvent('bounce', `Проверка доменов: недействительных адресов ${dead.length}: ${dead.slice(0, 20).join(', ')}${dead.length > 20 ? '…' : ''}`);
  return { checked: byDomain.size, dead };
}

// ===== Отправка =====
function pickJob(m) {
  const { dow, min } = localNow();
  const camps = db.prepare(`SELECT * FROM campaigns WHERE status='running'`).all().filter(c => {
    const s = { ...DEFAULT_SCHEDULE, ...J(c.schedule, {}) };
    if (!J(c.mailbox_ids, []).includes(m.id)) return false;
    if (!s.days.includes(dow) || min < hm(s.start) || min >= hm(s.end)) return false;
    if (s.startAt && new Date(s.startAt) > new Date()) return false;
    if (c.daily_cap && campaignSentToday(c.id) >= c.daily_cap) return false;
    return true;
  });
  if (!camps.length) return null;
  // справедливо: сначала кампания, из которой давно не отправляли
  camps.sort((a, b) => (db.prepare(`SELECT MAX(at) a FROM messages WHERE campaign_id=?`).get(a.id).a || '').localeCompare(db.prepare(`SELECT MAX(at) a FROM messages WHERE campaign_id=?`).get(b.id).a || ''));
  for (const c of camps) {
    // 1) продолжение цепочки, начатой с этого ящика
    let e = db.prepare(`SELECT * FROM enrollments WHERE campaign_id=? AND status='active' AND step>0 AND mailbox_id=? AND next_at<=? ORDER BY next_at LIMIT 1`).get(c.id, m.id, now());
    // 2) новый контакт
    if (!e) e = db.prepare(`SELECT * FROM enrollments WHERE campaign_id=? AND status='active' AND step=0 AND next_at<=? ORDER BY sort_key LIMIT 1`).get(c.id, now());
    if (e) return { c, e };
  }
  return null;
}

export async function sendStep(m, { c, e }) {
  const steps = db.prepare('SELECT * FROM campaign_steps WHERE campaign_id=? ORDER BY position').all(c.id);
  const step = steps[e.step];
  const contact = db.prepare('SELECT * FROM contacts WHERE id=?').get(e.contact_id);
  if (!step || !contact || contact.status !== 'active') {
    db.prepare(`UPDATE enrollments SET status=?, finished_at=? WHERE id=?`).run(contact && contact.status !== 'active' ? 'stopped' : 'done', now(), e.id);
    return;
  }
  // Вариант письма: в первом шаге берём тот, что отправлялся реже всего; в напоминаниях тот же номер варианта
  const ids = stepTemplates(step);
  let variant = e.variant;
  if (variant == null) {
    const counts = ids.map(t => db.prepare(`SELECT COUNT(*) n FROM enrollments WHERE campaign_id=? AND variant IS NOT NULL AND variant=?`).get(c.id, ids.indexOf(t)).n);
    // При повторной отправке тому же контакту стараемся дать письмо, которое он ещё не получал
    const seen = new Set(db.prepare(`SELECT template_id FROM messages WHERE campaign_id=? AND contact_id=? AND direction='out' AND step=0`).all(c.id, contact.id).map(x => x.template_id));
    let cand = ids.map((t, k) => k).filter(k => !seen.has(ids[k]));
    if (!cand.length) cand = ids.map((t, k) => k);
    const min = Math.min(...cand.map(k => counts[k]));
    const pool = cand.filter(k => counts[k] === min);
    variant = pool[Math.floor(Math.random() * pool.length)] ?? 0;
  }
  const tplId = ids.length ? ids[variant % ids.length] : null;
  const tpl = tplId && db.prepare('SELECT * FROM templates WHERE id=?').get(tplId);
  const domain = contact.email.split('@')[1];
  if (!(await domainAccepts(domain))) {
    markDead(contact.id, e.id, `Домен ${domain} не принимает почту (${today()})`);
    logEvent('bounce', `Не отправлено: домен ${domain} не существует или не принимает почту (${contact.email})`, { campaign_id: c.id, contact_id: contact.id });
    return 'skip';
  }
  if (!tpl) { logEvent('error', `Кампания «${c.name}»: у шага ${e.step + 1} нет шаблона`, { campaign_id: c.id }); db.prepare(`UPDATE campaigns SET status='paused' WHERE id=?`).run(c.id); return; }
  const pub = getSetting('publicUrl');
  const unsubscribeUrl = pub ? `${pub.replace(/\/$/, '')}/u/${unsubToken(contact.id)}` : null;
  const r = renderTemplate(tpl, contact, { unsubscribeUrl });
  const asReply = e.step > 0 && step.as_reply && e.thread_message_id;
  const subject = asReply ? 'Re: ' + (e.thread_subject || r.subject).replace(/^Re:\s*/i, '') : r.subject;
  // Простое письмо выглядит личным: заголовок массовой рассылки ему вредит (см. настройку unsubHeader)
  const mode = getSetting('unsubHeader') || 'html';
  const wantHeader = mode === 'all' || (mode === 'html' && tpl.format === 'html');
  const headers = !wantHeader ? {} : unsubscribeUrl ? { 'List-Unsubscribe': `<${unsubscribeUrl}>, <mailto:${m.email}?subject=unsubscribe>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : { 'List-Unsubscribe': `<mailto:${m.email}?subject=unsubscribe>` };
  try {
    const info = await sendRaw(m, { to: contact.email, subject, text: r.text, html: r.html, inReplyTo: asReply ? e.thread_message_id : undefined, references: asReply ? [e.thread_message_id] : undefined, headers });
    tx(() => {
      db.prepare(`INSERT INTO messages(direction,campaign_id,step,enrollment_id,contact_id,mailbox_id,from_addr,to_addr,subject,body_text,body_html,message_id,in_reply_to,status,is_read,at,template_id) VALUES('out',?,?,?,?,?,?,?,?,?,?,?,?,'sent',1,?,?)`)
        .run(c.id, e.step, e.id, contact.id, m.id, m.email, contact.email, subject, r.text, r.html, info.messageId, asReply ? e.thread_message_id : null, now(), tpl.id);
      const next = steps[e.step + 1];
      db.prepare(`UPDATE enrollments SET variant=?, mailbox_id=?, step=?, status=?, next_at=?, thread_message_id=COALESCE(thread_message_id, ?), thread_subject=COALESCE(thread_subject, ?), finished_at=? WHERE id=?`)
        .run(variant, m.id, e.step + 1, next ? 'active' : 'done', next ? new Date(Date.now() + (next.delay_days || 0) * 864e5).toISOString() : null, info.messageId, subject, next ? null : now(), e.id);
      db.prepare('UPDATE contacts SET last_contacted_at=? WHERE id=?').run(now(), contact.id);
      db.prepare(`UPDATE mailboxes SET last_error=NULL WHERE id=?`).run(m.id);
    });
    logEvent('sent', `${m.email} → ${contact.email} (${contact.company || ''}) шаг ${e.step + 1} «${subject}»`, { campaign_id: c.id, contact_id: contact.id, mailbox_id: m.id });
  } catch (err) {
    const msg = String(err.message || err);
    const code = err.responseCode || 0;
    const recipientProblem = code >= 550 && code < 560 && /(user|mailbox|recipient|address|not exist|unknown|no such|invalid)/i.test(msg);
    if (recipientProblem) {
      tx(() => {
        db.prepare(`UPDATE enrollments SET status='bounced', finished_at=? WHERE id=?`).run(now(), e.id);
        db.prepare(`UPDATE contacts SET status='bounced' WHERE id=?`).run(contact.id);
        db.prepare(`INSERT INTO messages(direction,campaign_id,step,enrollment_id,contact_id,mailbox_id,from_addr,to_addr,subject,status,error,at,template_id) VALUES('out',?,?,?,?,?,?,?,?,'bounced',?,?,?)`).run(c.id, e.step, e.id, contact.id, m.id, m.email, contact.email, subject, msg.slice(0, 500), now(), tpl.id);
      });
      logEvent('bounce', `${contact.email}: ${msg}`, { campaign_id: c.id, contact_id: contact.id, mailbox_id: m.id });
    } else {
      db.prepare(`UPDATE mailboxes SET health='paused', paused_reason=?, last_error=? WHERE id=?`).run('Ошибка отправки', msg.slice(0, 500), m.id);
      logEvent('error', `Ящик ${m.email} поставлен на паузу: ${msg}`, { mailbox_id: m.id, campaign_id: c.id });
      notify('error', `⚠️ Ящик ${m.email} поставлен на паузу\n${msg}`);
    }
  }
}

function checkHealth(m) {
  const last = db.prepare(`SELECT status FROM messages WHERE direction='out' AND mailbox_id=? AND campaign_id IS NOT NULL ORDER BY id DESC LIMIT 40`).all(m.id);
  if (last.length < 15) return;
  const rate = last.filter(x => x.status === 'bounced').length / last.length;
  if (rate > 0.1) {
    db.prepare(`UPDATE mailboxes SET health='paused', paused_reason=? WHERE id=?`).run(`Много недоставленных: ${Math.round(rate * 100)}% из последних ${last.length}`, m.id);
    logEvent('error', `Ящик ${m.email} на паузе: ${Math.round(rate * 100)}% недоставленных`, { mailbox_id: m.id });
    notify('error', `⚠️ Ящик ${m.email} на паузе: слишком много недоставленных писем (${Math.round(rate * 100)}%). Проверьте список адресов.`);
  }
}

let sending = false;
async function sendTick() {
  if (sending) return; sending = true;
  try {
    const boxes = db.prepare(`SELECT * FROM mailboxes WHERE enabled=1 AND health='ok' AND (next_send_at IS NULL OR next_send_at<=?)`).all(now());
    for (const m of boxes) {
      if (sentToday(m.id) >= limitToday(m)) continue;
      const job = pickJob(m); if (!job) continue;
      if (await sendStep(m, job) === 'skip') continue;
      const s = { ...DEFAULT_SCHEDULE, ...J(job.c.schedule, {}) };
      const delay = (s.delayMin + Math.random() * Math.max(0, s.delayMax - s.delayMin)) * 60e3;
      db.prepare('UPDATE mailboxes SET next_send_at=? WHERE id=?').run(new Date(Date.now() + delay).toISOString(), m.id);
      checkHealth(m);
    }
    // завершённые кампании
    for (const c of db.prepare(`SELECT id, name FROM campaigns WHERE status='running'`).all()) {
      const left = db.prepare(`SELECT COUNT(*) n FROM enrollments WHERE campaign_id=? AND status='active'`).get(c.id).n;
      const total = db.prepare(`SELECT COUNT(*) n FROM enrollments WHERE campaign_id=?`).get(c.id).n;
      if (total && !left) { db.prepare(`UPDATE campaigns SET status='done', finished_at=? WHERE id=?`).run(now(), c.id); logEvent('campaign', `Кампания «${c.name}» завершена`, { campaign_id: c.id }); }
    }
  } catch (e) { logEvent('error', 'Отправка: ' + e.message); }
  finally { sending = false; }
}

// ===== Входящие =====
function notify(kind, text) {
  const t = getSetting('telegram');
  if ((kind === 'reply' && t.notifyReplies) || (kind === 'refused' && t.notifyRefusals) || (kind === 'error' && t.notifyErrors)) telegram(text);
}

let checking = false;
export async function checkInbox() {
  if (checking) return { found: 0 }; checking = true; let found = 0;
  const stop = new RegExp(getSetting('stopWords') || 'не надо', 'i');
  try {
    const boxes = db.prepare('SELECT * FROM mailboxes WHERE enabled=1').all();
    const own = new Set(boxes.map(b => b.email.toLowerCase()));
    for (const m of boxes) {
      const cl = imapClient(m);
      try {
        await cl.connect();
        const lock = await cl.getMailboxLock('INBOX');
        try {
          if (!m.last_uid) { // первый запуск: начинаем с текущего места, старую почту не трогаем
            const st = await cl.status('INBOX', { uidNext: true });
            db.prepare('UPDATE mailboxes SET last_uid=?, last_check=? WHERE id=?').run(Math.max(0, (st.uidNext || 1) - 1), now(), m.id);
            continue;
          }
          const uids = ((await cl.search({ uid: `${m.last_uid + 1}:*` }, { uid: true })) || []).filter(u => u > m.last_uid);
          let maxUid = m.last_uid;
          for (const uid of uids) {
            maxUid = Math.max(maxUid, uid);
            const msg = await cl.fetchOne(String(uid), { source: true }, { uid: true });
            if (!msg?.source) continue;
            const p = await simpleParser(msg.source);
            const from = (p.from?.value?.[0]?.address || '').toLowerCase();
            if (own.has(from)) continue;
            const body = (p.text || '').slice(0, 20000);
            // недоставленные
            if (/mailer-daemon|postmaster/i.test(from) || /undeliver|delivery status|не доставлено|failure notice|returned mail|delivery has failed/i.test(p.subject || '')) {
              const out = db.prepare(`SELECT * FROM messages WHERE direction='out' AND mailbox_id=? AND status='sent' AND at>=? ORDER BY id DESC`).all(m.id, new Date(Date.now() - 7 * 864e5).toISOString())
                .find(x => body.toLowerCase().includes(String(x.to_addr).toLowerCase()));
              if (out) {
                tx(() => {
                  db.prepare(`UPDATE messages SET status='bounced', error=? WHERE id=?`).run((p.subject || '').slice(0, 200), out.id);
                  db.prepare(`UPDATE enrollments SET status='bounced', finished_at=? WHERE id=?`).run(now(), out.enrollment_id);
                  db.prepare(`UPDATE contacts SET status='bounced' WHERE id=?`).run(out.contact_id);
                });
                logEvent('bounce', `Не доставлено: ${out.to_addr}`, { contact_id: out.contact_id, mailbox_id: m.id, campaign_id: out.campaign_id });
                checkHealth(m);
              }
              continue;
            }
            // ответ на наше письмо: сначала по заголовкам, потом по адресу
            const refs = [p.inReplyTo, ...(Array.isArray(p.references) ? p.references : p.references ? [p.references] : [])].filter(Boolean);
            let orig = null;
            for (const r of refs) { orig = db.prepare(`SELECT * FROM messages WHERE message_id=? AND direction='out'`).get(r); if (orig) break; }
            const contact = orig ? db.prepare('SELECT * FROM contacts WHERE id=?').get(orig.contact_id) : db.prepare('SELECT * FROM contacts WHERE email=?').get(from);
            if (!contact) continue;
            const hasHistory = db.prepare(`SELECT 1 FROM messages WHERE contact_id=? AND direction='out' LIMIT 1`).get(contact.id);
            if (!orig && !hasHistory) continue;
            const enr = orig?.enrollment_id ? db.prepare('SELECT * FROM enrollments WHERE id=?').get(orig.enrollment_id)
              : db.prepare(`SELECT * FROM enrollments WHERE contact_id=? ORDER BY id DESC LIMIT 1`).get(contact.id);
            const clean = body.split(/\r?\n>|\r?\nOn .{0,200}wrote:|\r?\n.{0,120}(пишет|написал\(а\)):|\r?\n-{2,}\s*\r?\n|\r?\n_{5,}/)[0].trim();
            const refused = stop.test(clean.slice(0, 500));
            tx(() => {
              db.prepare(`INSERT INTO messages(direction,campaign_id,step,enrollment_id,contact_id,mailbox_id,from_addr,to_addr,subject,body_text,message_id,in_reply_to,status,label,is_read,at) VALUES('in',?,?,?,?,?,?,?,?,?,?,?,'received',?,0,?)`)
                .run(enr?.campaign_id ?? null, enr ? Math.max(0, enr.step - 1) : null, enr?.id ?? null, contact.id, m.id, from, m.email, p.subject || '', clean.slice(0, 10000), p.messageId || null, p.inReplyTo || null, refused ? 'refused' : null, (p.date || new Date()).toISOString());
              if (enr && ['active', 'done'].includes(enr.status)) {
                const c = db.prepare('SELECT stop_on_reply FROM campaigns WHERE id=?').get(enr.campaign_id);
                if (refused || c?.stop_on_reply) db.prepare(`UPDATE enrollments SET status=?, finished_at=? WHERE id=?`).run(refused ? 'refused' : 'replied', now(), enr.id);
              }
              db.prepare(`UPDATE contacts SET replied_at=?, status=CASE WHEN ? THEN 'unsubscribed' ELSE status END WHERE id=?`).run(now(), refused ? 1 : 0, contact.id);
            });
            found++;
            const snippet = clean.replace(/\s+/g, ' ').slice(0, 500);
            logEvent(refused ? 'refused' : 'reply', `${contact.company || contact.email}: ${snippet}`, { contact_id: contact.id, mailbox_id: m.id, campaign_id: enr?.campaign_id });
            notify(refused ? 'refused' : 'reply', `${refused ? '🚫 Отказ' : '📩 Новый ответ'}\n${contact.company || ''} (${contact.type || ''})\n${contact.email}${contact.phone ? '\n☎ ' + contact.phone : ''}${contact.address ? '\n📍 ' + contact.address : ''}\nНа ящик: ${m.email}\n\n${snippet}`);
          }
          db.prepare('UPDATE mailboxes SET last_uid=?, last_check=? WHERE id=?').run(maxUid, now(), m.id);
        } finally { lock.release(); }
        await cl.logout();
      } catch (err) {
        db.prepare('UPDATE mailboxes SET last_error=?, last_check=? WHERE id=?').run('IMAP: ' + String(err.message).slice(0, 300), now(), m.id);
        logEvent('error', `IMAP ${m.email}: ${err.message}`, { mailbox_id: m.id });
      }
    }
  } finally { checking = false; }
  return { found };
}

let lastCheck = 0, lastRefresh = 0;
export function startWorker() {
  setInterval(async () => {
    await sendTick();
    const every = Math.max(3, Number(getSetting('checkMinutes')) || 10) * 60e3;
    if (Date.now() - lastCheck > every) { lastCheck = Date.now(); checkInbox().catch(e => logEvent('error', 'Проверка почты: ' + e.message)); }
    if (Date.now() - domainSweep > 864e5) { domainSweep = Date.now(); sweepDomains().catch(e => logEvent('error', 'Проверка доменов: ' + e.message)); }
    if (Date.now() - lastRefresh > 3600e3) { // новые контакты в динамических сегментах
      lastRefresh = Date.now();
      for (const c of db.prepare(`SELECT id FROM campaigns WHERE status='running'`).all()) materialize(c.id);
    }
  }, 15e3);
}
