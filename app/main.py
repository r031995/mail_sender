import csv
import json
import io
import logging
import os
import threading
from datetime import datetime
from logging.handlers import TimedRotatingFileHandler

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import Body, FastAPI, HTTPException
from fastapi.responses import FileResponse, PlainTextResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from . import analytics, collector, db, notify

LOG_DIR = os.path.join(db.DATA_DIR, "logs")
STATIC = os.path.join(os.path.dirname(__file__), "static")


def setup_logging(retention_days: int):
    os.makedirs(LOG_DIR, exist_ok=True)
    root = logging.getLogger()
    root.setLevel(logging.INFO)
    for h in list(root.handlers):
        if isinstance(h, TimedRotatingFileHandler):
            root.removeHandler(h)
    fh = TimedRotatingFileHandler(os.path.join(LOG_DIR, "app.log"), when="midnight",
                                  backupCount=max(1, retention_days), encoding="utf-8")
    fh.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    root.addHandler(fh)
    if not any(type(h) is logging.StreamHandler for h in root.handlers):
        root.addHandler(logging.StreamHandler())
    logging.getLogger("httpx").setLevel(logging.WARNING)


db.init()
setup_logging(int(db.get_settings()["retention_days"]))
log = logging.getLogger("app")
collector.reclassify()
scheduler = BackgroundScheduler(timezone=os.environ.get("TZ", "Europe/Minsk"))
app = FastAPI(title="Kufar-радар")


def _scheduled():
    if os.environ.get("DISABLE_SCHEDULER") == "1":
        return
    if db.get_settings().get("paused") == "1":
        log.info("paused, skipping run")
        return
    collector.run_once("schedule")


def _daily():
    if os.environ.get("DISABLE_SCHEDULER") == "1":
        return
    h = (db.get_settings().get("telegram_daily_hour") or "").strip()
    if h.isdigit() and int(h) == datetime.now().hour:
        notify.send_daily()


def reschedule():
    minutes = max(15, int(db.get_settings()["interval_minutes"] or 120))
    job = scheduler.get_job("collect")
    if job and job.trigger.interval.total_seconds() != minutes * 60:
        scheduler.reschedule_job("collect", trigger="interval", minutes=minutes)


@app.on_event("startup")
def _start():
    scheduler.add_job(_scheduled, "interval", id="collect",
                      minutes=max(15, int(db.get_settings()["interval_minutes"] or 120)),
                      next_run_time=datetime.now(), max_instances=1, coalesce=True, misfire_grace_time=600)
    scheduler.add_job(collector.purge, "cron", hour=4, minute=10, id="purge")
    scheduler.add_job(_daily, "cron", minute=0, second=30, id="daily", misfire_grace_time=900)
    scheduler.start()
    log.info("started")


@app.on_event("shutdown")
def _stop():
    scheduler.shutdown(wait=False)


# ---------------- status / control ----------------
@app.get("/api/status")
def status():
    job = scheduler.get_job("collect")
    return {**collector.state, "next_run": job.next_run_time.strftime("%Y-%m-%d %H:%M:%S") if job and job.next_run_time else None,
            "paused": db.get_settings().get("paused") == "1",
            "db_size_mb": round(os.path.getsize(db.DB_PATH) / 1e6, 1) if os.path.exists(db.DB_PATH) else 0}


@app.post("/api/run")
def run_now():
    if collector.state["running"]:
        return {"status": "busy"}
    threading.Thread(target=collector.run_once, args=("вручную",), daemon=True).start()
    return {"status": "started"}


# ---------------- analytics ----------------
@app.get("/api/summary")
def summary(days: float = 7):
    return analytics.summary(days)


@app.get("/api/layout")
def layout_get():
    raw = db.get_settings().get("overview_layout") or ""
    try:
        return json.loads(raw) if raw else []
    except ValueError:
        return []


@app.put("/api/layout")
def layout_put(body: list = Body(...)):
    clean = [{"id": str(x.get("id"))[:40], "size": x.get("size") if x.get("size") in ("S", "M", "L") else "M",
              "hidden": bool(x.get("hidden"))} for x in body if isinstance(x, dict) and x.get("id")][:40]
    db.set_settings({"overview_layout": json.dumps(clean)})
    return {"ok": True}


@app.get("/api/my-ads")
def my_ads(days: float = 7):
    return analytics.my_ads_period(days)


@app.get("/api/sparks")
def sparks(days: float = 7):
    return analytics.position_sparks(days)


@app.get("/api/queries/overview")
def queries_overview():
    return analytics.queries_overview()


@app.get("/api/positions/{query_id}")
def positions(query_id: int, days: float = 14):
    return analytics.position_series(query_id, days)


@app.get("/api/competitors")
def competitors(days: float = 30):
    return analytics.competitors(days)


@app.get("/api/sellers/{account_id}")
def seller(account_id: str):
    return analytics.seller(account_id)


@app.put("/api/sellers/{account_id}")
def seller_update(account_id: str, body: dict = Body(...)):
    with db.tx() as con:
        if "note" in body:
            con.execute("UPDATE sellers SET note=? WHERE account_id=?", (body["note"], account_id))
        if "is_mine" in body:
            v = int(bool(body["is_mine"]))
            con.execute("UPDATE sellers SET is_mine=? WHERE account_id=?", (v, account_id))
            con.execute("UPDATE ads SET is_mine=? WHERE account_id=?", (v, account_id))
            con.execute("UPDATE events SET is_mine=? WHERE account_id=?", (v, account_id))
            ids = collector._ids(db.get_settings()["my_account_ids"])
            ids = ids | {account_id} if v else ids - {account_id}
            con.execute("UPDATE settings SET value=? WHERE key='my_account_ids'", (",".join(sorted(ids)),))
    return {"ok": True}


