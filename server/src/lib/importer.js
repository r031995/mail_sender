import ExcelJS from 'exceljs';
import crypto from 'node:crypto';
import { db, now, tx } from '../db.js';

// Колонки контакта и слова, по которым их угадываем в шапке файла
export const CONTACT_FIELDS = {
  email: ['email', 'e-mail', 'почта', 'mail'],
  company: ['компан', 'назван', 'организац', 'company', 'name'],
  contact_name: ['контактное лицо', 'фио', 'имя', 'contact'],
  type: ['тип', 'категор', 'сфера', 'type'],
  priority: ['приоритет', 'priority'],
  phone: ['телефон', 'phone', 'тел'],
  address: ['адрес', 'address'],
  district: ['район', 'district'],
  website: ['сайт', 'website', 'site', 'url'],
  tags: ['теги', 'tags'],
  notes: ['заметк', 'коммент', 'notes'],
};

function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const sep = [';', ',', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x.trim())) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some(x => x.trim())) rows.push(row);
  return rows;
}

async function parseXlsx(buf) {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
  const ws = wb.worksheets[0]; const rows = [];
  ws.eachRow({ includeEmpty: false }, r => {
    const vals = []; for (let i = 1; i <= ws.columnCount; i++) { const v = r.getCell(i).value; vals.push(v == null ? '' : typeof v === 'object' ? (v.text || v.result || v.hyperlink || String(v)) : String(v)); }
    rows.push(vals);
  });
  return rows;
}

const pending = new Map(); // временное хранилище загруженных файлов до подтверждения
export async function stageFile(name, buf) {
  const rows = /\.xlsx$/i.test(name) ? await parseXlsx(buf) : parseCsv(buf.toString('utf8'));
  if (rows.length < 2) throw new Error('В файле нет строк с данными');
  const headers = rows[0].map(h => String(h).trim());
  const mapping = {};
  headers.forEach((h, i) => {
    const low = h.toLowerCase();
    for (const [f, words] of Object.entries(CONTACT_FIELDS)) if (!Object.values(mapping).includes(f) && words.some(w => low.includes(w))) { mapping[i] = f; break; }
  });
  const id = crypto.randomBytes(8).toString('hex');
  pending.set(id, { rows: rows.slice(1), headers, at: Date.now() });
  for (const [k, v] of pending) if (Date.now() - v.at > 3600e3) pending.delete(k);
  return { id, headers, mapping, sample: rows.slice(1, 6), total: rows.length - 1 };
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;
export function commitImport(id, mapping, { listId, newListName, tags = [], update = false } = {}) {
  const p = pending.get(id); if (!p) throw new Error('Файл устарел, загрузите заново');
  let list = listId ? Number(listId) : null;
  if (!list && newListName) list = Number(db.prepare('INSERT INTO lists(name, created_at) VALUES(?,?)').run(newListName, now()).lastInsertRowid);
  const cols = Object.entries(mapping).filter(([, f]) => f && CONTACT_FIELDS[f]);
  let added = 0, updated = 0, skipped = 0;
  const ins = db.prepare(`INSERT INTO contacts(email, company, contact_name, type, priority, phone, address, district, website, tags, notes, source, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(email) DO NOTHING`);
  const link = db.prepare('INSERT OR IGNORE INTO list_contacts(list_id, contact_id) VALUES(?,?)');
  tx(() => {
    for (const r of p.rows) {
      const c = {}; for (const [i, f] of cols) c[f] = String(r[i] ?? '').trim();
      c.email = (c.email || '').split(/[;,\s]+/)[0].toLowerCase();
      if (!EMAIL_RE.test(c.email)) { skipped++; continue; }
      const t = JSON.stringify([...new Set([...(c.tags ? c.tags.split(/[,;]/).map(x => x.trim()).filter(Boolean) : []), ...tags])]);
      const res = ins.run(c.email, c.company || null, c.contact_name || null, c.type || null, c.priority || null, c.phone || null, c.address || null, c.district || null, c.website || null, t, c.notes || null, 'import', now());
      let cid = res.changes ? Number(res.lastInsertRowid) : db.prepare('SELECT id FROM contacts WHERE email=?').get(c.email).id;
      if (res.changes) added++;
      else if (update) {
        const sets = cols.map(([, f]) => f).filter(f => f !== 'email' && f !== 'tags' && c[f]);
        if (sets.length) { db.prepare(`UPDATE contacts SET ${sets.map(f => `${f}=?`).join(',')} WHERE id=?`).run(...sets.map(f => c[f]), cid); updated++; } else skipped++;
      } else skipped++;
      if (list) link.run(list, cid);
    }
  });
  pending.delete(id);
  return { added, updated, skipped, listId: list };
}
