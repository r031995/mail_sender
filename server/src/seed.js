import { db, now, getSetting, setSetting } from './db.js';
import { PLAIN_LETTERS, HTML_LETTERS } from './letters.js';

const HTML_BLOCKS = [
  { id: 'b1', type: 'header', align: 'center', logo: 'wordmark' },
  { id: 'b0', type: 'seven', state: 'hello', align: 'center', width: 120 },
  { id: 'b2', type: 'heading', align: 'center', text: 'Проверим IT в {{company|вашем офисе}}' },
  { id: 'b3', type: 'text', text: 'Здравствуйте!\n\nПриеду на час и проверю компьютеры, сеть, принтеры и видеонаблюдение. Вы ничего не платите, а после визита вы получите письменный список рисков и рекомендаций.\n\n• компьютеры и ноутбуки\n• сеть и Wi-Fi\n• принтеры, МФУ и кассы\n• видеонаблюдение' },
  { id: 'b4', type: 'button', align: 'center', label: 'Записаться на аудит', url: 'https://t.me/rusminsk031' },
  { id: 'b5', type: 'signature' },
  { id: 'b6', type: 'footer' },
];

export function seedDefaults() {
  const ins = db.prepare('INSERT INTO templates(name,format,subjects,body_text,blocks,created_at,updated_at) VALUES(?,?,?,?,?,?,?)');
  if (!db.prepare(`SELECT COUNT(*) n FROM templates WHERE format='plain'`).get().n)
    for (const l of PLAIN_LETTERS) ins.run(l.name, 'plain', l.subjects, l.body, '[]', now(), now());
  if (db.prepare(`SELECT COUNT(*) n FROM templates WHERE format='html'`).get().n) return;
  for (const l of HTML_LETTERS) ins.run(l.name, 'html', l.subjects, '', JSON.stringify(l.blocks), now(), now());
}

// Один раз добавляет фирменный шаблон в уже работающую базу
export function seedBrand() {
  if (getSetting('seed_brand_v1') || !db.prepare('SELECT 1 FROM users LIMIT 1').get()) return;
  if (!db.prepare(`SELECT 1 FROM templates WHERE name='Письмо 7level с Севеном'`).get())
    db.prepare('INSERT INTO templates(name,format,subjects,body_text,blocks,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run('Письмо 7level с Севеном', 'html', 'Компьютеры и сеть в вашем офисе', '', JSON.stringify(HTML_BLOCKS), now(), now());
  setSetting('seed_brand_v1', true);
}

// Один раз добавляет новые письма (v2, без спам-слов) в работающую базу
export function seedLetters() {
  if (getSetting('seed_letters_v2')) return;
  const ins = db.prepare('INSERT INTO templates(name,format,subjects,body_text,blocks,created_at,updated_at) VALUES(?,?,?,?,?,?,?)');
  const has = db.prepare('SELECT 1 FROM templates WHERE name=?');
  for (const l of PLAIN_LETTERS) if (!has.get(l.name)) ins.run(l.name, 'plain', l.subjects, l.body, '[]', now(), now());
  setSetting('seed_letters_v2', true);
}

// Один раз добавляет письма с дизайном по новому гайдбуку (v3)
export function seedDesign() {
  if (getSetting('seed_letters_v3')) return;
  const ins = db.prepare('INSERT INTO templates(name,format,subjects,body_text,blocks,created_at,updated_at) VALUES(?,?,?,?,?,?,?)');
  const has = db.prepare('SELECT 1 FROM templates WHERE name=?');
  for (const l of HTML_LETTERS) if (!has.get(l.name)) ins.run(l.name, 'html', l.subjects, '', JSON.stringify(l.blocks), now(), now());
  setSetting('seed_letters_v3', true);
}

// v4: письма переписаны как личные. Обновляем их на месте по названию, старые шаблоны помечаем
export function seedPersonal() {
  if (getSetting('seed_letters_v4')) return;
  const upd = db.prepare('UPDATE templates SET subjects=?, body_text=?, blocks=?, updated_at=? WHERE name=?');
  const ins = db.prepare('INSERT INTO templates(name,format,subjects,body_text,blocks,created_at,updated_at) VALUES(?,?,?,?,?,?,?)');
  for (const l of PLAIN_LETTERS) if (!upd.run(l.subjects, l.body, '[]', now(), l.name).changes) ins.run(l.name, 'plain', l.subjects, l.body, '[]', now(), now());
  for (const l of HTML_LETTERS) if (!upd.run(l.subjects, '', JSON.stringify(l.blocks), now(), l.name).changes) ins.run(l.name, 'html', l.subjects, '', JSON.stringify(l.blocks), now(), now());
  const ren = db.prepare(`UPDATE templates SET name='Старое: ' || name WHERE name=?`);
  for (const n of ['Холодное письмо: бесплатный аудит', 'Напоминание через 5 дней', 'Красивое письмо 7level (пример)', 'Письмо 7level с Севеном']) ren.run(n);
  setSetting('seed_letters_v4', true);
}
