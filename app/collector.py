"""One collection run: walk every saved search, store positions, detect events."""
import hashlib
import logging
import statistics
import threading
from datetime import datetime, timedelta

import httpx

from . import db, notify, topic
from .kufar import CabinetAuthError, Client, KufarBlocked, KufarError, jwt_from_setting, my_items

log = logging.getLogger("collector")
_run_lock = threading.Lock()
state = {"running": False, "progress": "", "last_error": None}

GONE_AFTER_DAYS = 3


def now():
    return datetime.now().replace(microsecond=0).isoformat(sep=" ")


def _ids(s: str) -> set[str]:
    return {x.strip() for x in (s or "").replace(";", ",").replace(" ", ",").split(",") if x.strip()}


def run_once(trigger: str = "schedule") -> dict:
    if not _run_lock.acquire(blocking=False):
        return {"status": "busy"}
    state.update(running=True, progress="старт", last_error=None)
    try:
        return _run(trigger)
    finally:
        state.update(running=False, progress="")
        _run_lock.release()


def _run(trigger):
    s = db.get_settings()
    # mine = ad ids from settings + ads the cabinet showed as mine (Kufar's account_id rotates, so it can't be used)
    my_ads = {int(x) for x in _ids(s["my_ad_ids"]) if x.isdigit()} | \
             {r["ad_id"] for r in db.rows("SELECT ad_id FROM ads WHERE is_mine=1")}
    started = now()
    with db.tx() as con:
        run_id = con.execute("INSERT INTO runs(started_at, message) VALUES (?, ?)",
                             (started, f"запуск: {trigger}")).lastrowid
        baseline = con.execute("SELECT COUNT(*) FROM ads").fetchone()[0] == 0

    client = Client(cookie=s["kufar_cookie"], proxy=s["proxy"], delay=float(s["request_delay_sec"] or 2.5))
    queries = db.rows("SELECT * FROM queries WHERE enabled=1 ORDER BY id")
    max_pages = max(1, int(s["max_pages"] or 3))
    errors, seen, new_count = [], {}, 0
    per_query = {}
    try:
        for qi, q in enumerate(queries, 1):
            state["progress"] = f"поиск {qi}/{len(queries)}: {q['name']}"
            try:
                ads, total = client.search(q["url"], max_pages)
            except KufarBlocked as e:
                errors.append(str(e))
                break
            except (KufarError, httpx.HTTPError) as e:
                errors.append(f"{q['name']}: {e}")
                log.warning("query %s failed: %s", q["name"], e)
                continue
            per_query[q["id"]] = (ads, total)
            for a in ads:
                seen.setdefault(a["ad_id"], a)

        ts = now()
        # an ad shown under the same (temporary) account_id as one of my ads is mine too
        my_raw = {a["account_id"] for a in seen.values() if a["ad_id"] in my_ads and a["account_id"]}
        for a in seen.values():
            a["is_mine"] = int(a["ad_id"] in my_ads or a["account_id"] in my_raw)
        # feedback_info differs between a seller's ads, so a seller's review count is the max over its ads this run
        best = {}
        for a in seen.values():
            if a.get("reviews") is not None and a["reviews"] >= best.get(a["account_id"], (-1, None))[0]:
                best[a["account_id"]] = (a["reviews"], a.get("rating"))
        inc, exc = topic.stems(s["topic_include"]), topic.stems(s["topic_exclude"])
        for a in seen.values():
            a["relevant"] = 1 if a["is_mine"] else topic.relevant(a["subject"], a.get("body"), inc, exc)
            if a["account_id"] in best:
                a["reviews"], a["rating"] = best[a["account_id"]]

        alerts = []
        with db.tx() as con:
            keys = _seller_keys(con, seen.values())
            for a in seen.values():
                a["account_id"] = keys.get(a["account_id"], a["account_id"])
            new_ids = set()
            # on-topic ads first, so a seller's «new review» event is tied to one of them
            for a in sorted(seen.values(), key=lambda x: -x["relevant"]):
                if _upsert_ad(con, run_id, ts, a, baseline):
                    new_ids.add(a["ad_id"])
            new_count += len(new_ids)
            for qid, (ads, total) in per_query.items():
                prices = [a["price_byn"] for a in ads if a["price_byn"]]
                con.execute("INSERT OR REPLACE INTO query_totals VALUES (?,?,?,?,?,?)",
                            (run_id, qid, ts, total, statistics.median(prices) if prices else None,
                             sum(1 for a in ads if a["paid"])))
                for a in ads:
                    con.execute("INSERT OR REPLACE INTO positions VALUES (?,?,?,?,?,?,?)",
                                (run_id, qid, a["ad_id"], ts, a["position"], a["page"], a["paid"]))
                alerts += _position_alerts(con, s, qid, run_id, ads, seen, new_ids)
            # ads not seen for a while → gone
            limit = (datetime.fromisoformat(ts) - timedelta(days=GONE_AFTER_DAYS)).isoformat(sep=" ")
            for r in con.execute("SELECT ad_id, account_id, is_mine, relevant FROM ads WHERE active=1 AND last_seen < ?",
                                 (limit,)).fetchall():
                con.execute("UPDATE ads SET active=0, closed_at=? WHERE ad_id=?", (ts, r["ad_id"]))
                if not (r["is_mine"] or r["relevant"]):
                    continue
                con.execute("INSERT INTO events(ts,type,ad_id,account_id,is_mine,details) VALUES (?,?,?,?,?,?)",
                            (ts, "gone", r["ad_id"], r["account_id"], r["is_mine"],
                             f"не видно в поиске {GONE_AFTER_DAYS}+ дн."))

        blocked = bool(errors and "Доступ ограничен" in errors[0])
        token = jwt_from_setting(s["kufar_cookie"])
        if token and not blocked:
            state["progress"] = "кабинет Kufar"
            try:
                items = my_items(token, s["proxy"])
                # only service ads (Kufar categories 13xxx); private sales like a phone or RAM are not the business
                items = [it for it in items if not it.get("category") or it["category"].startswith("13")]
                for it in items:
                    alerts += _apply_counters(run_id, it["ad_id"], it, my_ads, mine_hint=True)
                got = sum(1 for it in items if it["views"] is not None)
                msg_c = f"ok {now()[:16]}: объявлений {len(items)}, со счётчиками {got}"
                if items and not got:
                    msg_c += "; поля: " + ",".join(items[0]["raw_keys"][:40])
                db.set_settings({"cabinet_status": msg_c})
            except CabinetAuthError as e:
                db.set_settings({"cabinet_status": f"ошибка {now()[:16]}: {e}"})
                errors.append(str(e))
                if s.get("cabinet_status", "").startswith("ok"):
                    alerts.append({"k": "error", "text": "Kufar не принял токен входа — вставь новый k_jwt в настройках радара, иначе просмотры и звонки не считаются."})
            except (KufarError, httpx.HTTPError, ValueError) as e:
                db.set_settings({"cabinet_status": f"ошибка {now()[:16]}: {e}"})
                errors.append(f"кабинет: {e}")
        if s["fetch_item_pages"] == "1" and not blocked:
            alerts += _collect_counters(client, s, run_id, per_query, my_ads)

        status = "ok" if not errors else ("partial" if per_query else "error")
        msg = "; ".join(errors)[:2000] if errors else f"запросов: {len(per_query)}, объявлений: {len(seen)}"
        with db.tx() as con:
            con.execute("UPDATE runs SET finished_at=?, status=?, ads_seen=?, new_ads=?, message=? WHERE id=?",
                        (now(), status, len(seen), new_count, msg, run_id))
        if errors:
            state["last_error"] = errors[0]
            if status == "error":
                alerts.append({"k": "error", "text": f"Сбор не удался: {errors[0]}"})
        notify.notify_run(s, alerts)
        log.info("run %s %s: %s", run_id, status, msg)
        return {"status": status, "run_id": run_id, "ads": len(seen), "new": new_count, "errors": errors}
    except Exception as e:  # never kill the scheduler
        log.exception("run failed")
        with db.tx() as con:
            con.execute("UPDATE runs SET finished_at=?, status='error', message=? WHERE id=?",
                        (now(), f"{type(e).__name__}: {e}", run_id))
        state["last_error"] = str(e)
        return {"status": "error", "error": str(e)}
    finally:
        client.close()


