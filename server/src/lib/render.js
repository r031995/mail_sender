// Рендер писем: переменные {{company}}, варианты {а|б}, перемешивание [[shuffle]]…[[/shuffle]],
// а для HTML-писем — сборка из блоков в табличную вёрстку, которую понимают все почтовые клиенты.
import { getSetting } from '../db.js';

const rnd = a => a[Math.floor(Math.random() * a.length)];
const escHtml = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function vars(contact = {}) {
  const brand = getSetting('brand');
  return {
    company: contact.company || '', type: contact.type || '', district: contact.district || '', address: contact.address || '',
    name: contact.contact_name || '', email: contact.email || '', signature: brand.signature || '', brand: brand.companyName || '',
  };
}

export function spin(text, v = {}) {
  let t = String(text ?? '');
  t = t.replace(/\[\[shuffle\]\]\r?\n?([\s\S]*?)\r?\n?\[\[\/shuffle\]\]/g, (_, block) => {
    const lines = block.split(/\r?\n/).filter(l => l.trim());
    for (let i = lines.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [lines[i], lines[j]] = [lines[j], lines[i]]; }
    const bullet = lines.every(l => /^\s*[•\-–]/.test(l));
    return lines.map((l, i) => bullet ? l.replace(/[;.]\s*$/, '') + (i === lines.length - 1 ? '.' : ';') : l).join('\n');
  });
  // переменные: {{company}} и {{company|запасной текст}}
  t = t.replace(/\{\{\s*(\w+)\s*(?:\|([^}]*))?\}\}/g, (_, k, fb) => v[k] || fb || '');
  // варианты {а|б|в}, допускается вложенность
  for (let i = 0; i < 5 && /\{[^{}]*\|[^{}]*\}/.test(t); i++) t = t.replace(/\{([^{}]*\|[^{}]*)\}/g, (_, o) => rnd(o.split('|')));
  return t;
}

