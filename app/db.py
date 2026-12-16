"""SQLite storage. One file in DATA_DIR, WAL mode, safe for one writer + web readers."""
import json
import os
import sqlite3
import threading
from contextlib import contextmanager
from . import topic

DATA_DIR = os.environ.get("DATA_DIR", "/data")
DB_PATH = os.path.join(DATA_DIR, "kufar.db")
_lock = threading.Lock()

SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE IF NOT EXISTS queries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL DEFAULT 'running',   -- running / ok / partial / error
  ads_seen INTEGER DEFAULT 0,
  new_ads INTEGER DEFAULT 0,
  message TEXT
);

CREATE TABLE IF NOT EXISTS sellers (
  account_id TEXT PRIMARY KEY,
  name TEXT,
  is_company INTEGER DEFAULT 0,
  is_mine INTEGER DEFAULT 0,
  first_seen TEXT,
  last_seen TEXT,
  note TEXT,
  reviews INTEGER,
  rating REAL
);

CREATE TABLE IF NOT EXISTS ads (
  ad_id INTEGER PRIMARY KEY,
  account_id TEXT,
  subject TEXT,
  link TEXT,
  image TEXT,
  price_byn REAL,
  list_time TEXT,
  paid TEXT,
  is_mine INTEGER DEFAULT 0,
  active INTEGER DEFAULT 1,
  first_seen TEXT,
  last_seen TEXT,
  closed_at TEXT,
  views INTEGER,
  phone_views INTEGER,
  favorites INTEGER
);
CREATE INDEX IF NOT EXISTS ix_ads_account ON ads(account_id);

-- one row per ad per run (state at that moment)
CREATE TABLE IF NOT EXISTS snapshots (
  run_id INTEGER, ad_id INTEGER, ts TEXT,
  price_byn REAL, list_time TEXT, paid TEXT,
  views INTEGER, phone_views INTEGER, favorites INTEGER,
  PRIMARY KEY (run_id, ad_id)
);
CREATE INDEX IF NOT EXISTS ix_snap_ad_ts ON snapshots(ad_id, ts);
CREATE INDEX IF NOT EXISTS ix_snap_ts ON snapshots(ts);

CREATE TABLE IF NOT EXISTS positions (
  run_id INTEGER, query_id INTEGER, ad_id INTEGER, ts TEXT,
  position INTEGER, page INTEGER, paid TEXT,
  PRIMARY KEY (run_id, query_id, ad_id)
);
CREATE INDEX IF NOT EXISTS ix_pos_q_ts ON positions(query_id, ts);
CREATE INDEX IF NOT EXISTS ix_pos_ad ON positions(ad_id, ts);

CREATE TABLE IF NOT EXISTS query_totals (
  run_id INTEGER, query_id INTEGER, ts TEXT, total INTEGER,
  median_price REAL, paid_count INTEGER,
  PRIMARY KEY (run_id, query_id)
);

