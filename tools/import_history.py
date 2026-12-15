"""One-off: import Ruslan's ad stats collected manually 07–14.12.2026 (kufar-stats.md) into the radar DB.
Idempotent: removes earlier import (runs with id < 0 and their rows) before inserting.
Run inside the container:  docker exec kufar-radar python /srv/tools/import_history.py
"""
import sqlite3
import sys

DB = sys.argv[1] if len(sys.argv) > 1 else "/data/kufar.db"
AD = {"Ремонт": 1098528491, "Windows": 1099501399, "Сборка": 1099505230, "Чистка": 1099505124,
      "WiFi": 1098331905, "AMD": 1097300200, "Deco": 1096945545, "iPhone": 1096552683,
      "UGREEN": 1094895604, "GSKILL": 1092808767, "BlackVue": 1091965436}
QUERY_AD = {"ремонт компьютеров": "Ремонт", "ремонт ноутбуков": "Ремонт", "настройка роутера": "WiFi",
            "настройка wifi": "WiFi", "установка windows": "Windows", "переустановка windows": "Windows",
            "чистка ноутбука": "Чистка", "чистка компьютера": "Чистка", "сборка компьютера": "Сборка",
            "сборка пк": "Сборка"}
# (time, {ad: (views, phone, fav)}  None = unknown, {query: position}, {query: total})
H = [
    ("2026-12-07 21:40:00",
     {"Сборка": (6, 0, 0), "Чистка": (8, 0, None), "Windows": (6, 0, 0), "iPhone": (151, 0, 2),
      "Ремонт": (10, 1, None), "AMD": (31, 0, 0), "UGREEN": (67, None, None), "GSKILL": (68, 0, None),
      "WiFi": (30, None, 0)},
     {"чистка компьютера": 39, "переустановка windows": 13, "установка windows": 1, "ремонт ноутбуков": 101,
      "сборка компьютера": 31, "ремонт компьютеров": 20, "сборка пк": 48, "настройка роутера": 5,
      "настройка wifi": 5}, {}),
    ("2026-12-08 09:43:00",
     {"Ремонт": (14, 3, 1), "Чистка": (9, None, None), "iPhone": (158, None, 1), "AMD": (32, None, None),
      "UGREEN": (68, None, None), "GSKILL": (69, None, None)},
     {"чистка компьютера": 45, "переустановка windows": 16, "установка windows": 2, "ремонт ноутбуков": 105,
      "сборка компьютера": 33, "ремонт компьютеров": 21, "сборка пк": 49, "настройка роутера": 5,
      "настройка wifi": 5, "чистка ноутбука": 1}, {}),
    ("2026-12-08 13:42:00", {"Windows": (9, 1, None), "Ремонт": (15, None, None), "WiFi": (32, None, None)}, {}, {}),
    ("2026-12-14 17:15:00",
     {"Ремонт": (84, 12, 4), "Windows": (30, 1, 0), "WiFi": (36, 1, 0), "Чистка": (20, 0, 1), "Сборка": (13, 0, 0),
      "iPhone": (186, 0, 1), "AMD": (41, 0, 0), "Deco": (23, 0, 1), "UGREEN": (76, 1, 2), "GSKILL": (76, 0, 1),
      "BlackVue": (100, 1, 12)}, {}, {}),
    ("2026-12-14 20:30:00", {"Чистка": (28, None, None), "iPhone": (188, None, None), "BlackVue": (101, None, None)},
     {"ремонт компьютеров": 2, "ремонт ноутбуков": 92, "настройка роутера": 6, "настройка wifi": 6,
      "установка windows": 9, "переустановка windows": 19, "чистка ноутбука": 4, "чистка компьютера": 81,
      "сборка компьютера": 75, "сборка пк": 56},
     {"ремонт компьютеров": 241, "ремонт ноутбуков": 282, "настройка роутера": 97, "настройка wifi": 134,
      "установка windows": 248, "переустановка windows": 78, "чистка ноутбука": 201, "чистка компьютера": 188,
      "сборка компьютера": 165, "сборка пк": 172}),
    ("2026-12-14 21:45:00",
     {"Ремонт": (84, 12, 4), "Windows": (30, 1, 0), "Сборка": (13, 0, 0), "Чистка": (28, 0, 1), "WiFi": (36, 1, 0),
      "AMD": (41, 0, 0), "Deco": (23, 0, 1), "iPhone": (189, 0, 1), "UGREEN": (76, 1, 2), "GSKILL": (76, 0, 1),
      "BlackVue": (101, 1, 12)},
     {"ремонт компьютеров": 3, "ремонт ноутбуков": 92, "настройка роутера": 6, "настройка wifi": 6,
      "установка windows": 9, "переустановка windows": 18, "чистка ноутбука": 4, "чистка компьютера": 81,
      "сборка компьютера": 75, "сборка пк": 56}, {}),
]