def _company_key(name):
    return "c" + hashlib.sha1(" ".join((name or "").lower().split()).encode()).hexdigest()[:12]


def _is_key(k):
    return k == "me" or k[:1] in ("s", "c")


def _seller_keys(con, ads) -> dict:
    """Kufar's account_id is a temporary token that changes every few minutes (ads of one seller share it only
    for a while), so it can't identify a seller. Stable keys instead:
      «me» — all my ads;  «c<hash>» — a company, by its name;  «s<ad_id>» — a private seller: the group of ads
    that ever shared a token (groups that meet later are merged)."""
    groups = {}
    for a in ads:
        if a["account_id"] and not _is_key(a["account_id"]):
            groups.setdefault(a["account_id"], []).append(a)
    out = {}
    for raw, grp in groups.items():
        ids = [a["ad_id"] for a in grp]
        qs = ",".join("?" * len(ids))
        found = {r[0] for r in con.execute(
            f"SELECT DISTINCT account_id FROM ads WHERE ad_id IN ({qs}) AND account_id<>''", ids) if _is_key(r[0])}
        if any(a["is_mine"] for a in grp):
            key = "me"
        elif any(a.get("company") and a.get("seller") for a in grp):
            key = _company_key(next(a["seller"] for a in grp if a.get("company") and a.get("seller")))
        else:
            cands = sorted((k for k in found if k.startswith("s")), key=lambda k: int(k[1:]))
            key = cands[0] if cands else "s" + str(min(ids))
        for other in found - {key}:
            _merge_seller(con, other, key)
        out[raw] = key
    return out


