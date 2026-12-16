"""Read-side queries for the dashboard."""
from datetime import datetime, timedelta

from .db import one, rows


def _since(days: float) -> str:
    return (datetime.now() - timedelta(days=days)).replace(microsecond=0).isoformat(sep=" ")


def _counts(since, until=None):
    until = until or "9999"
    r = {f"{t}_{m}": 0 for t in ("new", "bump", "gone", "promo", "price", "views", "calls", "fav", "review", "msg")
         for m in ("mine", "comp")}
    for e in rows("""SELECT type, is_mine, COUNT(*) n, COALESCE(SUM(value),0) v FROM events
                     WHERE ts >= ? AND ts < ? GROUP BY type, is_mine""", (since, until)):
        key = f"{e['type']}_{'mine' if e['is_mine'] else 'comp'}"
        if key in r:
            r[key] = e["v"] if e["type"] in ("views", "calls", "fav", "review", "msg") else e["n"]
    return r


def _latest_run_id():
    r = one("SELECT MAX(run_id) id FROM query_totals")
    return r["id"] if r else None


def _avg_my_best(run_id):
    if not run_id:
        return None
    r = one("""SELECT AVG(best) v, COUNT(*) n, SUM(best<=10) top10, SUM(best<=3) top3 FROM (
                 SELECT p.query_id, MIN(p.position) best FROM positions p JOIN ads a ON a.ad_id=p.ad_id
                 WHERE p.run_id=? AND a.is_mine=1 GROUP BY p.query_id)""", (run_id,))
    return r


def summary(days: float):
    since = _since(days)
    prev = _counts(_since(days * 2), since)
    cur = _counts(since)
    last = _latest_run_id()
    first = one("SELECT MIN(run_id) id FROM query_totals WHERE ts >= ?", (since,))
    pos_now = _avg_my_best(last)
    pos_then = _avg_my_best(first["id"] if first else None)
    queries_n = one("SELECT COUNT(*) n FROM queries WHERE enabled=1")["n"]

    hourly = days <= 2
    fmt = "%Y-%m-%d %H:00" if hourly else "%Y-%m-%d"
    series = rows(f"""SELECT strftime('{fmt}', ts) b,
            SUM(type='new' AND is_mine=0) new_comp,
            SUM(type='bump' AND is_mine=0) bump_comp,
            SUM(type='bump' AND is_mine=1) bump_mine,
            SUM(CASE WHEN type='views' AND is_mine=1 THEN value ELSE 0 END) views_mine,
            SUM(CASE WHEN type='views' AND is_mine=0 THEN value ELSE 0 END) views_comp,
            SUM(CASE WHEN type='calls' AND is_mine=1 THEN value ELSE 0 END) calls_mine,
            SUM(CASE WHEN type='calls' AND is_mine=0 THEN value ELSE 0 END) calls_comp,
            SUM(CASE WHEN type='msg' AND is_mine=1 THEN value ELSE 0 END) msg_mine
        FROM events WHERE ts >= ? GROUP BY b ORDER BY b""", (since,))
    bump_hours = rows("""SELECT CAST(strftime('%H', ts) AS INT) h, COUNT(*) n FROM events
                         WHERE type='bump' AND is_mine=0 AND ts >= ? GROUP BY h""", (since,))
    hours = [0] * 24
    for b in bump_hours:
        hours[b["h"]] = b["n"]
    return {
        "since": since, "days": days, "bucket": "hour" if hourly else "day",
        "cur": cur, "prev": prev,
        "active_comp_ads": one("SELECT COUNT(*) n FROM ads WHERE active=1 AND is_mine=0 AND relevant=1")["n"],
        "active_my_ads": one("SELECT COUNT(*) n FROM ads WHERE active=1 AND is_mine=1")["n"],
        "comp_sellers": one("""SELECT COUNT(DISTINCT account_id) n FROM ads WHERE active=1 AND is_mine=0 AND relevant=1""")["n"],
        "my_totals": one("""SELECT SUM(views) views, SUM(phone_views) calls, SUM(favorites) fav, SUM(messages) msg
                            FROM ads WHERE is_mine=1 AND active=1"""),
        "pos_now": pos_now, "pos_then": pos_then, "queries": queries_n,
        "series": series, "bump_hours": hours,
        "has_counters": one("SELECT COUNT(*) n FROM ads WHERE views IS NOT NULL AND is_mine=1")["n"] > 0,
        "cabinet_status": one("SELECT value FROM settings WHERE key='cabinet_status'")["value"],
        "my_reviews": one("SELECT SUM(reviews) r, MAX(rating) rt FROM sellers WHERE is_mine=1"),
        "last_run": one("SELECT * FROM runs ORDER BY id DESC LIMIT 1"),
        "last_ok_run": one("SELECT * FROM runs WHERE status IN ('ok','partial') ORDER BY id DESC LIMIT 1"),
    }


