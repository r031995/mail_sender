// Простая проверка письма перед отправкой. Возвращает оценку 0–100 и список подсказок.
const SPAM_WORDS = [
  'скидка', 'акция', 'выгодно', 'выгодное предложение', 'только сегодня', 'срочно', 'гарантия', 'гарантируем',
  'заработок', 'деньги', 'кредит', 'выигрыш', 'приз', 'подарок', 'жми', 'кликни', 'перейди по ссылке', '100%', 'без вложений', 'уникальное предложение',
  'лучшая цена', 'низкая цена', 'спешите', 'ограниченное предложение', 'free', 'click here', 'act now', 'winner',
];

export function spamCheck({ subject, text, html, format = 'plain' }) {
  subject = subject || ''; text = text || ''; html = html || '';
  const tips = []; let score = 100;
  const pen = (n, level, msg) => { score -= n; tips.push({ level, msg }); };
  const all = `${subject}\n${text}`.toLowerCase();

  const inSubject = SPAM_WORDS.filter(w => subject.toLowerCase().includes(w));
  if (inSubject.length) pen(12, 'bad', `В теме есть слова, которые любят спам-фильтры: ${inSubject.join(', ')}`);
  const inBody = SPAM_WORDS.filter(w => text.toLowerCase().includes(w) && !inSubject.includes(w));
  if (inBody.length > 2) pen(8, 'warn', `Много «рекламных» слов в тексте: ${inBody.join(', ')}`);
  else if (inBody.length) tips.push({ level: 'info', msg: `Рекламные слова в тексте: ${inBody.join(', ')}. В небольшом количестве это нормально.` });

  if (/бесплатн/i.test(all)) pen(15, 'bad', 'Слово «бесплатно» (и «бесплатный», «бесплатная») Gmail особенно не любит. Скажите иначе: «вы ничего не платите», «за наш счёт», «без оплаты».');
  const bullets = (text.match(/^\s*(•|-|–|\*|\d+[.)])\s/gm) || []).length;
  if (format === 'plain' && bullets >= 4) pen(10, 'warn', `Списков в письме: ${bullets} пунктов. Маркированные списки делают письмо похожим на рекламную рассылку: лучше 1–2 предложения обычным текстом.`);
  if (text.replace(/\s/g, '').length > 900 && format === 'plain') pen(5, 'warn', 'Для первого письма лучше 3–5 коротких предложений: длинные тексты чаще уходят в спам и реже дочитываются.');
  if (/(обычно к нам обращаются|также занимаемся|предлагаем вашему)/i.test(text)) pen(5, 'warn', 'Фразы вроде «Обычно к нам обращаются», «Также занимаемся» звучат как реклама. Пишите от первого лица, как человек человеку.');
  if (/[!?]{2,}/.test(subject) || /!/.test(subject)) pen(8, 'warn', 'Восклицательные знаки в теме снижают доверие');
  if (subject.length > 70) pen(5, 'warn', 'Тема длиннее 70 символов обрежется в почтовом клиенте');
  if (subject && subject === subject.toUpperCase() && /[A-ZА-Я]/.test(subject)) pen(15, 'bad', 'Тема написана капсом');
  if (/[A-ZА-ЯЁ]{6,}/.test(text)) pen(5, 'warn', 'В тексте есть слова капсом');

  const links = (html.match(/<a\s/gi) || []).length + (text.match(/https?:\/\//g) || []).length;
  if (links > 3) pen(10, 'warn', `Ссылок: ${links}. Для холодного письма лучше 0–2.`);
  const shorteners = /(bit\.ly|clck\.ru|tinyurl|goo\.gl|cutt\.ly)/i.test(all + html);
  if (shorteners) pen(15, 'bad', 'Сокращённые ссылки (bit.ly и т.п.) почти гарантированно ведут в спам');

  if (format === 'html') {
    const imgs = (html.match(/<img\s/gi) || []).length;
    const textLen = text.replace(/\s+/g, ' ').length;
    if (imgs > 0 && textLen < 300) pen(15, 'bad', 'Мало текста при наличии картинок: фильтры считают такие письма рекламой');
    if (imgs > 3) pen(8, 'warn', `Картинок: ${imgs}. Чем меньше, тем лучше доставляемость.`);
    tips.push({ level: 'info', msg: 'HTML-письма чаще попадают во вкладку «Промоакции». Для первого холодного письма надёжнее формат «Простой текст».' });
  }
  if (text.replace(/\s/g, '').length < 150) pen(8, 'warn', 'Письмо очень короткое: добавьте пару предложений по делу');
  if (text.length > 3000) pen(5, 'warn', 'Письмо длинное: холодные письма лучше держать до 1500 символов');
  if (!/[a-zа-я]/i.test(subject)) pen(10, 'bad', 'Пустая тема');

  score = Math.max(0, Math.min(100, score));
  if (!tips.length) tips.push({ level: 'ok', msg: 'Явных проблем не найдено' });
  return { score, grade: score >= 85 ? 'good' : score >= 65 ? 'ok' : 'bad', tips };
}
