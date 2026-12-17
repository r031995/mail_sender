/* Kufar-радар UI — vanilla JS, hash routing, Chart.js */
const $ = (s, el = document) => el.querySelector(s);
const view = $('#view');
const api = async (path, opts = {}) => {
  const r = await fetch('/api' + path, { headers: { 'Content-Type': 'application/json' }, ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined });
  if (!r.ok) throw new Error((await r.text()) || r.status);
  const ct = r.headers.get('content-type') || '';
  return ct.includes('json') ? r.json() : r.text();
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => n == null || n === '' ? '—' : Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 1 });
const price = p => p == null ? 'дог.' : fmt(p) + ' р.';
const dt = s => { if (!s) return '—'; const d = new Date(s.replace(' ', 'T')); return d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
const ago = s => { if (!s) return '—'; const m = (Date.now() - new Date(s.replace(' ', 'T'))) / 60000;
  if (m < 60) return Math.max(1, Math.round(m)) + ' мин назад'; if (m < 1440) return Math.round(m / 60) + ' ч назад'; return Math.round(m / 1440) + ' дн назад'; };
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const toast = t => { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.append(d); setTimeout(() => d.remove(), 3000); };
const state = { days: +(localStorage.getItem('days') || 7) };
const charts = [];
const killCharts = () => { while (charts.length) charts.pop().destroy(); };

const EV = { new: ['Новое', 'new'], bump: ['Поднято', ''], price: ['Цена', ''], promo: ['Платное', 'paid'], gone: ['Ушло', 'gone'],
  reopened: ['Вернулось', 'new'], views: ['Просмотры', ''], calls: ['Телефон', 'mine'], fav: ['Избранное', ''], review: ['Отзыв', 'new'], msg: ['Сообщение', 'mine'] };
const PAID = { highlight: 'выделение', polepos: 'VIP/вверху', ribbons: 'лента', halva: 'халва' };
const paidLabel = p => (p || '').split(',').filter(Boolean).map(x => PAID[x] || x).join(', ');

function periodSeg(onChange) {
  const opts = [[1, '24 ч'], [7, '7 дн'], [30, '30 дн'], [90, '90 дн'], [180, '180 дн']];
  const el = document.createElement('div'); el.className = 'seg';
  el.innerHTML = opts.map(([d, l]) => `<button data-d="${d}" class="${d === state.days ? 'on' : ''}">${l}</button>`).join('');
  el.onclick = e => { const b = e.target.closest('button'); if (!b) return; state.days = +b.dataset.d; localStorage.setItem('days', state.days); onChange(); };
  return el;
}

function delta(cur, prev, inverse = false) {
  if (prev == null || cur == null) return '';
  const d = cur - prev; if (!d) return `<span class="dim">как в прошлом периоде</span>`;
  const good = inverse ? d < 0 : d > 0;
  return `<span class="${good ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${fmt(Math.abs(d))}</span> <span class="dim">к прошлому периоду</span>`;
}
// the group heading names whose figures these are; the colour argument is kept for callers but no longer drawn
const kpi = (label, val, sub, color) => `<div class="kpi"><div class="label">${label}</div><div class="val">${val}</div><div class="sub">${sub || '&nbsp;'}</div></div>`;

// Cobalt charts: hairline grid, axis figures in JetBrains Mono, tooltips on graphite; every colour from the tokens
function baseChartOpts(extra = {}) {
  const grid = css('--line'), tick = css('--text-3'), mono = css('--font-outlier');
  if (window.Chart) { Chart.defaults.font.family = css('--font-body'); Chart.defaults.font.size = 12; Chart.defaults.color = tick; }
  return { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
    plugins: { legend: { display: false }, tooltip: { backgroundColor: css('--color-graphite'), titleColor: css('--color-graphite-ink'), bodyColor: css('--color-graphite-ink'), borderColor: css('--color-graphite-rule'), borderWidth: 1,
      padding: 10, cornerRadius: 4, boxPadding: 4, boxWidth: 8, boxHeight: 8, usePointStyle: false, titleFont: { family: css('--font-body'), weight: '500' }, bodyFont: { family: mono, size: 12, weight: '400' } } },
    elements: { point: { pointStyle: 'rect' } },
    scales: { x: { grid: { display: false }, ticks: { color: tick, font: { family: mono, size: 11 }, maxRotation: 0, autoSkipPadding: 16, padding: 6 }, border: { color: css('--color-rule-2') } },
      y: { beginAtZero: true, grid: { color: grid, drawTicks: false }, ticks: { color: tick, font: { family: mono, size: 11 }, precision: 0, padding: 8, maxTicksLimit: 5 }, border: { display: false } } }, ...extra };
}
const barDs = (label, data, color) => ({ label, data, backgroundColor: css(color), borderRadius: 1, borderSkipped: 'start', maxBarThickness: 16, categoryPercentage: .7, barPercentage: .88 });

const shortTitle = s => { s = String(s ?? ''); return s.length > 44 ? s.slice(0, 42).trimEnd() + '…' : s; };
// any CSS colour (oklch included) → rgba() with the given alpha, read back through a 1px canvas
const alpha = (color, a) => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = color; c.fillRect(0, 0, 1, 1);
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data; return `rgba(${r},${g},${b},${a})`; };
const bucketLabel = (b, bucket) => bucket === 'hour' ? b.slice(11, 16) : b.slice(8, 10) + '.' + b.slice(5, 7);
const PERIOD_NAME = { 1: 'предыдущие 24 ч', 7: 'предыдущие 7 дней', 30: 'предыдущие 30 дней', 90: 'предыдущие 90 дней', 180: 'предыдущие 180 дней' };

/* A stat tile that says plainly what changed: the number for this period, then "+68 к 316 за предыдущие 7 дней".
   lowerIsBetter flips the colour for places in search. */
function stat(label, cur, prev, opt = {}) {
  let sub = opt.hint ? `<span class="dim">${opt.hint}</span>` : '&nbsp;';
  if (prev != null && cur != null && !opt.noCompare) {
    const d = Math.round((cur - prev) * 10) / 10;
    const good = opt.lowerIsBetter ? d < 0 : d > 0;
    const sign = d > 0 ? '+' : d < 0 ? '−' : '±';
    const pct = prev >= 5 && !opt.lowerIsBetter ? ` (${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.round(Math.abs(d) / prev * 100)}%)` : '';
    const word = opt.lowerIsBetter ? (d < 0 ? `лучше на ${fmt(-d)}` : d > 0 ? `хуже на ${fmt(d)}` : 'без изменений') : `${sign}${fmt(Math.abs(d))}${pct}`;
    sub = `<span class="chg ${d === 0 || opt.neutral ? 'flat' : good ? 'good' : 'bad'}">${word}</span> <span class="dim">было ${fmt(prev)}</span>`;
  }
  return `<div class="stat"><div class="stat-l">${label}</div><div class="stat-v">${cur == null ? '—' : opt.raw ?? fmt(cur)}</div><div class="stat-s">${sub}</div></div>`;
}

