export class ApiError extends Error { constructor(msg, status, data) { super(msg); this.status = status; this.data = data; } }

export async function api(url, { method = 'GET', body, form } = {}) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (form) opts.body = form;
  else if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const r = await fetch('/api' + url, opts);
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.startsWith('/auth') && !url.startsWith('/setup')) { window.dispatchEvent(new CustomEvent('auth:lost', { detail: data.error })); }
  if (!r.ok) throw new ApiError(data.error || r.statusText, r.status, data);
  return data;
}
export const get = u => api(u);
export const post = (u, body) => api(u, { method: 'POST', body: body ?? {} });
export const put = (u, body) => api(u, { method: 'PUT', body });
export const patch = (u, body) => api(u, { method: 'PATCH', body });
export const del = u => api(u, { method: 'DELETE' });

export const fmt = {
  n: v => new Intl.NumberFormat('ru-RU').format(v || 0),
  pct: v => `${((v || 0) * 100).toFixed(1).replace('.0', '')}%`,
  date: s => s ? new Date(s).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : '—',
  dt: s => s ? new Date(s).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—',
  ago: s => {
    if (!s) return '—';
    const d = (Date.now() - new Date(s)) / 1000;
    if (d < 0) { const m = Math.round(-d / 60); return m < 60 ? `через ${m} мин` : `через ${Math.round(m / 60)} ч`; }
    if (d < 60) return 'только что';
    if (d < 3600) return `${Math.floor(d / 60)} мин назад`;
    if (d < 86400) return `${Math.floor(d / 3600)} ч назад`;
    return new Date(s).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  },
};