def my_ads_period(days: float):
    """My active ads with totals, gains over the period and the best place in the latest run."""
    since = _since(days)
    lr = _latest_run_id() or 0
    return rows("""SELECT a.ad_id, a.subject, a.link, a.price_byn, a.views, a.phone_views, a.messages, a.favorites,
        (SELECT COALESCE(SUM(value),0) FROM events e WHERE e.ad_id=a.ad_id AND e.type='views' AND e.ts>=?) d_views,
        (SELECT COALESCE(SUM(value),0) FROM events e WHERE e.ad_id=a.ad_id AND e.type='calls' AND e.ts>=?) d_calls,
        (SELECT COALESCE(SUM(value),0) FROM events e WHERE e.ad_id=a.ad_id AND e.type='msg' AND e.ts>=?) d_msg,
        (SELECT COALESCE(SUM(value),0) FROM events e WHERE e.ad_id=a.ad_id AND e.type='fav' AND e.ts>=?) d_fav,
        (SELECT MIN(position) FROM positions p WHERE p.ad_id=a.ad_id AND p.run_id=?) best_pos
        FROM ads a WHERE a.is_mine=1 AND a.active=1
        ORDER BY d_views DESC, a.views DESC""", (since, since, since, since, lr))


def position_sparks(days: float):
    """Per query: my best place in each run of the period, oldest first."""
    out = {}
    for r in rows("""SELECT p.query_id q, p.run_id, MIN(p.ts) ts, MIN(p.position) pos FROM positions p
                     JOIN ads a ON a.ad_id=p.ad_id WHERE a.is_mine=1 AND p.ts >= ?
                     GROUP BY p.query_id, p.run_id ORDER BY ts""", (_since(days),)):
        out.setdefault(r["q"], []).append([r["ts"], r["pos"]])
    return out


def queries_overview():
    out = []
    for q in rows("SELECT * FROM queries ORDER BY id"):
        lt = one("SELECT * FROM query_totals WHERE query_id=? ORDER BY run_id DESC LIMIT 1", (q["id"],))
        item = {**q, "total": None, "median_price": None, "paid_count": None, "mine": [], "top": [],
                "my_best": None, "my_best_prev": None}
        if lt:
            item.update(total=lt["total"], median_price=lt["median_price"], paid_count=lt["paid_count"], ts=lt["ts"])
            item["mine"] = rows("""SELECT p.position, p.page, a.ad_id, a.subject, a.price_byn, a.link FROM positions p
                                   JOIN ads a ON a.ad_id=p.ad_id WHERE p.run_id=? AND p.query_id=? AND a.is_mine=1
                                   ORDER BY p.position""", (lt["run_id"], q["id"]))
            item["top"] = rows("""SELECT p.position, a.ad_id, a.subject, a.price_byn, a.link, a.paid, a.is_mine, a.relevant,
                                  s.name seller, a.list_time FROM positions p JOIN ads a ON a.ad_id=p.ad_id
                                  LEFT JOIN sellers s ON s.account_id=a.account_id
                                  WHERE p.run_id=? AND p.query_id=? ORDER BY p.position LIMIT 5""",
                                 (lt["run_id"], q["id"]))
            item["my_best"] = item["mine"][0]["position"] if item["mine"] else None
            prev = one("""SELECT MIN(p.position) best FROM positions p JOIN ads a ON a.ad_id=p.ad_id
                          WHERE p.query_id=? AND a.is_mine=1 AND p.run_id = (
                            SELECT MAX(run_id) FROM query_totals WHERE query_id=? AND ts <= ?)""",
                       (q["id"], q["id"], _since(1)))
            item["my_best_prev"] = prev["best"] if prev else None
        out.append(item)
    return out