def retime_bumps():
    """One-off: old «Поднято» events carry the time of the collection run; give them the real raise time
    and drop the ones whose raise time is far older than the run (Kufar re-indexing, not a raise)."""
    with db.tx() as con:
        if con.execute("SELECT 1 FROM settings WHERE key='fix_bumps_v1'").fetchone():
            return
        for r in con.execute("SELECT id, ts, details FROM events WHERE type='bump'").fetchall():
            when = _local(r["details"] or "")
            if not when:
                continue
            if when < (datetime.fromisoformat(r["ts"]) - timedelta(hours=6)).isoformat(sep=" "):
                con.execute("DELETE FROM events WHERE id=?", (r["id"],))
            elif when < r["ts"]:
                con.execute("UPDATE events SET ts=? WHERE id=?", (when, r["id"]))
        con.execute("INSERT INTO settings(key, value) VALUES ('fix_bumps_v1', '1')")


def merge_known_sellers():
    """One-off after fix_sellers_v1: put all my ads under «me» and each company under one key."""
    with db.tx() as con:
        if con.execute("SELECT 1 FROM settings WHERE key='fix_sellers_v2'").fetchone():
            return
        for (k,) in con.execute("SELECT DISTINCT account_id FROM ads WHERE is_mine=1 AND account_id<>'' AND account_id<>'me'").fetchall():
            _merge_seller(con, k, "me")
        con.execute("UPDATE ads SET account_id='me' WHERE is_mine=1 AND account_id=''")
        for r in con.execute("SELECT account_id, name FROM sellers WHERE is_company=1 AND account_id LIKE 's%'").fetchall():
            if r["name"]:
                _merge_seller(con, r["account_id"], _company_key(r["name"]))
        con.execute("UPDATE sellers SET is_mine=1 WHERE account_id='me'")
        con.execute("INSERT INTO settings(key, value) VALUES ('fix_sellers_v2', '1')")


def _merge_seller(con, src, dst):
    con.execute("UPDATE ads SET account_id=? WHERE account_id=?", (dst, src))
    con.execute("UPDATE events SET account_id=? WHERE account_id=?", (dst, src))
    o = con.execute("SELECT * FROM sellers WHERE account_id=?", (src,)).fetchone()
    if o:
        con.execute("""INSERT INTO sellers(account_id, name, is_company, is_mine, first_seen, last_seen, note, reviews, rating)
                       VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(account_id) DO UPDATE SET
                       first_seen=MIN(first_seen, excluded.first_seen), last_seen=MAX(last_seen, excluded.last_seen),
                       note=COALESCE(note, excluded.note), is_mine=MAX(is_mine, excluded.is_mine),
                       reviews=MAX(COALESCE(reviews, 0), COALESCE(excluded.reviews, 0))""",
                    (dst, o["name"], o["is_company"], o["is_mine"], o["first_seen"], o["last_seen"], o["note"],
                     o["reviews"], o["rating"]))
        con.execute("DELETE FROM sellers WHERE account_id=?", (src,))


def _local(list_time):
    """Kufar list_time (UTC, …Z) → local «YYYY-MM-DD HH:MM:SS» like the rest of the database."""
    try:
        t = datetime.fromisoformat(list_time.replace("Z", "+00:00"))
        return t.astimezone().replace(tzinfo=None).isoformat(sep=" ")
    except (AttributeError, ValueError):
        return None