con = sqlite3.connect(DB)
con.row_factory = sqlite3.Row
old_runs = [r[0] for r in con.execute("SELECT id FROM runs WHERE id < 0")]
con.execute("DELETE FROM events WHERE details LIKE 'импорт:%'")
for t in ("snapshots", "positions", "query_totals"):
    con.execute(f"DELETE FROM {t} WHERE run_id < 0")
con.execute("DELETE FROM runs WHERE id < 0")

qid = {r["name"]: r["id"] for r in con.execute("SELECT id, name FROM queries")}
acc = {r["ad_id"]: r["account_id"] for r in con.execute("SELECT ad_id, account_id FROM ads")}
missing = [k for k, v in AD.items() if v not in acc]
if missing:
    sys.exit(f"ads not in DB yet: {missing} — run a collection first")

state = {}  # ad -> [views, phone, fav]
n_ev = n_pos = 0


def emit(ts, ad, etype, prev, cur):
    global n_ev
    if prev is not None and cur is not None and cur > prev:
        con.execute("INSERT INTO events(ts,type,ad_id,account_id,is_mine,value,details) VALUES (?,?,?,?,1,?,?)",
                    (ts, etype, AD[ad], acc[AD[ad]], cur - prev, f"импорт: {prev} → {cur}"))
        n_ev += 1


for i, (ts, ads, pos, totals) in enumerate(H):
    run_id = -(len(H) - i)
    con.execute("INSERT INTO runs(id, started_at, finished_at, status, ads_seen, new_ads, message) VALUES (?,?,?,?,?,0,?)",
                (run_id, ts, ts, "ok", len(ads), "импорт из ручных проверок (kufar-stats.md)"))
    for ad, vals in ads.items():
        prev = state.get(ad, [None, None, None])
        cur = [v if v is not None else p for v, p in zip(vals, prev)]
        for k, et in enumerate(("views", "calls", "fav")):
            emit(ts, ad, et, prev[k], vals[k])
        state[ad] = cur
        con.execute("INSERT INTO snapshots(run_id, ad_id, ts, views, phone_views, favorites) VALUES (?,?,?,?,?,?)",
                    (run_id, AD[ad], ts, *cur))
    for q, p in pos.items():
        if q in qid:
            con.execute("INSERT INTO positions(run_id, query_id, ad_id, ts, position, page, paid) VALUES (?,?,?,?,?,?, '')",
                        (run_id, qid[q], AD[QUERY_AD[q]], ts, p, (p - 1) // 43 + 1))
            n_pos += 1
    for q in pos:
        if q in qid:
            con.execute("INSERT INTO query_totals(run_id, query_id, ts, total) VALUES (?,?,?,?)",
                        (run_id, qid[q], ts, totals.get(q)))

# bridge: last manual check → first cabinet values already stored in ads (no events were made for them)
first_cab = con.execute("SELECT MIN(ts) FROM snapshots WHERE run_id > 0 AND views IS NOT NULL").fetchone()[0]
if first_cab:
    for ad, (v, p, f) in state.items():
        row = con.execute("SELECT views, phone_views, favorites FROM snapshots WHERE ad_id=? AND run_id>0 "
                          "AND views IS NOT NULL ORDER BY ts LIMIT 1", (AD[ad],)).fetchone()
        if row:
            for et, prev, cur in (("views", v, row[0]), ("calls", p, row[1]), ("fav", f, row[2])):
                emit(first_cab, ad, et, prev, cur)

con.commit()
print(f"imported runs={len(H)} events={n_ev} positions={n_pos} (replaced {len(old_runs)} old import runs)")