def position_series(query_id: int, days: float):
    since = _since(days)
    data = rows("""SELECT p.ts, p.ad_id, a.subject, a.is_mine, p.position FROM positions p
                   JOIN ads a ON a.ad_id=p.ad_id
                   WHERE p.query_id=? AND p.ts >= ? AND (a.is_mine=1 OR p.position<=3) ORDER BY p.ts""",
                (query_id, since))
    totals = rows("SELECT ts, total, median_price, paid_count FROM query_totals WHERE query_id=? AND ts>=? ORDER BY ts",
                  (query_id, since))
    return {"points": data, "totals": totals}


def competitors(days: float):
    since = _since(days)
    return rows("""
      SELECT s.account_id, s.name, s.is_company, s.first_seen, s.note, s.reviews, s.rating,
        (SELECT COALESCE(SUM(value),0) FROM events e WHERE e.account_id=s.account_id AND e.type='review' AND e.ts>=?) new_reviews,
        (SELECT COUNT(*) FROM ads a WHERE a.account_id=s.account_id AND a.active=1 AND a.relevant=1) active_ads,
        (SELECT COUNT(*) FROM events e WHERE e.account_id=s.account_id AND e.type='new' AND e.ts>=?) new_ads,
        (SELECT COUNT(*) FROM events e WHERE e.account_id=s.account_id AND e.type='bump' AND e.ts>=?) bumps,
        (SELECT COUNT(*) FROM events e WHERE e.account_id=s.account_id AND e.type='promo' AND e.ts>=?) promos,
        (SELECT COALESCE(SUM(value),0) FROM events e WHERE e.account_id=s.account_id AND e.type='views' AND e.ts>=?) views,
        (SELECT COALESCE(SUM(value),0) FROM events e WHERE e.account_id=s.account_id AND e.type='calls' AND e.ts>=?) calls,
        (SELECT MAX(ts) FROM events e WHERE e.account_id=s.account_id AND e.type='bump') last_bump,
        (SELECT ROUND(AVG(price_byn),1) FROM ads a WHERE a.account_id=s.account_id AND a.active=1 AND a.relevant=1 AND price_byn>0) avg_price,
        (SELECT SUM(a.paid<>'') FROM ads a WHERE a.account_id=s.account_id AND a.active=1 AND a.relevant=1) paid_now,
        (SELECT MIN(p.position) FROM positions p JOIN ads a ON a.ad_id=p.ad_id
           WHERE a.account_id=s.account_id AND a.relevant=1 AND p.run_id=(SELECT MAX(run_id) FROM positions)) best_pos,
        (SELECT COUNT(DISTINCT p.query_id) FROM positions p JOIN ads a ON a.ad_id=p.ad_id
           WHERE a.account_id=s.account_id AND a.relevant=1 AND p.run_id=(SELECT MAX(run_id) FROM positions) AND p.position<=10) top10_queries
      FROM sellers s WHERE s.is_mine=0
        AND EXISTS (SELECT 1 FROM ads a WHERE a.account_id=s.account_id AND a.relevant=1
                    AND (a.active=1 OR a.last_seen>=?))
      ORDER BY top10_queries DESC, best_pos IS NULL, best_pos, active_ads DESC""",
                (since, since, since, since, since, since, since))


def seller(account_id: str):
    return {
        "seller": one("SELECT * FROM sellers WHERE account_id=?", (account_id,)),
        "ads": rows("SELECT * FROM ads WHERE account_id=? ORDER BY active DESC, last_seen DESC", (account_id,)),
        "events": rows("""SELECT e.*, a.subject FROM events e LEFT JOIN ads a ON a.ad_id=e.ad_id
                          WHERE e.account_id=? ORDER BY e.ts DESC LIMIT 200""", (account_id,)),
    }