def _event(con, ts, type_, a, value=None, details=None):
    # off-topic ads (furniture, auto, …) that Kufar's loose search returns make no events
    if not a["is_mine"] and not a.get("relevant", 1):
        return
    con.execute("INSERT INTO events(ts,type,ad_id,account_id,is_mine,value,details) VALUES (?,?,?,?,?,?,?)",
                (ts, type_, a["ad_id"], a["account_id"], a["is_mine"], value, details))


def _upsert_ad(con, run_id, ts, a, baseline) -> int:
    old_s = con.execute("SELECT reviews FROM sellers WHERE account_id=?", (a["account_id"],)).fetchone()
    if a.get("reviews") is not None and old_s and old_s["reviews"] is not None and a["reviews"] > old_s["reviews"]:
        _event(con, ts, "review", a, a["reviews"] - old_s["reviews"], f"{old_s['reviews']} → {a['reviews']}, оценка {a.get('rating')}")
    con.execute("""INSERT INTO sellers(account_id, name, is_company, is_mine, first_seen, last_seen, reviews, rating)
                   VALUES (?,?,?,?,?,?,?,?)
                   ON CONFLICT(account_id) DO UPDATE SET name=COALESCE(excluded.name, name),
                   is_company=excluded.is_company, is_mine=MAX(is_mine, excluded.is_mine), last_seen=excluded.last_seen,
                   reviews=MAX(COALESCE(excluded.reviews, reviews), COALESCE(reviews, excluded.reviews)),
                   rating=COALESCE(excluded.rating, rating)""",
                (a["account_id"], a.get("seller"), int(a.get("company") or 0), a["is_mine"], ts, ts,
                 a.get("reviews"), a.get("rating")))
    old = con.execute("SELECT * FROM ads WHERE ad_id=?", (a["ad_id"],)).fetchone()
    changed = old is None
    if old is None:
        con.execute("""INSERT INTO ads(ad_id, account_id, subject, link, image, price_byn, list_time, paid,
                       is_mine, active, first_seen, last_seen, body, relevant) VALUES (?,?,?,?,?,?,?,?,?,1,?,?,?,?)""",
                    (a["ad_id"], a["account_id"], a["subject"], a["link"], a["image"], a["price_byn"],
                     a["list_time"], a["paid"], a["is_mine"], ts, ts, a.get("body") or None, a.get("relevant", 1)))
        if not baseline:
            _event(con, ts, "new", a, a["price_byn"], a["subject"])
    else:
        if a["list_time"] and old["list_time"] and a["list_time"] > old["list_time"]:
            # the event gets the real time of raising, not the time we noticed it;
            # a «newer» time that is older than our previous look is Kufar re-indexing, not a raise
            when = _local(a["list_time"])
            if when and when >= (datetime.fromisoformat(old["last_seen"]) - timedelta(minutes=10)).isoformat(sep=" "):
                _event(con, min(when, ts), "bump", a, None, a["list_time"])
            changed = True
        if a["price_byn"] != old["price_byn"]:
            _event(con, ts, "price", a, a["price_byn"],
                   f"{old['price_byn'] or 'дог.'} → {a['price_byn'] or 'дог.'}")
            changed = True
        if a["paid"] and a["paid"] != (old["paid"] or ""):
            _event(con, ts, "promo", a, None, a["paid"])
            changed = True
        if not old["active"]:
            _event(con, ts, "reopened", a)
        con.execute("""UPDATE ads SET account_id=?, subject=?, link=?, image=COALESCE(?, image), price_byn=?,
                       list_time=?, paid=?, is_mine=?, active=1, closed_at=NULL, last_seen=?,
                       body=COALESCE(?, body), relevant=? WHERE ad_id=?""",
                    (a["account_id"], a["subject"], a["link"], a["image"], a["price_byn"], a["list_time"],
                     a["paid"], a["is_mine"], ts, a.get("body") or None, a.get("relevant", 1), a["ad_id"]))
    if changed:
        con.execute("INSERT OR IGNORE INTO snapshots(run_id, ad_id, ts, price_byn, list_time, paid) VALUES (?,?,?,?,?,?)",
                    (run_id, a["ad_id"], ts, a["price_byn"], a["list_time"], a["paid"]))
    return int(old is None and not baseline)