-- new / bump / price / promo / closed / reopened / views / calls
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL, type TEXT NOT NULL, ad_id INTEGER, account_id TEXT,
  is_mine INTEGER DEFAULT 0, value REAL, details TEXT
);
CREATE INDEX IF NOT EXISTS ix_events_ts ON events(ts);
CREATE INDEX IF NOT EXISTS ix_events_type ON events(type, ts);
"""

DEFAULT_SETTINGS = {
    "interval_minutes": "120",
    "retention_days": "180",
    "max_pages": "3",
    "fetch_item_pages": "0",       # open ad pages (Kufar does not show public counters; off by default)
    "item_pages_scope": "top",     # top = mine + top-N competitors per query, all = every ad
    "item_pages_top_n": "15",
    "my_account_ids": "O6qaAB1te-BobFqGOJdXf_0",
    "my_ad_ids": "1098528491,1099501399,1099505230,1099505124,1098331905",
    "kufar_cookie": "",            # k_jwt value (or whole Cookie header containing k_jwt=...)
    "cabinet_status": "",
    "telegram_token": "",
    "telegram_chat_id": "",
    "notify_new_competitor_top": "5",
    "notify_my_drop_below": "10",
    "telegram_instant": "1",       # message after a run when something important happened
    "telegram_daily_hour": "21",   # daily summary hour (Minsk); empty = off
    "public_url": "http://192.168.1.90:8795",
    "request_delay_sec": "2.5",
    "proxy": "",
    "paused": "0",
    "topic_include": topic.DEFAULT_INCLUDE,   # an ad counts as a competitor only if it is about these
    "topic_exclude": topic.DEFAULT_EXCLUDE,   # …and its title has none of these (furniture, auto, …)
    "overview_layout": "",         # JSON list [{id, size, hidden}] set from the Обзор page
}

DEFAULT_QUERIES = [
    ("ремонт компьютеров", "https://www.kufar.by/l/r~minsk/uslugi?query=ремонт компьютеров"),
    ("ремонт ноутбуков", "https://www.kufar.by/l/r~minsk/uslugi?query=ремонт ноутбуков"),
    ("настройка роутера", "https://www.kufar.by/l/r~minsk/uslugi?query=настройка роутера"),
    ("настройка wifi", "https://www.kufar.by/l/r~minsk/uslugi?query=настройка wifi"),
    ("установка windows", "https://www.kufar.by/l/r~minsk/uslugi?query=установка windows"),
    ("переустановка windows", "https://www.kufar.by/l/r~minsk/uslugi?query=переустановка windows"),
    ("чистка ноутбука", "https://www.kufar.by/l/r~minsk/uslugi?query=чистка ноутбука"),
    ("чистка компьютера", "https://www.kufar.by/l/r~minsk/uslugi?query=чистка компьютера"),
    ("сборка компьютера", "https://www.kufar.by/l/r~minsk/uslugi?query=сборка компьютера"),
    ("сборка пк", "https://www.kufar.by/l/r~minsk/uslugi?query=сборка пк"),
    ("компьютерный мастер", "https://www.kufar.by/l/r~minsk/uslugi?query=компьютерный мастер"),
    ("системный администратор", "https://www.kufar.by/l/r~minsk/uslugi?query=системный администратор"),
]


def connect() -> sqlite3.Connection:
    os.makedirs(DATA_DIR, exist_ok=True)
    con = sqlite3.connect(DB_PATH, timeout=30, check_same_thread=False)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("PRAGMA foreign_keys=ON")
    return con


@contextmanager
def tx():
    with _lock:
        con = connect()
        try:
            yield con
            con.commit()
        finally:
            con.close()


def ro():
    return connect()


def init():
    with tx() as con:
        con.executescript(SCHEMA)
        for table, c, t in (("sellers", "reviews", "INTEGER"), ("sellers", "rating", "REAL"),
                            ("ads", "messages", "INTEGER"), ("snapshots", "messages", "INTEGER"),
                            ("ads", "body", "TEXT"), ("ads", "relevant", "INTEGER DEFAULT 1")):
            if c not in {r[1] for r in con.execute(f"PRAGMA table_info({table})")}:
                con.execute(f"ALTER TABLE {table} ADD COLUMN {c} {t}")
        for k, v in DEFAULT_SETTINGS.items():
            con.execute("INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)", (k, v))
        # one-off: review counts were compared ad by ad, which made false «новый отзыв» events — start them over
        if not con.execute("SELECT 1 FROM settings WHERE key='fix_reviews_v1'").fetchone():
            con.execute("DELETE FROM events WHERE type='review'")
            con.execute("UPDATE sellers SET reviews=NULL")
            con.execute("INSERT INTO settings(key, value) VALUES ('fix_reviews_v1', '1')")
        # keep the stored topic words in step with the defaults until the user edits them
        con.execute("UPDATE settings SET value=? WHERE key='topic_include' AND value=?",
                    (topic.DEFAULT_INCLUDE, topic.DEFAULT_INCLUDE.replace(", комплектующ", "")))
        if con.execute("SELECT COUNT(*) FROM queries").fetchone()[0] == 0:
            con.executemany("INSERT INTO queries(name, url) VALUES (?, ?)", DEFAULT_QUERIES)


def get_settings() -> dict:
    con = ro()
    try:
        return {r["key"]: r["value"] for r in con.execute("SELECT key, value FROM settings")}
    finally:
        con.close()


def set_settings(values: dict):
    with tx() as con:
        for k, v in values.items():
            if k in DEFAULT_SETTINGS:
                con.execute("INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)", (k, str(v)))


def rows(sql, args=()):
    con = ro()
    try:
        return [dict(r) for r in con.execute(sql, args)]
    finally:
        con.close()


def one(sql, args=()):
    r = rows(sql, args)
    return r[0] if r else None


def dumps(o):
    return json.dumps(o, ensure_ascii=False, separators=(",", ":"))
