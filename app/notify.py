"""Telegram messages: one grouped, plain-language message per collection run, plus a daily summary."""
import html
import logging
from datetime import datetime, timedelta

import httpx

from . import db

log = logging.getLogger("notify")

SECTIONS = [
    ("call", "📞 <b>Тебе звонили</b> <i>(кто-то открыл твой номер телефона)</i>"),
    ("msg", "✉️ <b>Новые сообщения в чате Kufar</b>"),
    ("drop", "📉 <b>Твоё объявление опустилось в поиске</b>"),
    ("rise", "📈 <b>Твоё объявление поднялось в поиске</b>"),
    ("newcomp", "🆕 <b>Новый конкурент сразу попал наверх поиска</b>"),
    ("error", "⚠️ <b>Проблема со сбором</b>"),
]


def e(s):
    return html.escape(str(s if s is not None else ""), quote=False)


def short(s, n=45):
    s = str(s or "")
    return s if len(s) <= n else s[: n - 1].rstrip() + "…"


def price(p):
    return "договорная" if p in (None, 0) else f"{p:g} р."


def _line(a):
    k = a["k"]
    if k == "call":
        return f"• «{e(short(a['ad']))}»: +{a['n']} <i>(всего за всё время {a['total']})</i>"
    if k == "msg":
        return f"• «{e(short(a['ad']))}»: +{a['n']}"
    if k in ("drop", "rise"):
        return (f"• Запрос «{e(a['q'])}»: было <b>{a['old']}-е</b> место, стало <b>{a['new']}-е</b>"
                f" <i>(«{e(short(a['ad'], 35))}»)</i>")
    if k == "newcomp":
        who = f", {e(short(a.get('seller'), 25))}" if a.get("seller") else ""
        return (f"• Запрос «{e(a['q'])}»: <a href=\"{e(a['link'])}\">{e(short(a['ad']))}</a>"
                f" — {e(price(a.get('price')))}, {a['pos']}-е место{who}")
    if k == "error":
        return f"• {e(a['text'])}"
    return f"• {e(a)}"


def format_run(alerts, s):
    if not alerts:
        return None
    url = (s.get("public_url") or "").strip()
    parts = [f"<b>Kufar-радар</b> · {datetime.now():%H:%M}"]
    for kind, title in SECTIONS:
        items = [a for a in alerts if isinstance(a, dict) and a.get("k") == kind]
        if not items:
            continue
        if kind in ("drop", "rise"):
            n = int(s.get("notify_my_drop_below") or 10)
            title += f"\n<i>сообщаю, когда твоё объявление выпадает из первых {n} мест или возвращается туда</i>"
        parts.append(title + "\n" + "\n".join(_line(a) for a in items[:12]))
    if url:
        parts.append(f'<a href="{e(url)}">Открыть радар</a>')
    return "\n\n".join(parts)


def send(s, text):
    token, chat = (s.get("telegram_token") or "").strip(), (s.get("telegram_chat_id") or "").strip()
    if not (token and chat and text):
        return False
    try:
        r = httpx.post(f"https://api.telegram.org/bot{token}/sendMessage",
                       data={"chat_id": chat, "text": text[:4000], "parse_mode": "HTML",
                             "disable_web_page_preview": "true"}, timeout=20)
        if r.status_code != 200:
            log.warning("telegram: HTTP %s %s", r.status_code, r.text[:200])
        return r.status_code == 200
    except httpx.HTTPError as ex:
        log.warning("telegram: %s", ex)
        return False


def notify_run(s, alerts):
    if s.get("telegram_instant", "1") == "1":
        send(s, format_run(alerts, s))


# ---------------- daily summary ----------------
def daily_text(s):
    now = datetime.now()
    since = (now - timedelta(days=1)).replace(microsecond=0).isoformat(sep=" ")

    def ev_sum(type_, mine):
        r = db.one("SELECT COUNT(*) n, COALESCE(SUM(value),0) v FROM events WHERE type=? AND is_mine=? AND ts>=?",
                   (type_, mine, since))
        return r["v"] if type_ in ("views", "calls", "msg", "fav", "review") else r["n"]

    parts = [f"<b>Kufar-радар · итоги за сутки</b> ({now:%d.%m}, {now:%H:%M})"]
    parts.append("<b>Твои объявления</b>\n"
                 f"👀 просмотров: +{ev_sum('views', 1):g}\n"
                 f"📞 открыли телефон: +{ev_sum('calls', 1):g}\n"
                 f"✉️ сообщений: +{ev_sum('msg', 1):g}\n"
                 f"⭐ добавили в избранное: +{ev_sum('fav', 1):g}")

    lr = db.one("SELECT MAX(run_id) id FROM query_totals")
    lr = lr["id"] if lr else None
    prev = db.one("SELECT MAX(run_id) id FROM query_totals WHERE ts <= ?", (since,))
    prev = prev["id"] if prev else None
    if lr:
        lines = []
        for q in db.rows("SELECT id, name FROM queries WHERE enabled=1 ORDER BY id"):
            def best(run):
                if not run:
                    return None
                r = db.one("""SELECT MIN(p.position) b FROM positions p JOIN ads a ON a.ad_id=p.ad_id
                              WHERE p.run_id=? AND p.query_id=? AND a.is_mine=1""", (run, q["id"]))
                return r["b"] if r else None
            now_p, old_p = best(lr), best(prev)
            if now_p is None:
                lines.append(f"• {e(q['name'])}: нет в первых страницах")
                continue
            if old_p is None or old_p == now_p:
                ch = "без изменений" if old_p == now_p else "новое"
            elif now_p < old_p:
                ch = f"выше на {old_p - now_p} ⬆️"
            else:
                ch = f"ниже на {now_p - old_p} ⬇️"
            lines.append(f"• {e(q['name'])}: <b>{now_p}-е</b> место ({ch})")
        parts.append("<b>Места в поиске</b> <i>(твоё лучшее объявление по запросу; сравнение со вчера)</i>\n"
                     + "\n".join(lines))

    hours = db.rows("""SELECT CAST(strftime('%H', ts) AS INT) h, COUNT(*) n FROM events
                       WHERE type='bump' AND is_mine=0 AND ts>=? GROUP BY h ORDER BY n DESC LIMIT 3""", (since,))
    comp = (f"<b>Конкуренты за сутки</b>\n"
            f"• новых объявлений: {ev_sum('new', 0)}\n"
            f"• подняли объявления: {ev_sum('bump', 0)} раз\n"
            f"• включили платное продвижение: {ev_sum('promo', 0)}\n"
            f"• новых отзывов: {ev_sum('review', 0):g}")
    if hours:
        comp += "\n• чаще всего поднимали в " + ", ".join(f"{h['h']}:00" for h in hours)
    parts.append(comp)
    url = (s.get("public_url") or "").strip()
    if url:
        parts.append(f'<a href="{e(url)}">Открыть радар</a>')
    return "\n\n".join(parts)


def send_daily():
    s = db.get_settings()
    if (s.get("telegram_daily_hour") or "").strip() == "":
        return
    send(s, daily_text(s))
