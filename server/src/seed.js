import { db, now, getSetting, setSetting } from './db.js';

const COLD = `{Здравствуйте!|Добрый день!}

Меня зовут Руслан, я руковожу IT-компанией 7level. {Предлагаем вашему офису бесплатный аудит компьютеров, сети и видеонаблюдения, который ни к чему не обязывает.|Хочу предложить вашему офису бесплатный аудит компьютеров, сети и видеонаблюдения. Он ни к чему не обязывает.} Специалист приедет примерно на час, а после вы получите письменный список рисков и рекомендаций. Что с ним делать, решаете вы.

Обычно к нам обращаются, когда:
[[shuffle]]
• компьютер тормозит или не включается;
• принтер или МФУ перестал печатать;
• Wi-Fi пропадает или не добивает до дальних кабинетов;
• не заходит ЭЦП, банк-клиент или портал налоговой;
• зависла касса или принтер чеков;
• нужно подключить новый компьютер, камеру или ip-телефон к сети.
[[/shuffle]]

Также занимаемся:
• видеонаблюдением Hikvision, Dahua и других: ремонт, дополнительные камеры, монтаж с нуля;
• внедрением AI-агентов, которые берут на себя рутинные задачи сотрудников.

Чтобы договориться об аудите, позвоните или просто ответьте на это письмо.

{{signature}}`;

const FOLLOW = `{Здравствуйте ещё раз!|Добрый день ещё раз!}

Напомню о предложении: бесплатный аудит компьютеров, сети и видеонаблюдения в вашем офисе, около часа, с письменным списком рисков и рекомендаций.

Если интересно, ответьте на это письмо или позвоните. Если неактуально, напишите «не надо», и я больше не буду беспокоить.

{{signature}}`;

const HTML_BLOCKS = [
  { id: 'b1', type: 'header', align: 'center', logo: 'wordmark' },
  { id: 'b0', type: 'seven', state: 'hello', align: 'center', width: 120 },
  { id: 'b2', type: 'heading', align: 'center', text: 'Бесплатный аудит IT для {{company|вашего офиса}}' },
  { id: 'b3', type: 'text', text: 'Здравствуйте!\n\nПроверим компьютеры, сеть, принтеры и видеонаблюдение за час. После визита вы получите письменный список рисков и рекомендаций.\n\n• компьютеры и ноутбуки\n• сеть и Wi-Fi\n• принтеры, МФУ и кассы\n• видеонаблюдение' },
  { id: 'b4', type: 'button', align: 'center', label: 'Записаться на аудит', url: 'https://t.me/rusminsk031' },
  { id: 'b5', type: 'signature' },
  { id: 'b6', type: 'footer' },
];

export function seedDefaults() {
  const ins = db.prepare('INSERT INTO templates(name,format,subjects,body_text,blocks,created_at,updated_at) VALUES(?,?,?,?,?,?,?)');
  const subj = 'Аудит компьютеров и сети для вашего офиса\nПроверка IT в вашем офисе\nКомпьютеры, сеть и видеонаблюдение в офисе';
  if (!db.prepare(`SELECT COUNT(*) n FROM templates WHERE format='plain'`).get().n) {
    ins.run('Холодное письмо: бесплатный аудит', 'plain', subj, COLD, '[]', now(), now());
    ins.run('Напоминание через 5 дней', 'plain', subj, FOLLOW, '[]', now(), now());
  }
  if (db.prepare(`SELECT COUNT(*) n FROM templates WHERE format='html'`).get().n) return;
  ins.run('Письмо 7level с Севеном', 'html', 'Бесплатный аудит IT для вашего офиса', '', JSON.stringify(HTML_BLOCKS), now(), now());
}

// Один раз добавляет фирменный шаблон в уже работающую базу
export function seedBrand() {
  if (getSetting('seed_brand_v1') || !db.prepare('SELECT 1 FROM users LIMIT 1').get()) return;
  if (!db.prepare(`SELECT 1 FROM templates WHERE name='Письмо 7level с Севеном'`).get())
    db.prepare('INSERT INTO templates(name,format,subjects,body_text,blocks,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run('Письмо 7level с Севеном', 'html', 'Бесплатный аудит IT для вашего офиса', '', JSON.stringify(HTML_BLOCKS), now(), now());
  setSetting('seed_brand_v1', true);
}