def _position_alerts(con, s, qid, run_id, ads, seen, new_ids):
    """Per query: my best place crossing the top-N border (either way), and brand-new competitor ads landing in top-M."""
    alerts = []
    qname = con.execute("SELECT name FROM queries WHERE id=?", (qid,)).fetchone()["name"]
    prev_run = con.execute("SELECT MAX(run_id) FROM positions WHERE query_id=? AND run_id<? AND run_id>0",
                           (qid, run_id)).fetchone()[0]
    if not prev_run:
        return alerts
    top_n = int(s["notify_new_competitor_top"] or 0)
    border = int(s["notify_my_drop_below"] or 0)
    mine_now = [a for a in ads if seen[a["ad_id"]]["is_mine"]]
    best_now = min(mine_now, key=lambda a: a["position"]) if mine_now else None
    r = con.execute("""SELECT MIN(p.position) pos FROM positions p JOIN ads a ON a.ad_id=p.ad_id
                       WHERE p.query_id=? AND p.run_id=? AND a.is_mine=1""", (qid, prev_run)).fetchone()
    best_old = r["pos"] if r else None
    if border and best_old is not None:
        new_pos = best_now["position"] if best_now else None
        subj = best_now["subject"] if best_now else ""
        # at least 3 places of movement, so a 10 ↔ 11 wobble does not ping every run
        if best_old <= border and (new_pos is None or (new_pos > border and new_pos - best_old >= 3)):
            alerts.append({"k": "drop", "q": qname, "ad": subj or "—", "old": best_old,
                           "new": new_pos if new_pos is not None else "дальше " + str(len(ads))})
        elif new_pos is not None and new_pos <= border < best_old and best_old - new_pos >= 3:
            alerts.append({"k": "rise", "q": qname, "ad": subj, "old": best_old, "new": new_pos})
    if top_n:
        for a in ads:
            if (a["ad_id"] in new_ids and not seen[a["ad_id"]]["is_mine"] and seen[a["ad_id"]]["relevant"]
                    and a["position"] <= top_n):
                alerts.append({"k": "newcomp", "q": qname, "ad": a["subject"], "price": a["price_byn"],
                               "pos": a["position"], "link": a["link"], "seller": a.get("seller")})
    return alerts


def _collect_counters(client, s, run_id, per_query, my_ads):
    """Open item pages of my ads (+ top competitors) and store view/phone/favorite deltas."""
    targets = set(my_ads) | {r["ad_id"] for r in db.rows("SELECT ad_id FROM ads WHERE is_mine=1 AND active=1")}
    if s["item_pages_scope"] == "all":
        for ads, _ in per_query.values():
            targets |= {a["ad_id"] for a in ads}
    else:
        n = int(s["item_pages_top_n"] or 0)
        for ads, _ in per_query.values():
            targets |= {a["ad_id"] for a in ads if a["position"] <= n}
    alerts = []
    for i, ad_id in enumerate(sorted(targets), 1):
        state["progress"] = f"карточки {i}/{len(targets)}"
        try:
            info = client.item(ad_id)
        except KufarBlocked:
            break
        except (KufarError, httpx.HTTPError) as e:
            log.info("item %s: %s", ad_id, e)
            continue
        alerts += _apply_counters(run_id, ad_id, info, my_ads)
    return alerts