export function pickSubject(subjects, v) {
  const list = String(subjects || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  return spin(list.length ? rnd(list) : 'Без темы', v);
}

// Мини-разметка в текстовых блоках: **жирный**, [текст](ссылка), строки с • или - становятся списком
function inline(s, brand) {
  return escHtml(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, `<a href="$2" style="color:${brand.primary};text-decoration:underline">$1</a>`);
}
function richText(text, brand, style) {
  const out = []; let list = [];
  const flush = () => { if (list.length) { out.push(`<ul style="margin:0 0 16px;padding-left:20px">${list.map(li => `<li style="margin:0 0 6px">${inline(li, brand)}</li>`).join('')}</ul>`); list = []; } };
  for (const para of String(text).split(/\n{2,}/)) {
    const lines = para.split('\n');
    for (const l of lines) {
      if (/^\s*[•\-–]\s+/.test(l)) list.push(l.replace(/^\s*[•\-–]\s+/, ''));
      else { flush(); if (l.trim()) out.push(`__P__${l}`); }
    }
    flush();
    out.push('__BR__');
  }
  // склеиваем подряд идущие строки в абзацы
  const html = []; let buf = [];
  for (const x of out) {
    if (x.startsWith('__P__')) buf.push(inline(x.slice(5), brand));
    else { if (buf.length) { html.push(`<p style="${style}">${buf.join('<br>')}</p>`); buf = []; } if (x !== '__BR__') html.push(x); }
  }
  if (buf.length) html.push(`<p style="${style}">${buf.join('<br>')}</p>`);
  return html.join('');
}

export function blocksToHtml(blocks, v, opts = {}) {
  const brand = { ...getSetting('brand'), ...(opts.brand || {}) };
  const font = brand.font || 'Arial, Helvetica, sans-serif';
  const p = `margin:0 0 16px;font-family:${font};font-size:15px;line-height:1.6;color:${brand.text}`;
  const rows = [];
  for (const b of blocks || []) {
    const t = k => spin(b[k] ?? '', v);
    const align = b.align || 'left';
    switch (b.type) {
      case 'header':
        rows.push(`<tr><td style="padding:24px 32px;border-bottom:1px solid #eceef2;text-align:${align}">${b.logoUrl || brand.logoUrl
          ? `<img src="${escHtml(b.logoUrl || brand.logoUrl)}" alt="${escHtml(brand.companyName)}" height="${b.logoHeight || 36}" style="display:inline-block;border:0;height:${b.logoHeight || 36}px">`
          : `<span style="font-family:${font};font-size:20px;font-weight:700;color:${brand.primary}">${escHtml(brand.companyName)}</span>`}</td></tr>`);
        break;
      case 'heading':
        rows.push(`<tr><td style="padding:24px 32px 0;text-align:${align}"><h1 style="margin:0;font-family:${font};font-size:${b.size || 24}px;line-height:1.3;color:${brand.text}">${inline(t('text'), brand)}</h1></td></tr>`);
        break;
      case 'text':
        rows.push(`<tr><td style="padding:16px 32px 0;text-align:${align}">${richText(t('text'), brand, p)}</td></tr>`);
        break;
      case 'button':
        rows.push(`<tr><td style="padding:8px 32px 16px;text-align:${align}"><a href="${escHtml(t('url'))}" style="display:inline-block;background:${b.color || brand.primary};color:#ffffff;font-family:${font};font-size:15px;font-weight:600;text-decoration:none;padding:12px 24px;border-radius:8px">${escHtml(t('label'))}</a></td></tr>`);
        break;
      case 'image':
        if (b.url) rows.push(`<tr><td style="padding:16px 32px 0;text-align:${align}">${b.link ? `<a href="${escHtml(b.link)}">` : ''}<img src="${escHtml(b.url)}" alt="${escHtml(b.alt || '')}" width="${b.width || 536}" style="display:inline-block;max-width:100%;height:auto;border:0;border-radius:${b.radius ?? 8}px">${b.link ? '</a>' : ''}</td></tr>`);
        break;
      case 'divider':
        rows.push(`<tr><td style="padding:16px 32px"><div style="border-top:1px solid #e5e7eb;height:1px;line-height:1px">&nbsp;</div></td></tr>`);
        break;
      case 'spacer':
        rows.push(`<tr><td style="height:${b.height || 24}px;line-height:${b.height || 24}px">&nbsp;</td></tr>`);
        break;
      case 'signature':
        rows.push(`<tr><td style="padding:8px 32px 24px">${richText(spin(b.text || brand.signature, v), brand, p.replace('15px', '14px'))}</td></tr>`);
        break;
      case 'footer':
        rows.push(`<tr><td style="padding:20px 32px;background:#fafafa;border-top:1px solid #eceef2;text-align:center;font-family:${font};font-size:12px;line-height:1.5;color:#6b7280">${inline(spin(b.text || brand.footer, v), brand)}${opts.unsubscribeUrl ? `<br><a href="${escHtml(opts.unsubscribeUrl)}" style="color:#6b7280">Отписаться от писем</a>` : ''}</td></tr>`);
        break;
    }
  }
  const pre = opts.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escHtml(spin(opts.preheader, v))}</div>` : '';
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title></title></head>
<body style="margin:0;padding:0;background:${brand.background}">${pre}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${brand.background}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
${rows.join('\n')}
</table></td></tr></table></body></html>`;
}

export function blocksToText(blocks, v) {
  const brand = getSetting('brand'); const out = [];
  for (const b of blocks || []) {
    if (b.type === 'header') continue;
    if (['heading', 'text'].includes(b.type)) out.push(spin(b.text, v).replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[([^\]]+)\]\((\S+?)\)/g, '$1 ($2)'));
    if (b.type === 'button') out.push(`${spin(b.label, v)}: ${spin(b.url, v)}`);
    if (b.type === 'signature') out.push(spin(b.text || brand.signature, v));
    if (b.type === 'footer') out.push(spin(b.text || brand.footer, v));
  }
  return out.filter(Boolean).join('\n\n');
}

// Полный рендер письма по шаблону для одного контакта
export function renderTemplate(tpl, contact, opts = {}) {
  const v = vars(contact);
  const subject = pickSubject(tpl.subjects, v);
  if (tpl.format === 'html') {
    const blocks = typeof tpl.blocks === 'string' ? JSON.parse(tpl.blocks || '[]') : tpl.blocks || [];
    return { subject, html: blocksToHtml(blocks, v, { preheader: tpl.preheader, unsubscribeUrl: opts.unsubscribeUrl }), text: blocksToText(blocks, v) };
  }
  return { subject, text: spin(tpl.body_text, v), html: null };
}