def ads(mine=None, active=None, q="", limit=500, offtopic=False):
    where, args = ["1=1" if offtopic else "a.relevant=1"], []
    if mine is not None:
        where.append("a.is_mine=?"); args.append(int(mine))
    if active is not None:
        where.append("a.active=?"); args.append(int(active))
    if q:
        where.append("(a.subject LIKE ? OR s.name LIKE ?)"); args += [f"%{q}%", f"%{q}%"]
    lr = one("SELECT MAX(run_id) id FROM positions")
    args = [lr["id"] if lr else 0] + args + [limit]
    return rows(f"""SELECT a.*, s.name seller,
                    (SELECT MIN(position) FROM positions p WHERE p.ad_id=a.ad_id AND p.run_id=?) best_pos
                    FROM ads a LEFT JOIN sellers s ON s.account_id=a.account_id
                    WHERE {' AND '.join(where)}
                    ORDER BY a.is_mine DESC, a.active DESC, best_pos IS NULL, best_pos, a.last_seen DESC LIMIT ?""", args)


def ad(ad_id: int):
    return {
        "ad": one("""SELECT a.*, s.name seller FROM ads a LEFT JOIN sellers s ON s.account_id=a.account_id
                     WHERE a.ad_id=?""", (ad_id,)),
        "snapshots": rows("SELECT * FROM snapshots WHERE ad_id=? ORDER BY ts", (ad_id,)),
        "positions": rows("""SELECT p.ts, p.position, q.name query FROM positions p JOIN queries q ON q.id=p.query_id
                             WHERE p.ad_id=? ORDER BY p.ts""", (ad_id,)),
        "events": rows("SELECT * FROM events WHERE ad_id=? ORDER BY ts DESC LIMIT 200", (ad_id,)),
    }


def events(days: float, type_: str = "", mine=None, limit=300, important=False):
    where, args = ["e.ts >= ?"], [_since(days)]
    if important and not type_:
        where.append("e.type NOT IN ('views','fav')")
    if type_:
        where.append("e.type=?"); args.append(type_)
    if mine is not None:
        where.append("e.is_mine=?"); args.append(int(mine))
    args.append(limit)
    return rows(f"""SELECT e.*, a.subject, a.link, a.price_byn, s.name seller FROM events e
                    LEFT JOIN ads a ON a.ad_id=e.ad_id LEFT JOIN sellers s ON s.account_id=e.account_id
                    WHERE {' AND '.join(where)} ORDER BY e.ts DESC, e.id DESC LIMIT ?""", args)


def prices():
    """Market price per query (median of the latest run) vs my price."""
    out = []
    lr = one("SELECT MAX(run_id) id FROM query_totals")
    if not lr or not lr["id"]:
        return out
    for q in rows("SELECT id, name FROM queries WHERE enabled=1 ORDER BY id"):
        ps = [r["price_byn"] for r in rows("""SELECT a.price_byn FROM positions p JOIN ads a ON a.ad_id=p.ad_id
                    WHERE p.run_id=? AND p.query_id=? AND a.is_mine=0 AND a.relevant=1 AND a.price_byn>0""", (lr["id"], q["id"]))]
        mine = rows("""SELECT a.price_byn, a.subject FROM positions p JOIN ads a ON a.ad_id=p.ad_id
                       WHERE p.run_id=? AND p.query_id=? AND a.is_mine=1 ORDER BY p.position LIMIT 1""",
                    (lr["id"], q["id"]))
        ps.sort()
        def pct(x):
            return ps[min(len(ps) - 1, int(len(ps) * x))] if ps else None
        out.append({"query": q["name"], "n": len(ps), "p25": pct(.25), "median": pct(.5), "p75": pct(.75),
                    "min": ps[0] if ps else None, "max": ps[-1] if ps else None,
                    "mine": mine[0]["price_byn"] if mine else None})
    return out
