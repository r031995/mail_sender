import { db } from '../db.js';

// Поля, по которым можно фильтровать контакты
export const FIELDS = {
  company: { label: 'Компания', col: 'c.company', kind: 'text' },
  type: { label: 'Тип бизнеса', col: 'c.type', kind: 'text' },
  priority: { label: 'Приоритет', col: 'c.priority', kind: 'text' },
  address: { label: 'Адрес', col: 'c.address', kind: 'text' },
  district: { label: 'Район', col: 'c.district', kind: 'text' },
  email: { label: 'Email', col: 'c.email', kind: 'text' },
  tags: { label: 'Теги', col: 'c.tags', kind: 'text' },
  status: { label: 'Статус контакта', col: 'c.status', kind: 'text' },
  list: { label: 'Входит в список', kind: 'list' },
  last_contacted: { label: 'Последнее письмо', col: 'c.last_contacted_at', kind: 'date' },
  replied: { label: 'Отвечал когда-либо', kind: 'bool' },
};

export const OPS = {
  text: ['contains', 'not_contains', 'equals', 'not_equals', 'empty', 'not_empty'],
  list: ['in', 'not_in'],
  date: ['never', 'older_than_days', 'within_days'],
  bool: ['is_true', 'is_false'],
};

// rules = { match: 'all' | 'any', conditions: [{ field, op, value }] }
export function rulesToSql(rules) {
  const parts = [], args = [];
  for (const c of rules?.conditions || []) {
    const f = FIELDS[c.field]; if (!f) continue;
    const v = c.value ?? '';
    if (f.kind === 'text') {
      const col = `COALESCE(${f.col},'')`;
      if (c.op === 'contains') { parts.push(`${col} LIKE ? COLLATE NOCASE`); args.push(`%${v}%`); }
      else if (c.op === 'not_contains') { parts.push(`${col} NOT LIKE ? COLLATE NOCASE`); args.push(`%${v}%`); }
      else if (c.op === 'equals') { parts.push(`${col} = ? COLLATE NOCASE`); args.push(String(v)); }
      else if (c.op === 'not_equals') { parts.push(`${col} <> ? COLLATE NOCASE`); args.push(String(v)); }
      else if (c.op === 'empty') parts.push(`${col} = ''`);
      else if (c.op === 'not_empty') parts.push(`${col} <> ''`);
    } else if (f.kind === 'list') {
      const ids = (Array.isArray(v) ? v : [v]).map(Number).filter(Boolean);
      if (!ids.length) continue;
      const q = `c.id ${c.op === 'not_in' ? 'NOT ' : ''}IN (SELECT contact_id FROM list_contacts WHERE list_id IN (${ids.map(() => '?').join(',')}))`;
      parts.push(q); args.push(...ids);
    } else if (f.kind === 'date') {
      if (c.op === 'never') parts.push(`${f.col} IS NULL`);
      else if (c.op === 'older_than_days') { parts.push(`(${f.col} IS NULL OR ${f.col} < ?)`); args.push(new Date(Date.now() - Number(v) * 864e5).toISOString()); }
      else if (c.op === 'within_days') { parts.push(`${f.col} >= ?`); args.push(new Date(Date.now() - Number(v) * 864e5).toISOString()); }
    } else if (f.kind === 'bool') {
      parts.push(c.op === 'is_true' ? 'c.replied_at IS NOT NULL' : 'c.replied_at IS NULL');
    }
  }
  if (!parts.length) return { where: '1=1', args };
  return { where: '(' + parts.join(rules.match === 'any' ? ' OR ' : ' AND ') + ')', args };
}

export function segmentContactIds(rules) {
  const { where, args } = rulesToSql(rules);
  return db.prepare(`SELECT c.id FROM contacts c WHERE ${where}`).all(...args).map(r => r.id);
}
export function countSegment(rules) {
  const { where, args } = rulesToSql(rules);
  return db.prepare(`SELECT COUNT(*) n FROM contacts c WHERE ${where} AND c.status='active'`).get(...args).n;
}

// Аудитория кампании: объединение списков и сегментов, только активные контакты
export function audienceContactIds(audience, { includeInactive = false } = {}) {
  const ids = new Set();
  for (const lid of audience?.lists || []) db.prepare('SELECT contact_id FROM list_contacts WHERE list_id=?').all(lid).forEach(r => ids.add(r.contact_id));
  for (const sid of audience?.segments || []) {
    const s = db.prepare('SELECT rules FROM segments WHERE id=?').get(sid);
    if (s) segmentContactIds(JSON.parse(s.rules)).forEach(id => ids.add(id));
  }
  if (!ids.size) return [];
  const all = [...ids];
  if (includeInactive) return all;
  const active = new Set();
  for (let i = 0; i < all.length; i += 500) {
    const chunk = all.slice(i, i + 500);
    db.prepare(`SELECT id FROM contacts WHERE status='active' AND id IN (${chunk.map(() => '?').join(',')})`).all(...chunk).forEach(r => active.add(r.id));
  }
  return [...active];
}