def _apply_counters(run_id, ad_id, info, my_ads, mine_hint=False):
    alerts = []
    ts = now()
    with db.tx() as con:
        old = con.execute("SELECT * FROM ads WHERE ad_id=?", (ad_id,)).fetchone()
        if old is None and info.get("ad") and info.get("active") is not False:
            na = info["ad"]
            na["is_mine"] = int(ad_id in my_ads or mine_hint)
            _upsert_ad(con, run_id, ts, na, True)
            old = con.execute("SELECT * FROM ads WHERE ad_id=?", (ad_id,)).fetchone()
        if old is None and mine_hint:
            con.execute("""INSERT INTO ads(ad_id, account_id, subject, link, is_mine, active, first_seen, last_seen)
                           VALUES (?,?,?,?,1,1,?,?)""",
                        (ad_id, "", info.get("subject") or str(ad_id), f"https://www.kufar.by/item/{ad_id}", ts, ts))
            old = con.execute("SELECT * FROM ads WHERE ad_id=?", (ad_id,)).fetchone()
        if old is None:
            return alerts
        a = {"ad_id": ad_id, "account_id": old["account_id"], "is_mine": int(old["is_mine"] or mine_hint),
             "relevant": old["relevant"] if old["relevant"] is not None else 1}
        if info.get("active") is False and old["active"]:
            con.execute("UPDATE ads SET active=0, closed_at=? WHERE ad_id=?", (ts, ad_id))
            _event(con, ts, "gone", a, None, "объявление снято")
            return alerts
        con.execute("UPDATE ads SET last_seen=? WHERE ad_id=?", (ts, ad_id))
        if mine_hint and not old["is_mine"]:
            con.execute("UPDATE ads SET is_mine=1 WHERE ad_id=?", (ad_id,))
        vals = {k: info.get(k) for k in ("views", "phone_views", "favorites", "messages")}
        if all(v is None for v in vals.values()):
            return alerts
        for key, etype in (("views", "views"), ("phone_views", "calls"), ("favorites", "fav"), ("messages", "msg")):
            v, prev = vals[key], old[key]
            if v is not None and prev is not None and v > prev:
                _event(con, ts, etype, a, v - prev, f"{prev} → {v}")
                if etype in ("calls", "msg") and old["is_mine"]:
                    alerts.append({"k": "call" if etype == "calls" else "msg", "ad": old["subject"], "n": v - prev, "total": v})
        con.execute("UPDATE ads SET views=COALESCE(?,views), phone_views=COALESCE(?,phone_views), "
                    "favorites=COALESCE(?,favorites), messages=COALESCE(?,messages) WHERE ad_id=?",
                    (vals["views"], vals["phone_views"], vals["favorites"], vals["messages"], ad_id))
        con.execute("""INSERT INTO snapshots(run_id, ad_id, ts, price_byn, list_time, paid, views, phone_views, favorites, messages)
                       VALUES (?,?,?,?,?,?,?,?,?,?)
                       ON CONFLICT(run_id, ad_id) DO UPDATE SET views=excluded.views,
                       phone_views=excluded.phone_views, favorites=excluded.favorites, messages=excluded.messages""",
                    (run_id, ad_id, ts, old["price_byn"], old["list_time"], old["paid"],
                     vals["views"], vals["phone_views"], vals["favorites"], vals["messages"]))
    return alerts


def reclassify() -> dict:
    """Re-check every competitor ad against the topic words; drop events of the off-topic ones."""
    s = db.get_settings()
    inc, exc = topic.stems(s["topic_include"]), topic.stems(s["topic_exclude"])
    off = 0
    with db.tx() as con:
        for r in con.execute("SELECT ad_id, subject, body, is_mine, relevant FROM ads").fetchall():
            v = 1 if r["is_mine"] else topic.relevant(r["subject"], r["body"], inc, exc)
            off += 1 - v
            if v != r["relevant"]:
                con.execute("UPDATE ads SET relevant=? WHERE ad_id=?", (v, r["ad_id"]))
        d = con.execute("""DELETE FROM events WHERE is_mine=0 AND type<>'review'
                           AND ad_id IN (SELECT ad_id FROM ads WHERE relevant=0)""").rowcount
        d += con.execute("""DELETE FROM events WHERE is_mine=0 AND type='review' AND account_id NOT IN
                            (SELECT account_id FROM ads WHERE relevant=1)""").rowcount
        # a review event kept for a seller with on-topic ads: point it at one of them
        con.execute("""UPDATE events SET ad_id=(SELECT ad_id FROM ads a WHERE a.account_id=events.account_id
                         AND a.relevant=1 ORDER BY a.active DESC, a.last_seen DESC LIMIT 1)
                       WHERE type='review' AND is_mine=0 AND ad_id IN (SELECT ad_id FROM ads WHERE relevant=0)""")
    log.info("reclassify: off-topic ads %s, events removed %s", off, d)
    return {"offtopic": off, "events_removed": d}


def purge():
    days = int(db.get_settings().get("retention_days") or 180)
    limit = (datetime.now() - timedelta(days=days)).isoformat(sep=" ")
    with db.tx() as con:
        for table, col in (("snapshots", "ts"), ("positions", "ts"), ("query_totals", "ts"),
                           ("events", "ts"), ("runs", "started_at")):
            con.execute(f"DELETE FROM {table} WHERE {col} < ?", (limit,))
        con.execute("DELETE FROM ads WHERE active=0 AND last_seen < ? AND is_mine=0", (limit,))
    con = db.connect()
    try:
        con.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        con.execute("VACUUM")
    finally:
        con.close()
    log.info("purge: removed data older than %s days", days)