@app.get("/api/ads")
def ads(mine: int | None = None, active: int | None = None, q: str = ""):
    return analytics.ads(mine, active, q)


@app.get("/api/ads/{ad_id}")
def ad(ad_id: int):
    r = analytics.ad(ad_id)
    if not r["ad"]:
        raise HTTPException(404)
    return r


@app.get("/api/events")
def events(days: float = 7, type: str = "", mine: int | None = None, important: int = 0):
    return analytics.events(days, type, mine, important=bool(important))


@app.get("/api/prices")
def prices():
    return analytics.prices()


@app.get("/api/runs")
def runs(limit: int = 100):
    return db.rows("SELECT * FROM runs ORDER BY id DESC LIMIT ?", (limit,))


@app.get("/api/log", response_class=PlainTextResponse)
def app_log(lines: int = 300):
    p = os.path.join(LOG_DIR, "app.log")
    if not os.path.exists(p):
        return ""
    with open(p, encoding="utf-8", errors="replace") as f:
        return "".join(f.readlines()[-lines:])


# ---------------- queries ----------------
@app.get("/api/queries")
def queries():
    return db.rows("SELECT * FROM queries ORDER BY id")


@app.post("/api/queries")
def query_add(body: dict = Body(...)):
    name, url = (body.get("name") or "").strip(), (body.get("url") or "").strip()
    if not url.startswith("https://www.kufar.by/"):
        raise HTTPException(400, "Ссылка должна начинаться с https://www.kufar.by/")
    with db.tx() as con:
        con.execute("INSERT INTO queries(name, url) VALUES (?, ?)", (name or url, url))
    return {"ok": True}


@app.put("/api/queries/{qid}")
def query_update(qid: int, body: dict = Body(...)):
    with db.tx() as con:
        for k in ("name", "url", "enabled"):
            if k in body:
                con.execute(f"UPDATE queries SET {k}=? WHERE id=?", (body[k], qid))
    return {"ok": True}


@app.delete("/api/queries/{qid}")
def query_delete(qid: int):
    with db.tx() as con:
        con.execute("DELETE FROM queries WHERE id=?", (qid,))
    return {"ok": True}


# ---------------- settings ----------------
SECRET = ("kufar_cookie", "telegram_token")


@app.get("/api/settings")
def settings_get():
    s = db.get_settings()
    for k in SECRET:
        s[k + "_set"] = bool(s.get(k))
        s[k] = ""
    return s


@app.put("/api/settings")
def settings_put(body: dict = Body(...)):
    values = {k: v for k, v in body.items() if not (k in SECRET and v == "")}
    if body.get("clear_cookie"):
        values["kufar_cookie"] = ""
    old = db.get_settings()
    db.set_settings(values)
    s = db.get_settings()
    if any(s[k] != old[k] for k in ("topic_include", "topic_exclude")):
        collector.reclassify()
    reschedule()
    setup_logging(int(s["retention_days"]))
    return {"ok": True}


@app.get("/api/offtopic")
def offtopic():
    """Competitor ads the radar ignores as not about computers/networks (shown in settings to check the filter)."""
    rows = db.rows("""SELECT a.ad_id, a.subject, a.link, s.name seller FROM ads a
                      LEFT JOIN sellers s ON s.account_id=a.account_id
                      WHERE a.relevant=0 AND a.active=1 ORDER BY a.subject""")
    return {"n": len(rows), "ads": rows}


@app.post("/api/test-telegram")
def test_telegram():
    s = db.get_settings()
    sample = [{"k": "call", "ad": "Ремонт компьютеров и ноутбуков. Выезд на дом", "n": 1, "total": 13},
              {"k": "drop", "q": "ремонт ноутбуков", "ad": "Ремонт компьютеров и ноутбуков", "old": 8, "new": 14},
              {"k": "newcomp", "q": "ремонт компьютеров", "ad": "Мастер по ремонту компьютеров", "price": 20,
               "pos": 2, "link": "https://www.kufar.by/", "seller": "Пример"}]
    ok = notify.send(s, "🧪 <b>Проверка связи.</b> Так будут выглядеть уведомления (пример, не настоящие данные):\n\n"
                     + notify.format_run(sample, s))
    return {"ok": ok}


@app.post("/api/test-daily")
def test_daily():
    s = db.get_settings()
    return {"ok": notify.send(s, notify.daily_text(s))}


@app.post("/api/purge")
def purge_now():
    collector.purge()
    return {"ok": True}


# ---------------- export ----------------
EXPORTS = {
    "ads": "SELECT a.*, s.name seller FROM ads a LEFT JOIN sellers s ON s.account_id=a.account_id",
    "events": "SELECT e.*, a.subject FROM events e LEFT JOIN ads a ON a.ad_id=e.ad_id ORDER BY e.ts",
    "positions": """SELECT p.ts, q.name query, p.position, p.page, a.ad_id, a.subject, a.is_mine
                    FROM positions p JOIN queries q ON q.id=p.query_id JOIN ads a ON a.ad_id=p.ad_id ORDER BY p.ts""",
    "sellers": "SELECT * FROM sellers",
}


@app.get("/api/export/{name}.csv")
def export(name: str):
    if name not in EXPORTS:
        raise HTTPException(404)
    data = db.rows(EXPORTS[name])
    buf = io.StringIO()
    buf.write("﻿")
    if data:
        w = csv.DictWriter(buf, fieldnames=list(data[0].keys()), delimiter=";")
        w.writeheader()
        w.writerows(data)
    buf.seek(0)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="kufar-{name}.csv"'})


app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.get("/")
@app.get("/{path:path}")
def index(path: str = ""):
    if path.startswith("api/"):
        raise HTTPException(404)
    return FileResponse(os.path.join(STATIC, "index.html"))
