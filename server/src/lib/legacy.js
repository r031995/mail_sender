// Перенос данных из первой версии рассыльщика (mailer-7level, файл mailer.db)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { db, now, tx, logEvent, setSetting } from '../db.js';

export function legacyAvailable(file) { return !!file && fs.existsSync(file); }

export function importLegacy(file) {
  const old = new DatabaseSync(file, { readOnly: true });
  const S = Object.fromEntries(old.prepare('SELECT key, value FROM settings').all().map(r => [r.key, JSON.parse(r.value)]));
  const mapId = new Map(), mbEmail = new Map();
  const stats = { mailboxes: 0, contacts: 0, enrollments: 0, messages: 0 };
  tx(() => {
    for (const m of old.prepare('SELECT * FROM mailboxes').all()) {
      const r = db.prepare(`INSERT INTO mailboxes(email, from_name, smtp_host, smtp_port, imap_host, imap_port, password, daily_limit, warmup_start, warmup_step, enabled, last_uid, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(email) DO NOTHING`)
        .run(m.email, m.from_name, m.smtp_host, m.smtp_port, m.imap_host, m.imap_port, m.password, m.per_day || 10, S.rampStart || 5, S.rampStep || 1, m.enabled, m.last_uid || 0, m.created_at || now());
      mapId.set(m.id, r.changes ? Number(r.lastInsertRowid) : db.prepare('SELECT id FROM mailboxes WHERE email=?').get(m.email).id);
      mbEmail.set(mapId.get(m.id), m.email);
      stats.mailboxes += r.changes;
    }
    const listId = Number(db.prepare('INSERT INTO lists(name, description, color, created_at) VALUES(?,?,?,?)').run('Минск — компании с email', 'Перенесено из первой версии рассыльщика (OpenStreetMap)', '#2563eb', now()).lastInsertRowid);
    const queueId = Number(db.prepare('INSERT INTO lists(name, description, color, created_at) VALUES(?,?,?,?)').run('Минск — в рассылке', 'Те, кто был в очереди первой версии (без гос. организаций и с нужным приоритетом)', '#16a34a', now()).lastInsertRowid);

    const subjects = S.subjects || 'Аудит компьютеров и сети для вашего офиса';
    const t1 = Number(db.prepare(`INSERT INTO templates(name, format, subjects, body_text, created_at, updated_at) VALUES(?,?,?,?,?,?)`).run('Холодное письмо: бесплатный аудит', 'plain', subjects, S.body || '', now(), now()).lastInsertRowid);
    const t2 = Number(db.prepare(`INSERT INTO templates(name, format, subjects, body_text, created_at, updated_at) VALUES(?,?,?,?,?,?)`).run('Напоминание через 5 дней', 'plain', subjects, S.followup || '', now(), now()).lastInsertRowid);
    const schedule = { days: S.days || [1, 2, 3, 4, 5], start: S.windowStart || '09:30', end: S.windowEnd || '17:30', delayMin: S.delayMin || 6, delayMax: S.delayMax || 20 };
    const boxes = [...mapId.values()];
    const cid = Number(db.prepare(`INSERT INTO campaigns(name, status, audience, mailbox_ids, schedule, skip_contacted_days, created_at, started_at) VALUES(?,?,?,?,?,0,?,?)`)
      .run('Холодная рассылка по Минску', 'paused', JSON.stringify({ lists: [queueId], segments: [] }), JSON.stringify(boxes), JSON.stringify(schedule), now(), now()).lastInsertRowid);
    db.prepare('INSERT INTO campaign_steps(campaign_id, position, delay_days, template_id, as_reply) VALUES(?,?,?,?,?)').run(cid, 0, 0, t1, 0);
    db.prepare('INSERT INTO campaign_steps(campaign_id, position, delay_days, template_id, as_reply) VALUES(?,?,?,?,?)').run(cid, 1, S.followupDays || 5, t2, 1);

    const STATUS = { stopped: 'blocked', bounced: 'bounced', refused: 'unsubscribed' };
    const prios = S.priorities || ['A', 'B'];
    for (const l of old.prepare('SELECT * FROM leads').all()) {
      const r = db.prepare(`INSERT INTO contacts(email, company, type, priority, phone, address, website, status, notes, source, last_contacted_at, replied_at, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(email) DO NOTHING`)
        .run(l.email, l.name, l.type, l.prio, l.phone, l.addr, l.site, STATUS[l.status] || 'active', l.note || null, 'OpenStreetMap', l.follow_at || l.sent_at || null, l.replied_at || null, l.created_at || now());
      if (!r.changes) continue;
      stats.contacts++;
      const contactId = Number(r.lastInsertRowid);
      db.prepare('INSERT OR IGNORE INTO list_contacts(list_id, contact_id) VALUES(?,?)').run(listId, contactId);
      if (l.status === 'stopped' || (l.status === 'new' && !prios.includes(l.prio))) continue;
      db.prepare('INSERT OR IGNORE INTO list_contacts(list_id, contact_id) VALUES(?,?)').run(queueId, contactId);
      const mb = l.mailbox_id ? mapId.get(l.mailbox_id) : null;
      const st = { new: ['active', 0], sent: ['active', 1], followup: ['done', 2], replied: ['replied', 1], refused: ['refused', 1], bounced: ['bounced', 1] }[l.status] || ['active', 0];
      const next = l.status === 'new' ? now() : l.status === 'sent' ? new Date(new Date(l.sent_at).getTime() + (S.followupDays || 5) * 864e5).toISOString() : null;
      const e = db.prepare(`INSERT INTO enrollments(campaign_id, contact_id, mailbox_id, step, status, next_at, thread_message_id, thread_subject, sort_key, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)`)
        .run(cid, contactId, mb, st[1], st[0], next, l.msg_id || null, l.subject || null, l.sort_key ?? Math.random(), now());
      stats.enrollments++;
      const eid = Number(e.lastInsertRowid);
      const addMsg = (dir, step, subject, mid, at, extra = {}) => { db.prepare(`INSERT INTO messages(direction, campaign_id, step, enrollment_id, contact_id, mailbox_id, from_addr, to_addr, subject, body_text, message_id, status, label, is_read, at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(dir, cid, step, eid, contactId, mb, dir === 'out' ? (mbEmail.get(mb) || null) : l.email, dir === 'out' ? l.email : null, subject, extra.body || null, mid || null, extra.status || 'sent', extra.label || null, 1, at); stats.messages++; };
      if (l.sent_at) addMsg('out', 0, l.subject, l.msg_id, l.sent_at, { status: l.status === 'bounced' ? 'bounced' : 'sent' });
      if (l.follow_at) addMsg('out', 1, 'Re: ' + (l.subject || ''), l.follow_msg_id, l.follow_at);
      if (l.replied_at) addMsg('in', 0, 'Re: ' + (l.subject || ''), null, l.replied_at, { body: l.reply_text, status: 'received', label: l.status === 'refused' ? 'refused' : null });
    }
  });
  old.close();
  if (S.notifyTo) setSetting('notifyEmail', S.notifyTo);
  logEvent('import', `Перенос из первой версии: ящиков ${stats.mailboxes}, контактов ${stats.contacts}, в кампании ${stats.enrollments}`);
  return stats;
}