/* inline sparkline of my place in search: up on the chart = higher in search */
function spark(points) {
  if (!points || points.length < 2) return '<span class="spark none"></span>';
  const ys = points.map(p => p[1]), lo = Math.min(...ys), hi = Math.max(...ys), W = 88, H = 22;
  const xy = ys.map((y, i) => [i / (ys.length - 1) * (W - 4) + 2, hi === lo ? H / 2 : 2 + (y - lo) / (hi - lo) * (H - 4)]);
  const d = xy.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ');
  const [lx, ly] = xy[xy.length - 1];
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path d="${d}"/><circle cx="${lx}" cy="${ly}" r="2.5"/></svg>`;
}

/* ---------------- Обзор: blocks the owner can reorder, resize and hide ---------------- */
const WIDGETS = {
  'kpi-mine':   { title: 'Мои объявления', size: 'L' },
  'positions':  { title: 'Позиции в поиске', size: 'L' },
  'chart-mine': { title: 'Мои просмотры и обращения', size: 'M' },
  'my-ads':     { title: 'Динамика моих объявлений', size: 'M' },
  'chart-comp': { title: 'Активность конкурентов', size: 'M' },
  'kpi-comp':   { title: 'Конкуренты', size: 'L' },
  'bump-hours': { title: 'Когда конкуренты поднимают объявления', size: 'M' },
  'events':     { title: 'Последние события', size: 'M' },
};
const SIZE_LABEL = { S: '⅓', M: '½', L: 'Вся ширина' };
let layout = null, editMode = false, ovData = null;

const defaultLayout = () => Object.entries(WIDGETS).map(([id, w]) => ({ id, size: w.size, hidden: false }));
function mergeLayout(saved) {
  const out = (saved || []).filter(x => WIDGETS[x.id]);
  for (const d of defaultLayout()) if (!out.find(x => x.id === d.id)) out.push(d);
  return out;
}
const saveLayout = () => api('/layout', { method: 'PUT', body: layout }).catch(e => toast('Не сохранилось: ' + e.message));

async function pageOverview() {
  view.innerHTML = `<div class="head"><div><h1>Обзор</h1><div class="muted small meta" id="ov-sub"></div></div>
    <div class="row head-tools" id="ov-tools"><button type="button" class="btn sm" id="ov-edit">${editMode ? 'Готово' : 'Настроить вид'}</button></div></div>
    <div id="ov-banners"></div><div id="ov-tray"></div><div class="board${editMode ? ' editing' : ''}" id="board"></div>`;
  $('#ov-tools').prepend(periodSeg(pageOverview));
  $('#ov-edit').onclick = () => { editMode = !editMode; pageOverview(); };
  const [s, qs, sp, mine, ev, saved] = await Promise.all([api('/summary?days=' + state.days), api('/queries/overview'),
    api('/sparks?days=' + state.days), api('/my-ads?days=' + state.days), api('/events?important=1&days=' + state.days), layout ? null : api('/layout')]);
  if (!layout) layout = mergeLayout(saved);
  ovData = { s, qs, sp, mine, ev };
  const lr = s.last_run;
  $('#ov-sub').innerHTML = lr ? `<span>Последний сбор ${esc(ago(lr.finished_at || lr.started_at))}</span><span>${esc(s.queries)} поисковых запросов</span>` : 'Сбора ещё не было';
  let b = '';
  if (lr && lr.status === 'error') b += `<div class="banner err"><b>Последний сбор не удался.</b> ${esc(lr.message)}</div>`;
  else if (lr && lr.status === 'partial') b += `<div class="banner">Сбор прошёл частично: ${esc(lr.message)}</div>`;
  if (!lr) b += `<div class="banner">Первый сбор идёт или ещё не начинался. Он займёт несколько минут; события появятся со второго сбора.</div>`;
  if (lr && !s.has_counters) b += `<div class="banner">Просмотры и показы телефона твоих объявлений берутся из кабинета Kufar. Вставь токен входа (k_jwt) в <a href="#/settings">настройках</a>.</div>`;
  else if ((s.cabinet_status || '').startsWith('ошибка')) b += `<div class="banner err">${esc(s.cabinet_status)}. <a href="#/settings">Обновить токен</a></div>`;
  $('#ov-banners').innerHTML = b;
  renderBoard();
}

function renderBoard() {
  killCharts();
  const board = $('#board'); if (!board) return;
  const hidden = layout.filter(x => x.hidden);
  $('#ov-tray').innerHTML = editMode ? `<div class="tray"><div><b>Настройка обзора.</b> Перетаскивай блоки за ⠿ или двигай стрелками, меняй ширину, скрывай лишнее. Сохраняется сразу, для всех устройств.</div>
    <div class="row">${hidden.length ? '<span class="dim small">Скрытые:</span>' + hidden.map(x => `<button type="button" class="btn sm" data-show="${x.id}">+ ${esc(WIDGETS[x.id].title)}</button>`).join('') : '<span class="dim small">Скрытых блоков нет.</span>'}
    <button type="button" class="btn sm ghost" id="ov-reset">Вернуть как было</button></div></div>` : '';
  board.innerHTML = layout.filter(x => !x.hidden).map(x => `<section class="w w-${x.size}" data-w="${x.id}" ${editMode ? 'draggable="true"' : ''}>
      ${editMode ? `<div class="w-bar"><span class="w-grip" title="Перетащить">⠿</span><span class="w-name">${esc(WIDGETS[x.id].title)}</span>
        <span class="w-ctl"><button type="button" data-mv="-1" title="Выше">↑</button><button type="button" data-mv="1" title="Ниже">↓</button>
        ${['S', 'M', 'L'].map(z => `<button type="button" data-sz="${z}" class="${x.size === z ? 'on' : ''}" title="Ширина">${SIZE_LABEL[z]}</button>`).join('')}
        <button type="button" data-hide title="Скрыть">Скрыть</button></span></div>` : ''}
      <div class="w-body" id="w-${x.id}"></div></section>`).join('') || '<div class="empty">Все блоки скрыты. Нажми «Настроить вид», чтобы вернуть.</div>';
  for (const x of layout) if (!x.hidden) { try { RENDER[x.id]($('#w-' + x.id)); } catch (e) { $('#w-' + x.id).innerHTML = `<div class="banner err">${esc(e.message)}</div>`; } }
  if (editMode) wireEdit(board);
}

function wireEdit(board) {
  const idx = id => layout.findIndex(x => x.id === id);
  const commit = () => { saveLayout(); renderBoard(); };
  board.querySelectorAll('.w').forEach(el => {
    const id = el.dataset.w;
    el.querySelectorAll('[data-mv]').forEach(btn => btn.onclick = () => {
      const vis = layout.filter(x => !x.hidden), i = vis.findIndex(x => x.id === id), j = i + +btn.dataset.mv;
      if (j < 0 || j >= vis.length) return;
      const a = idx(id), bI = idx(vis[j].id); [layout[a], layout[bI]] = [layout[bI], layout[a]]; commit();
    });
    el.querySelectorAll('[data-sz]').forEach(btn => btn.onclick = () => { layout[idx(id)].size = btn.dataset.sz; commit(); });
    el.querySelector('[data-hide]').onclick = () => { layout[idx(id)].hidden = true; commit(); };
    el.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', id); el.classList.add('dragging'); });
    el.addEventListener('dragend', () => el.classList.remove('dragging'));
    el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('drop'); });
    el.addEventListener('dragleave', () => el.classList.remove('drop'));
    el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('drop');
      const from = e.dataTransfer.getData('text/plain'); if (!from || from === id) return;
      const [item] = layout.splice(idx(from), 1); layout.splice(idx(id), 0, item); commit(); });
  });
  document.querySelectorAll('[data-show]').forEach(btn => btn.onclick = () => { layout[idx(btn.dataset.show)].hidden = false; commit(); });
  const r = $('#ov-reset'); if (r) r.onclick = () => { layout = defaultLayout(); commit(); };
}

const cmpNote = () => `за ${state.days === 1 ? '24 ч' : state.days + ' дн'}, «было» = ${PERIOD_NAME[state.days] || 'прошлый период'}`;
const wHead = (title, extra = '') => `<div class="w-head"><h2>${title}</h2>${extra}</div>`;
const RENDER = {
  'kpi-mine'(el) {
    const { s } = ovData, c = s.cur, p = s.prev, t = s.my_totals || {};
    el.innerHTML = wHead('Мои объявления', `<span class="dim small">${cmpNote()} · всего сейчас ${fmt(t.views)} просмотров, ${fmt(t.calls)} показов телефона</span>`) + `<div class="stats">
      ${stat('Просмотры', c.views_mine, p.views_mine)}
      ${stat('Показы телефона', c.calls_mine, p.calls_mine)}
      ${stat('Сообщения в чат', c.msg_mine, p.msg_mine)}
      ${stat('В избранное', c.fav_mine, p.fav_mine)}
      ${stat('Новые отзывы', c.review_mine, p.review_mine, { hint: s.my_reviews && s.my_reviews.r != null ? `всего ${fmt(s.my_reviews.r)}, оценка ${fmt(s.my_reviews.rt)}` : '' })}
      ${stat('Мои поднятия', c.bump_mine, p.bump_mine, { hint: `активных объявлений: ${fmt(s.active_my_ads)}` })}</div>`;
  },
  'kpi-comp'(el) {
    const { s } = ovData, c = s.cur, p = s.prev, N = { neutral: true };
    el.innerHTML = wHead('Конкуренты', `<span class="dim small">${cmpNote()} · сейчас ${fmt(s.active_comp_ads)} объявлений у ${fmt(s.comp_sellers)} продавцов</span>`) + `<div class="stats">
      ${stat('Новые объявления', c.new_comp, p.new_comp, N)}
      ${stat('Поднятия', c.bump_comp, p.bump_comp, N)}
      ${stat('Включили платное', c.promo_comp, p.promo_comp, N)}
      ${stat('Новые отзывы', c.review_comp, p.review_comp, { ...N, hint: 'примерно = выполненные заказы' })}
      ${stat('Сменили цену', c.price_comp, p.price_comp, N)}
      ${stat('Ушли из выдачи', c.gone_comp, p.gone_comp, N)}</div>`;
  },
  'positions'(el) {
    const { s, qs, sp } = ovData, pn = s.pos_now || {}, pt = s.pos_then || {};
    const rows = qs.filter(q => q.enabled).map(q => {
      const ch = q.my_best != null && q.my_best_prev != null ? q.my_best_prev - q.my_best : null;
      const chTxt = ch == null ? '<span class="dim">—</span>' : ch === 0 ? '<span class="chg flat">без изм.</span>' : `<span class="chg ${ch > 0 ? 'good' : 'bad'}">${ch > 0 ? 'выше' : 'ниже'} на ${Math.abs(ch)}</span>`;
      return `<details class="qr"><summary><span class="qr-name">${esc(q.name)}</span>${spark(sp[q.id])}
          <span class="qr-pos ${q.my_best == null ? 'none' : q.my_best <= 3 ? 'top3' : q.my_best <= 10 ? 'top' : ''}">${q.my_best ?? '—'}</span><span class="qr-ch">${chTxt}</span></summary>
        <div class="qr-more"><div class="dim small qr-meta">${q.total != null ? fmt(q.total) + ' объявлений' : ''}${q.median_price ? ' · медиана ' + price(q.median_price) : ''} · <a href="${esc(q.url)}" target="_blank" rel="noopener">открыть поиск на Kufar ↗</a></div>
        <ol class="qr-top">${q.top.map(t => `<li class="${t.is_mine ? 'me' : t.relevant ? '' : 'off'}"${!t.is_mine && !t.relevant ? ' title="Не по твоей теме, в конкурентах не учитывается"' : ''}><b>${t.position}</b><a href="${esc(t.link)}" target="_blank" rel="noopener" title="${esc(t.subject)}">${esc(t.subject)}</a><span>${price(t.price_byn)}</span></li>`).join('')}</ol></div></details>`;
    }).join('');
    el.innerHTML = wHead('Позиции в поиске', `<a class="small" href="#/positions">графики</a>`) +
      `<div class="pos-sum">${stat('Среднее лучшее место', pn.v != null ? Math.round(pn.v * 10) / 10 : null, pt.v != null ? Math.round(pt.v * 10) / 10 : null, { lowerIsBetter: true })}
        ${stat('В топ-3', pn.top3 ?? null, null, { raw: pn.n ? `${pn.top3 || 0}<small> из ${s.queries}</small>` : null })}
        ${stat('В топ-10', pn.top10 ?? null, null, { raw: pn.n ? `${pn.top10 || 0}<small> из ${s.queries}</small>` : null })}</div>
      <div class="qr-list">${[0, 1].map(() => '<div class="qr-head"><span>Запрос</span><span>Динамика</span><span>Место</span><span>За сутки</span></div>').join('')}${rows}</div>
      <div class="dim small qr-foot">Нажми на запрос, чтобы увидеть первую пятёрку. На графике вверх = выше в поиске.</div>`;
  },
  'chart-mine'(el) {
    const { s } = ovData, labels = s.series.map(r => bucketLabel(r.b, s.bucket));
    el.innerHTML = wHead('Мои просмотры и обращения', `<span class="dim small">по ${s.bucket === 'hour' ? 'часам' : 'дням'}</span>`) +
      `<div class="legend"><span><i class="sw-mine"></i>Просмотры</span></div><div class="chart-box short"><canvas></canvas></div>
       <div class="legend sp-top"><span><i class="sw-calls"></i>Показы телефона</span><span><i class="sw-msg"></i>Сообщения</span></div><div class="chart-box mini"><canvas></canvas></div>`;
    const [c1, c2] = el.querySelectorAll('canvas');
    const mine = css('--mine');
    charts.push(new Chart(c1, { type: 'line', data: { labels, datasets: [{ label: 'Просмотры', data: s.series.map(r => r.views_mine), borderColor: mine, backgroundColor: alpha(mine, .14), fill: true, tension: .3, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4 }] }, options: baseChartOpts() }));
    charts.push(new Chart(c2, { type: 'bar', data: { labels, datasets: [barDs('Показы телефона', s.series.map(r => r.calls_mine), '--color-s-calls'), barDs('Сообщения', s.series.map(r => r.msg_mine), '--color-s-msg')] }, options: baseChartOpts() }));
  },
  'chart-comp'(el) {
    const { s } = ovData, labels = s.series.map(r => bucketLabel(r.b, s.bucket));
    el.innerHTML = wHead('Активность конкурентов', `<span class="dim small">по ${s.bucket === 'hour' ? 'часам' : 'дням'}</span>`) +
      `<div class="legend"><span><i class="sw-comp-strong"></i>Поднятия</span><span><i class="sw-new"></i>Новые объявления</span></div><div class="chart-box"><canvas></canvas></div>`;
    const o = baseChartOpts(); o.scales.x.stacked = true; o.scales.y.stacked = true;
    charts.push(new Chart($('canvas', el), { type: 'bar', data: { labels, datasets: [barDs('Поднятия', s.series.map(r => r.bump_comp), '--color-comp-strong'), barDs('Новые объявления', s.series.map(r => r.new_comp), '--color-s4')] }, options: o }));
  },
  'my-ads'(el) {
    const { mine } = ovData;
    const g = (tot, d) => `${fmt(tot)}${d ? ` <span class="chg good">+${fmt(d)}</span>` : ''}`;
    el.innerHTML = wHead('Динамика моих объявлений', `<span class="dim small">всего и прирост за период</span>`) + (mine.length ? `<div class="tbl-wrap"><table class="tight"><thead><tr><th>Объявление</th><th class="num">Место</th><th class="num">Просм.</th><th class="num">Тел.</th><th class="num">Сообщ.</th></tr></thead><tbody>
      ${mine.map(a => `<tr class="click" data-ad="${a.ad_id}"><td><div class="trunc" title="${esc(a.subject)}">${esc(a.subject)}</div></td><td class="num">${a.best_pos ?? '—'}</td><td class="num">${g(a.views, a.d_views)}</td><td class="num">${g(a.phone_views, a.d_calls)}</td><td class="num">${g(a.messages, a.d_msg)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Нет данных</div>');
  },
  'bump-hours'(el) {
    const { s } = ovData, mx = Math.max(1, ...s.bump_hours);
    const top = s.bump_hours.map((n, h) => [n, h]).sort((a, b) => b[0] - a[0]).slice(0, 3).filter(x => x[0]);
    el.innerHTML = wHead('Когда конкуренты поднимают объявления') + `<div class="muted small hint-line">${top.length ? `Чаще всего в ${top.map(x => x[1] + ':00').join(', ')}. Поднимай своё чуть позже пика, чтобы дольше оставаться сверху.` : 'Данных пока нет.'}</div>
      <div class="hours">${s.bump_hours.map((n, h) => `<div style="height:${Math.max(2, n / mx * 100)}%" data-tip="${h}:00–${h}:59 — ${n} поднятий"></div>`).join('')}</div>
      <div class="hours-x">${Array.from({ length: 24 }, (_, i) => `<span>${i % 3 ? '' : i}</span>`).join('')}</div>`;
  },
  'events'(el) {
    el.innerHTML = wHead('Последние события', `<a class="small" href="#/events">вся лента</a>`) + (evList(ovData.ev.slice(0, 10)) || '<div class="empty">Событий пока нет</div>');
  },
};

function evList(ev) {
  return ev.map(e => { const [l, cls] = EV[e.type] || [e.type, ''];
    return `<div class="ev">
      <span class="ev-time">${dt(e.ts)}</span>
      <span class="ev-tags"><span class="pill ${cls}">${l}${e.type === 'views' || e.type === 'calls' || e.type === 'fav' ? ' +' + fmt(e.value) : ''}</span>${e.is_mine ? '<span class="pill mine">моё</span>' : ''}</span>
      <a class="ev-subj" href="${esc(e.link || 'https://www.kufar.by/item/' + e.ad_id)}" target="_blank" rel="noopener" title="Открыть на Kufar: ${esc(e.subject)}">${esc(shortTitle(e.subject || e.ad_id))}</a>
      <span class="ev-meta">${e.type === 'promo' ? esc(paidLabel(e.details)) : e.type === 'price' ? esc(e.details) : e.seller && !e.is_mine ? `<a href="#" data-seller="${esc(e.account_id)}" title="Все объявления этого продавца">${esc(e.seller)}</a>` : esc(e.seller || '')}</span></div>`; }).join('');
}

/* ---------------- Позиции ---------------- */
async function pagePositions() {
  const qs = await api('/queries/overview');
  const sel = +(localStorage.getItem('pos-q') || (qs[0] && qs[0].id));
  view.innerHTML = `<div class="head"><div><h1>Позиции в поиске</h1><div class="muted small">Место в основной выдаче Kufar по каждому запросу. Меньше — лучше.</div></div></div>
    <div class="card space-b"><div class="row pos-tools"><select id="pq" aria-label="Запрос">${qs.map(q => `<option value="${q.id}" ${q.id === sel ? 'selected' : ''}>${esc(q.name)}</option>`).join('')}</select><span id="pseg"></span></div>
    <div class="legend" id="plegend"></div><div class="chart-box tall"><canvas id="ch-pos"></canvas></div></div>
    <div class="card tbl-wrap"><table><thead><tr><th>Запрос</th><th class="num">Моя позиция</th><th class="num">Сутки назад</th><th class="num">Всего</th><th class="num">Платных в топе</th><th class="num">Медиана цены</th><th>Лидер выдачи</th></tr></thead><tbody>
    ${qs.map(q => `<tr class="click" data-q="${q.id}"><td><a href="${esc(q.url)}" target="_blank" rel="noopener" title="Открыть поиск на Kufar">${esc(q.name)}</a> ${q.enabled ? '' : '<span class="pill">выкл</span>'}</td><td class="num"><b>${q.my_best ?? '—'}</b></td><td class="num dim">${q.my_best_prev ?? '—'}</td><td class="num">${fmt(q.total)}</td><td class="num">${fmt(q.paid_count)}</td><td class="num">${q.median_price ? price(q.median_price) : '—'}</td><td class="trunc">${q.top[0] ? `<a href="${esc(q.top[0].link)}" target="_blank" rel="noopener">${esc(q.top[0].subject)}</a> <span class="dim">${price(q.top[0].price_byn)}</span>` : '—'}</td></tr>`).join('')}
    </tbody></table></div>`;
  $('#pseg').append(periodSeg(pagePositions));
  $('#pq').onchange = e => { localStorage.setItem('pos-q', e.target.value); pagePositions(); };
  view.querySelectorAll('tr[data-q]').forEach(tr => tr.onclick = e => { if (e.target.closest('a')) return; localStorage.setItem('pos-q', tr.dataset.q); pagePositions(); });
  if (!sel) return;
  const d = await api(`/positions/${sel}?days=${state.days}`);
  const byAd = {};
  d.points.forEach(p => { (byAd[p.ad_id] ||= { subject: p.subject, mine: p.is_mine, pts: [] }).pts.push({ x: p.ts, y: p.position }); });
  const ts = [...new Set(d.points.map(p => p.ts))].sort();
  const mine = Object.values(byAd).filter(a => a.mine);
  const comp = Object.entries(byAd).filter(([, a]) => !a.mine).sort((a, b) => b[1].pts.length - a[1].pts.length).slice(0, 3).map(x => x[1]);
  // my ads on the cobalt ramp, competitors on the blue-grey ramp, dashed
  const mineCols = ['--color-mine', '--color-mine-2', '--color-mine-3'].map(css);
  const compCols = ['--color-comp-strong', '--color-comp', '--color-comp-soft'].map(css);
  const ds = [...mine.map((a, i) => ({ a, color: mineCols[i % 3], dash: [] })), ...comp.map((a, i) => ({ a, color: compCols[i % 3], dash: [5, 4] }))]
    .slice(0, 6).map(({ a, color, dash }) => ({ label: a.subject, data: ts.map(t => (a.pts.find(p => p.x === t) || {}).y ?? null), borderColor: color, backgroundColor: color, borderWidth: dash.length ? 1.5 : 2.25, borderDash: dash, pointRadius: 0, pointHoverRadius: 5, spanGaps: true, cubicInterpolationMode: 'monotone' }));
  $('#plegend').innerHTML = ds.map(x => `<span><i style="background:${x.borderColor}"></i>${esc(shortTitle(x.label || ''))}${x.borderDash.length ? ' (конкурент)' : ''}</span>`).join('') || '<span>Нет данных за период</span>';
  killCharts();
  const o = baseChartOpts(); o.scales.y.reverse = true; o.scales.y.beginAtZero = false; o.scales.y.min = 1;
  charts.push(new Chart($('#ch-pos'), { type: 'line', data: { labels: ts.map(t => dt(t)), datasets: ds }, options: o }));
}

/* ---------------- Конкуренты ---------------- */
async function pageCompetitors() {
  view.innerHTML = `<div class="head"><div><h1>Конкуренты</h1><div class="muted small">Продавцы, которые встречаются в твоих поисковых запросах. Клик — подробности.</div></div><div class="row head-tools"><input id="cf" placeholder="Поиск по имени" aria-label="Поиск по имени"></div></div><div class="card tbl-wrap" id="ct"></div>`;
  $('.head .row', view).append(periodSeg(pageCompetitors));
  const list = await api('/competitors?days=' + state.days);
  const render = f => {
    const l = list.filter(x => !f || (x.name || '').toLowerCase().includes(f));
    $('#ct').innerHTML = l.length ? `<table><thead><tr><th>Продавец</th><th class="num">Лучшее место</th><th class="num">Запросов в топ-10</th><th class="num">Активных</th><th class="num">Новых</th><th class="num">Поднятий</th><th class="num">Платных сейчас</th><th class="num">Отзывы</th><th class="num">+ за период</th><th class="num">Ср. цена</th><th>Последнее поднятие</th></tr></thead><tbody>
      ${l.map(x => `<tr class="click" data-seller="${esc(x.account_id)}"><td><b>${esc(x.name || 'без имени')}</b> ${x.is_company ? '<span class="pill">компания</span>' : ''}${x.note ? `<div class="small dim">${esc(x.note)}</div>` : ''}</td><td class="num">${x.best_pos ?? '—'}</td><td class="num">${fmt(x.top10_queries)}</td><td class="num">${fmt(x.active_ads)}</td><td class="num">${fmt(x.new_ads)}</td><td class="num">${fmt(x.bumps)}</td><td class="num">${fmt(x.paid_now)}</td><td class="num">${x.reviews != null ? fmt(x.reviews) + (x.rating ? ` <span class="dim">★${fmt(x.rating)}</span>` : '') : '—'}</td><td class="num">${x.new_reviews ? '+' + fmt(x.new_reviews) : '—'}</td><td class="num">${x.avg_price ? price(x.avg_price) : '—'}</td><td class="dim">${x.last_bump ? ago(x.last_bump) : '—'}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Пока пусто — дождись первого сбора</div>';
  };
  render('');
  $('#cf').oninput = e => render(e.target.value.toLowerCase());
}

async function openSeller(id) {
  const d = await api('/sellers/' + encodeURIComponent(id));
  const s = d.seller;
  drawer(`<h1>${esc(s.name || 'без имени')}</h1><div class="muted small meta drawer-meta"><span>ID ${esc(s.account_id)}</span><span>впервые замечен ${dt(s.first_seen)}</span></div>
    <div class="row seller-tools"><input id="snote" aria-label="Заметка" placeholder="Заметка: например, «демпингует», «сильный конкурент»" value="${esc(s.note || '')}"><button type="button" class="btn" id="ssave">Сохранить</button>
    <label class="row small muted"><input type="checkbox" id="smine" ${s.is_mine ? 'checked' : ''}> это мой аккаунт</label></div>
    <h2>Объявления (${d.ads.length})</h2>${adsTable(d.ads)}<h2>События</h2>${evList(d.events) || '<div class="empty">Нет событий</div>'}`);
  $('#ssave').onclick = async () => { await api('/sellers/' + encodeURIComponent(id), { method: 'PUT', body: { note: $('#snote').value } }); toast('Сохранено'); };
  $('#smine').onchange = async e => { await api('/sellers/' + encodeURIComponent(id), { method: 'PUT', body: { is_mine: e.target.checked } }); toast('Сохранено'); };
}

/* ---------------- Объявления ---------------- */
function adsTable(ads) {
  if (!ads.length) return '<div class="empty">Нет объявлений</div>';
  return `<div class="tbl-wrap"><table><thead><tr><th>Объявление</th><th class="num">Цена</th><th class="num">Место</th><th class="num">Просм.</th><th class="num">Тел.</th><th class="num">Сообщ.</th><th class="num">Избр.</th><th>Поднято</th><th>Статус</th></tr></thead><tbody>
  ${ads.map(a => `<tr class="click ${a.is_mine ? 'mine-row' : ''}" data-ad="${a.ad_id}"><td><div class="trunc" title="${esc(a.subject)}">${esc(a.subject)}</div><div class="small dim meta">${a.seller ? `<span>${esc(a.seller)}</span>` : ''}${a.paid ? '<span class="pill paid">' + esc(paidLabel(a.paid)) + '</span>' : ''}</div></td>
    <td class="num">${price(a.price_byn)}</td><td class="num">${a.best_pos ?? '—'}</td><td class="num">${fmt(a.views)}</td><td class="num">${fmt(a.phone_views)}</td><td class="num">${fmt(a.messages)}</td><td class="num">${fmt(a.favorites)}</td><td class="dim">${a.list_time ? ago(a.list_time.replace('T', ' ').slice(0, 19)) : '—'}</td><td>${a.active ? '<span class="pill">активно</span>' : '<span class="pill gone">ушло</span>'}</td></tr>`).join('')}</tbody></table></div>`;
}

async function pageAds() {
  const f = JSON.parse(localStorage.getItem('ads-f') || '{"mine":"","active":"1","q":""}');
  view.innerHTML = `<div class="head"><h1>Объявления</h1><div class="row head-tools">
    <select id="fm" aria-label="Чьи"><option value="">Все</option><option value="1">Мои</option><option value="0">Конкурентов</option></select>
    <select id="fa" aria-label="Статус"><option value="1">Активные</option><option value="0">Ушедшие</option><option value="">Любые</option></select>
    <input id="fq" placeholder="Поиск" aria-label="Поиск"></div></div><div class="card tbl-card" id="at"></div>`;
  $('#fm').value = f.mine; $('#fa').value = f.active; $('#fq').value = f.q;
  const load = async () => {
    const p = { mine: $('#fm').value, active: $('#fa').value, q: $('#fq').value };
    localStorage.setItem('ads-f', JSON.stringify(p));
    const qs = new URLSearchParams(Object.entries(p).filter(([, v]) => v !== ''));
    $('#at').innerHTML = adsTable(await api('/ads?' + qs));
  };
  let t; $('#fq').oninput = () => { clearTimeout(t); t = setTimeout(load, 300); };
  $('#fm').onchange = $('#fa').onchange = load;
  load();
}

async function openAd(id) {
  const d = await api('/ads/' + id); const a = d.ad;
  drawer(`<div class="ad-head">${a.image ? `<img src="${esc(a.image)}" width="112" height="84" alt="">` : ''}
    <div><h1>${esc(a.subject)}</h1><div class="muted small meta">${a.seller ? `<span>${esc(a.seller)}</span>` : ''}<span>${price(a.price_byn)}</span><span>${a.is_mine ? '<span class="pill mine">моё</span>' : 'конкурент'}</span>${a.paid ? '<span class="pill paid">' + esc(paidLabel(a.paid)) + '</span>' : ''}</div>
    <div class="small meta"><a href="${esc(a.link)}" target="_blank" rel="noopener">Открыть на Kufar</a><span class="muted">впервые ${dt(a.first_seen)}</span><span class="muted">${a.active ? 'активно' : 'ушло ' + dt(a.closed_at)}</span></div></div></div>
    <div class="kpis k4 compact">${kpi('Просмотры', fmt(a.views))}${kpi('Показы телефона', fmt(a.phone_views))}${kpi('Сообщения', fmt(a.messages))}${kpi('Избранное', fmt(a.favorites))}</div>
    <div class="card space-b"><h2>Позиции по запросам</h2><div class="legend" id="adleg"></div><div class="chart-box"><canvas id="ch-ad"></canvas></div></div>
    <div class="card space-b"><h2>Просмотры</h2><div class="chart-box short"><canvas id="ch-adv"></canvas></div></div>
    <h2>События</h2>${evList(d.events.map(e => ({ ...e, subject: a.subject }))) || '<div class="empty">Нет событий</div>'}`);
  const byQ = {}; d.positions.forEach(p => (byQ[p.query] ||= []).push(p));
  const ts = [...new Set(d.positions.map(p => p.ts))].sort();
  const pal = ['--mine', '--color-comp-strong', '--color-s-msg', '--color-s4', '--color-s5', '--color-s6', '--color-s7', '--color-s8'].map(css);
  const ds = Object.entries(byQ).slice(0, 8).map(([q, pts], i) => ({ label: q, data: ts.map(t => (pts.find(p => p.ts === t) || {}).position ?? null), borderColor: pal[i], backgroundColor: pal[i], borderWidth: 2, pointRadius: 0, spanGaps: true, cubicInterpolationMode: 'monotone' }));
  $('#adleg').innerHTML = ds.map(x => `<span><i style="background:${x.borderColor}"></i>${esc(x.label)}</span>`).join('');
  const o = baseChartOpts(); o.scales.y.reverse = true; o.scales.y.beginAtZero = false; o.scales.y.min = 1;
  drawerCharts.push(new Chart($('#ch-ad'), { type: 'line', data: { labels: ts.map(dt), datasets: ds }, options: o }));
  const sv = d.snapshots.filter(s => s.views != null);
  drawerCharts.push(new Chart($('#ch-adv'), { type: 'line', data: { labels: sv.map(s => dt(s.ts)), datasets: [{ label: 'Просмотры', data: sv.map(s => s.views), borderColor: css('--mine'), backgroundColor: css('--mine'), borderWidth: 2, pointRadius: 0, tension: .3 }] }, options: baseChartOpts() }));
}

/* ---------------- События ---------------- */
async function pageEvents() {
  const f = JSON.parse(localStorage.getItem('ev-f') || '{"type":"","mine":""}');
  view.innerHTML = `<div class="head"><h1>Лента событий</h1><div class="row head-tools"><select id="et" aria-label="Тип"><option value="">Все типы</option>${Object.entries(EV).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select>
    <select id="ei" aria-label="Просмотры"><option value="1">Без просмотров</option><option value="0">Все, включая просмотры</option></select><select id="em" aria-label="Чьи"><option value="">Все</option><option value="1">Мои</option><option value="0">Конкурентов</option></select></div></div><div class="card" id="el"></div>`;
  $('.head .row', view).append(periodSeg(pageEvents));
  $('#et').value = f.type; $('#em').value = f.mine;
  const load = async () => {
    const p = { type: $('#et').value, mine: $('#em').value, important: $('#ei').value, days: state.days };
    localStorage.setItem('ev-f', JSON.stringify({ type: p.type, mine: p.mine }));
    const qs = new URLSearchParams(Object.entries(p).filter(([, v]) => v !== ''));
    $('#el').innerHTML = evList(await api('/events?' + qs)) || '<div class="empty">Событий нет</div>';
  };
  $('#et').onchange = $('#em').onchange = $('#ei').onchange = load; load();
}

/* ---------------- Цены ---------------- */
async function pagePrices() {
  const d = await api('/prices');
  view.innerHTML = `<div class="head"><div><h1>Цены рынка</h1><div class="muted small">По последнему сбору, только объявления конкурентов с указанной ценой. Полоса — от 25-го до 75-го перцентиля, черта — медиана, точка — твоя цена.</div></div></div>
    <div class="card tbl-wrap">${d.length ? `<table><thead><tr><th>Запрос</th><th class="num">Цен</th><th class="num">Мин</th><th class="num">Медиана</th><th class="num">Макс</th><th class="num">Моя</th><th class="spread-col">Разброс</th></tr></thead><tbody>
    ${d.map(r => { const mx = Math.max(r.max || 0, r.mine || 0, 1); const pc = v => (v / mx * 100).toFixed(1) + '%';
      return `<tr><td>${esc(r.query)}</td><td class="num">${r.n}</td><td class="num">${price(r.min)}</td><td class="num"><b>${price(r.median)}</b></td><td class="num">${price(r.max)}</td><td class="num mine-price"><b>${r.mine == null ? '—' : price(r.mine)}</b></td>
      <td><div class="spread" ${r.n ? `data-tip="25%: ${price(r.p25)}, медиана ${price(r.median)}, 75%: ${price(r.p75)}"` : ''}>${r.n ? `<div class="iqr" style="left:${pc(r.p25)};width:calc(${pc(r.p75)} - ${pc(r.p25)})"></div><div class="med" style="left:${pc(r.median)}"></div>` : ''}${r.mine ? `<div class="me" style="left:${pc(r.mine)}"></div>` : ''}</div></td></tr>`; }).join('')}</tbody></table>` : '<div class="empty">Нет данных</div>'}</div>`;
}

/* ---------------- Журнал ---------------- */
async function pageRuns() {
  const [runs, log] = await Promise.all([api('/runs'), api('/log?lines=200')]);
  const st = { ok: ['успешно', ''], partial: ['частично', 'paid'], error: ['ошибка', 'gone'], running: ['идёт', 'new'] };
  view.innerHTML = `<div class="head"><h1>Журнал сборов</h1></div><div class="card tbl-wrap"><table><thead><tr><th>Начало</th><th>Длилось</th><th>Статус</th><th class="num">Объявлений</th><th class="num">Новых</th><th>Сообщение</th></tr></thead><tbody>
    ${runs.map(r => { const dur = r.finished_at ? Math.round((new Date(r.finished_at.replace(' ', 'T')) - new Date(r.started_at.replace(' ', 'T'))) / 1000) : null; const [l, c] = st[r.status] || [r.status, ''];
      return `<tr><td>${dt(r.started_at)}</td><td class="dim">${dur == null ? '—' : dur < 60 ? dur + ' с' : Math.round(dur / 60) + ' мин'}</td><td><span class="pill ${c}">${l}</span></td><td class="num">${fmt(r.ads_seen)}</td><td class="num">${fmt(r.new_ads)}</td><td class="small muted">${esc(r.message)}</td></tr>`; }).join('')}
    </tbody></table></div><div class="section-title log-title">Лог приложения (последние строки)</div><pre class="log">${esc(log) || 'пусто'}</pre>`;
}

/* ---------------- Настройки ---------------- */
async function pageSettings() {
  const [s, qs] = await Promise.all([api('/settings'), api('/queries')]);
  view.innerHTML = `<div class="head"><h1>Настройки</h1></div>
  <div class="card space-b"><h2>Сбор и хранение</h2><div class="form">
    <label>Интервал сбора, минут</label><div><input type="number" min="15" id="interval_minutes" value="${esc(s.interval_minutes)}"><div class="hint">Не чаще раза в 15 минут. 120 = 12 сборов в сутки.</div></div>
    <label>Хранить историю, дней</label><div><input type="number" min="7" id="retention_days" value="${esc(s.retention_days)}"><div class="hint">180 ≈ 6 месяцев. Старые записи и логи чистятся каждую ночь в 4:10.</div></div>
    <label>Страниц выдачи на запрос</label><div><input type="number" min="1" max="10" id="max_pages" value="${esc(s.max_pages)}"><div class="hint">На странице 43 объявления. Если твоё дальше — позиция будет «—».</div></div>
    <label>Пауза между запросами, сек</label><div><input type="number" step="0.5" min="1" id="request_delay_sec" value="${esc(s.request_delay_sec)}"></div>
    <label>Открывать карточки объявлений</label><div><select id="fetch_item_pages"><option value="0">Нет</option><option value="1">Да</option></select><div class="hint">Kufar не показывает просмотры чужих объявлений публично, поэтому по умолчанию выключено.</div></div>
    <label>Чьи карточки открывать</label><div class="row"><select id="item_pages_scope" class="fit"><option value="top">Мои + топ-N по каждому запросу</option><option value="all">Все найденные</option></select><input type="number" id="item_pages_top_n" value="${esc(s.item_pages_top_n)}" class="n-field" title="N" aria-label="N"></div>
    <label>Сбор на паузе</label><div><select id="paused"><option value="0">Нет, собирать по расписанию</option><option value="1">Да, только вручную</option></select></div>
  </div></div>
  <div class="card space-b"><h2>Мой аккаунт Kufar</h2><div class="form">
    <label>ID моих объявлений</label><div><textarea id="my_ad_ids">${esc(s.my_ad_ids)}</textarea><div class="hint">Через запятую. Если вставлен токен кабинета, все твои объявления-услуги подтягиваются сами, а личные продажи (телефон, железо) не учитываются.</div></div>
    <label>Токен входа Kufar (k_jwt)</label><div><textarea id="kufar_cookie" placeholder="${s.kufar_cookie_set ? 'сохранён — оставь пустым, чтобы не менять' : 'вставь значение cookie k_jwt'}"></textarea>
      <div class="row cookie-row">${s.kufar_cookie_set ? '<button type="button" class="btn sm" id="clear-cookie">Удалить токен</button>' : ''}<span class="small ${(s.cabinet_status || '').startsWith('ok') ? 'up' : 'down'}">${esc(s.cabinet_status || '')}</span></div>
      <div class="hint">Нужен для просмотров, показов телефона и избранного твоих объявлений из кабинета. Как взять: войди на kufar.by в Chrome → F12 → Application → Cookies → https://www.kufar.by → строка <b>k_jwt</b> → скопируй Value. Можно вставить и всю строку Cookie. Хранится только в базе на NUC.</div></div>
    <label>Прокси (необязательно)</label><div><input id="proxy" value="${esc(s.proxy)}" placeholder="http://user:pass@host:port"><div class="hint">Только если Kufar отвечает «Доступ ограничен» с NUC.</div></div>
  </div></div>
  <div class="card space-b"><h2>Тема объявлений</h2><div class="muted small hint-line">Поиск Kufar неточный: на «сборку ПК» он показывает и сборку мебели, на «ремонт» — перетяжку диванов. Такие объявления занимают места в выдаче, но в конкуренты, события и отчёты не попадают.</div><div class="form">
    <label>Мои темы</label><div><textarea id="topic_include" rows="4">${esc(s.topic_include)}</textarea><div class="hint">Начала слов через запятую. Объявление считается конкурентом, если такое слово есть в заголовке (или в тексте, если заголовок общий, вроде «Ремонт, диагностика»). Пробел после слова — только целое слово («пк », «тв »).</div></div>
    <label>Не мои темы</label><div><textarea id="topic_exclude" rows="3">${esc(s.topic_exclude)}</textarea><div class="hint">Если такое слово есть в заголовке, объявление не считается конкурентом, даже если там есть «компьютер» (например «компьютерная диагностика авто»).</div></div>
    <label>Сейчас скрыто</label><div><details class="offtopic"><summary id="off-n">…</summary><ul id="off-list" class="small"></ul></details></div>
  </div></div>
  <div class="card space-b"><h2>Уведомления в Telegram</h2><div class="form">
    <label>Токен бота</label><div><input id="telegram_token" placeholder="${s.telegram_token_set ? 'сохранён — оставь пустым, чтобы не менять' : '123456:ABC… от @BotFather'}"></div>
    <label>Chat ID</label><div><input id="telegram_chat_id" value="${esc(s.telegram_chat_id)}"></div>
    <label>Сообщать сразу после сбора</label><div><select id="telegram_instant"><option value="1">Да, если случилось важное</option><option value="0">Нет, только итоги дня</option></select>
      <div class="hint">Важное: звонки и сообщения по твоим объявлениям, выход из первой N-ки поиска или возвращение в неё, новый конкурент сразу наверху, ошибки сбора. Если ничего такого не было, бот молчит.</div></div>
    <label>Граница «хорошего» места</label><div><input type="number" id="notify_my_drop_below" value="${esc(s.notify_my_drop_below)}"><div class="hint">Например 10: придёт сообщение, если твоё объявление по запросу выпало из первой десятки или вернулось в неё. 0 — не сообщать.</div></div>
    <label>Новый конкурент в первых N</label><div><input type="number" id="notify_new_competitor_top" value="${esc(s.notify_new_competitor_top)}"><div class="hint">Только совсем новые объявления, которые сразу оказались в первых N местах. 0 — не сообщать.</div></div>
    <label>Итоги дня, час</label><div><input type="number" min="0" max="23" id="telegram_daily_hour" value="${esc(s.telegram_daily_hour)}"><div class="hint">Во сколько присылать сводку за сутки (по Минску). Пусто — не присылать.</div></div>
    <label>Адрес радара для ссылки</label><div><input id="public_url" value="${esc(s.public_url)}"></div>
    <label></label><div class="row"><button type="button" class="btn sm" id="tg-test">Прислать пример уведомления</button><button type="button" class="btn sm" id="tg-daily">Прислать итоги дня сейчас</button></div>
  </div></div>
  <div class="row settings-save"><button type="button" class="btn primary" id="save">Сохранить настройки</button></div>
  <div class="card space-b"><h2>Поисковые запросы</h2><div class="muted small hint-line">Вставь ссылку поиска Kufar с нужными фильтрами (регион, раздел, запрос). Сервис смотрит выдачу так же, как её видят покупатели.</div>
    <div class="tbl-wrap"><table class="qtable"><thead><tr><th>Вкл</th><th>Название</th><th>Ссылка</th><th></th></tr></thead><tbody>
    ${qs.map(q => `<tr data-qid="${q.id}"><td><input type="checkbox" class="qen" aria-label="Вкл" ${q.enabled ? 'checked' : ''}></td><td><input class="qn" aria-label="Название" value="${esc(q.name)}"></td><td><input class="qu" aria-label="Ссылка" value="${esc(decodeURIComponent(q.url))}"></td><td><div class="row"><button type="button" class="btn sm qs">Сохранить</button><button type="button" class="btn sm ghost qd">Удалить</button></div></td></tr>`).join('')}
    <tr><td></td><td><input id="nq-n" placeholder="Название" aria-label="Название"></td><td><input id="nq-u" aria-label="Ссылка" placeholder="https://www.kufar.by/l/r~minsk/uslugi?query=…"></td><td><button type="button" class="btn sm" id="nq">Добавить</button></td></tr></tbody></table></div></div>
  <div class="card"><h2>Данные</h2><div class="row"><a class="btn sm" href="/api/export/ads.csv">Объявления CSV</a><a class="btn sm" href="/api/export/events.csv">События CSV</a><a class="btn sm" href="/api/export/positions.csv">Позиции CSV</a><a class="btn sm" href="/api/export/sellers.csv">Продавцы CSV</a><button type="button" class="btn sm ghost" id="purge">Очистить старое сейчас</button><span class="small dim" id="dbsize"></span></div></div>`;
  for (const k of ['fetch_item_pages', 'item_pages_scope', 'paused', 'telegram_instant']) $('#' + k).value = s[k];
  const keys = ['interval_minutes', 'retention_days', 'max_pages', 'request_delay_sec', 'fetch_item_pages', 'item_pages_scope', 'item_pages_top_n', 'paused', 'my_ad_ids', 'kufar_cookie', 'proxy', 'telegram_token', 'telegram_chat_id', 'notify_new_competitor_top', 'notify_my_drop_below', 'telegram_instant', 'telegram_daily_hour', 'public_url', 'topic_include', 'topic_exclude'];
  $('#save').onclick = async () => { const b = {}; keys.forEach(k => b[k] = $('#' + k).value.trim()); await api('/settings', { method: 'PUT', body: b }); toast('Настройки сохранены'); pageSettings(); };
  $('#clear-cookie') && ($('#clear-cookie').onclick = async () => { await api('/settings', { method: 'PUT', body: { clear_cookie: true } }); toast('Cookie удалена'); pageSettings(); });
  $('#tg-test').onclick = async () => { const r = await api('/test-telegram', { method: 'POST' }); toast(r.ok ? 'Пример отправлен в Telegram' : 'Telegram не принял сообщение: проверь токен и chat id'); };
  $('#tg-daily').onclick = async () => { const r = await api('/test-daily', { method: 'POST' }); toast(r.ok ? 'Итоги дня отправлены' : 'Telegram не принял сообщение'); };
  $('#purge').onclick = async () => { await api('/purge', { method: 'POST' }); toast('Готово'); };
  api('/offtopic').then(o => {
    $('#off-n').textContent = o.n ? `${o.n} объявлений не по теме — посмотреть` : 'ничего';
    $('#off-list').innerHTML = o.ads.map(a => `<li><a href="${esc(a.link)}" target="_blank" rel="noopener">${esc(a.subject)}</a> <span class="dim">${esc(a.seller || '')}</span></li>`).join('');
  });
  $('#nq').onclick = async () => { try { await api('/queries', { method: 'POST', body: { name: $('#nq-n').value, url: $('#nq-u').value } }); pageSettings(); } catch (e) { toast(e.message); } };
  view.querySelectorAll('tr[data-qid]').forEach(tr => {
    const id = tr.dataset.qid;
    $('.qs', tr).onclick = async () => { await api('/queries/' + id, { method: 'PUT', body: { name: $('.qn', tr).value, url: $('.qu', tr).value } }); toast('Сохранено'); };
    $('.qen', tr).onchange = async e => { await api('/queries/' + id, { method: 'PUT', body: { enabled: e.target.checked ? 1 : 0 } }); toast(e.target.checked ? 'Включён' : 'Выключен'); };
    $('.qd', tr).onclick = async () => { if (!tr.dataset.confirm) { tr.dataset.confirm = 1; $('.qd', tr).textContent = 'Точно?'; return; } await api('/queries/' + id, { method: 'DELETE' }); pageSettings(); };
  });
  api('/status').then(st => $('#dbsize').textContent = `База: ${st.db_size_mb} МБ`);
}

/* ---------------- shell ---------------- */
const drawerCharts = [];
function drawer(html) {
  while (drawerCharts.length) drawerCharts.pop().destroy();
  $('#drawer-body').innerHTML = html; $('#drawer').hidden = false; $('.drawer-panel').scrollTop = 0;
}
const closeDrawer = () => { $('#drawer').hidden = true; while (drawerCharts.length) drawerCharts.pop().destroy(); };
$('#drawer-x').onclick = closeDrawer;
$('#drawer').onclick = e => { if (e.target.id === 'drawer') closeDrawer(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });
document.addEventListener('click', e => {
  const ad = e.target.closest('[data-ad]'); if (ad && !e.target.closest('a[target]')) { e.preventDefault(); openAd(ad.dataset.ad); return; }
  const s = e.target.closest('[data-seller]'); if (s) { e.preventDefault(); openSeller(s.dataset.seller); }
});
const tip = $('#tip');
document.addEventListener('mousemove', e => { const t = e.target.closest('[data-tip]');
  if (!t) { tip.hidden = true; return; } tip.textContent = t.dataset.tip; tip.hidden = false;
  tip.style.left = Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 12) + 'px'; tip.style.top = (e.clientY + 14) + 'px'; });

const routes = { '': pageOverview, positions: pagePositions, competitors: pageCompetitors, ads: pageAds, events: pageEvents, prices: pagePrices, runs: pageRuns, settings: pageSettings };
async function route() {
  const r = location.hash.replace(/^#\/?/, '').split('?')[0];
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r === r));
  closeDrawer();
  killCharts();
  try { await (routes[r] || pageOverview)(); } catch (e) { view.innerHTML = `<div class="banner err">Ошибка: ${esc(e.message)}</div>`; }
}
addEventListener('hashchange', route);

async function pollStatus() {
  try {
    const s = await api('/status');
    $('#run-state').innerHTML = s.running ? `Идёт сбор: ${esc(s.progress)}` : (s.paused ? 'Сбор на паузе' : `Следующий сбор: ${s.next_run ? dt(s.next_run) : '—'}`) + (s.last_error ? `<div class="down">${esc(s.last_error.slice(0, 90))}</div>` : '');
    $('#run-btn').disabled = s.running;
    if (pollStatus.was && !s.running && ['', 'runs'].includes(location.hash.replace(/^#\/?/, ''))) route();
    pollStatus.was = s.running;
  } catch (e) { $('#run-state').textContent = 'Сервер недоступен'; }
}
$('#run-btn').onclick = async () => { await api('/run', { method: 'POST' }); toast('Сбор запущен'); pollStatus(); };
const setThemeBtn = () => $('#theme-btn').textContent = document.documentElement.dataset.theme === 'dark' ? 'Светлая тема' : 'Тёмная тема';
$('#theme-btn').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); setThemeBtn(); route(); };
setThemeBtn(); route(); pollStatus(); setInterval(pollStatus, 5000);
