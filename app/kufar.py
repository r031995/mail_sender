"""Kufar client.

Primary source: the public listing page (www.kufar.by/l/...), whose __NEXT_DATA__ JSON
contains the same ads the site shows, in the same order. Fallback: the public search API.
Item pages are read best-effort for counters (views etc.) when Kufar exposes them.
"""
import json
import logging
import re
import time
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import httpx

log = logging.getLogger("kufar")

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")
SEARCH_API = "https://api.kufar.by/search-api/v2/search/rendered-paginated"
REGIONS = {"minsk": "7", "brest": "1", "gomel": "2", "grodno": "3", "mogilev": "4",
           "minsk-region": "5", "vitebsk": "6"}
NEXT_RE = re.compile(r'<script id="__NEXT_DATA__" type="application/json"[^>]*>(.*?)</script>', re.S)
VIEW_KEYS = ("views", "view_count", "views_count", "viewsCount", "viewCount")
PHONE_KEYS = ("phone_views", "phoneViews", "phone_views_count", "contacts_views", "calls")
FAV_KEYS = ("favorites", "favorites_count", "favoritesCount", "bookmarks", "in_favorites")


class KufarError(Exception):
    pass


class KufarBlocked(KufarError):
    pass


class Client:
    def __init__(self, cookie: str = "", proxy: str = "", delay: float = 2.5):
        headers = {"User-Agent": UA, "Accept-Language": "ru-RU,ru;q=0.9",
                   "Accept": "text/html,application/json;q=0.9,*/*;q=0.8"}
        if cookie.strip():
            headers["Cookie"] = cookie.strip()
        self.http = httpx.Client(headers=headers, timeout=30, follow_redirects=True,
                                 proxy=proxy.strip() or None)
        self.delay = delay
        self._last = 0.0

    def close(self):
        self.http.close()

    def _get(self, url, params=None, accept_json=False):
        wait = self.delay - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        last_exc = None
        for attempt in range(3):
            try:
                self._last = time.monotonic()
                r = self.http.get(url, params=params,
                                  headers={"Accept": "application/json"} if accept_json else None)
                if "Доступ ограничен" in r.text[:20000]:
                    raise KufarBlocked("Kufar: «Доступ ограничен» — запрос идёт не из Беларуси (VPN/прокси?)")
                if r.status_code in (429, 500, 502, 503, 504):
                    raise KufarError(f"HTTP {r.status_code} от {urlsplit(url).netloc}")
                if r.status_code >= 400:
                    raise KufarError(f"HTTP {r.status_code} от {url}")
                return r
            except KufarBlocked:
                raise
            except (httpx.HTTPError, KufarError) as e:
                last_exc = e
                time.sleep(5 * (attempt + 1))
        raise KufarError(str(last_exc))

    # ---------------- listings ----------------
    def listing_page(self, url: str, cursor: str | None = None) -> dict:
        """Returns {'ads': [normalized...], 'next': cursor|None, 'total': int|None}."""
        page_url = _with_param(url, "cursor", cursor) if cursor else url
        try:
            r = self._get(page_url)
            data = _next_data(r.text)
            if data is not None:
                found = _find_listing(data)
                if found:
                    return found
            log.warning("no listing JSON in page, falling back to API: %s", url)
        except KufarBlocked:
            raise
        except KufarError as e:
            log.warning("listing page failed (%s), trying API", e)
        return self.listing_api(url, cursor)

    def listing_api(self, url: str, cursor: str | None = None) -> dict:
        parts = urlsplit(url)
        params = dict(parse_qsl(parts.query))
        m = re.search(r"/r~([a-z\-]+)", parts.path)
        if m and m.group(1) in REGIONS:
            params.setdefault("rgn", REGIONS[m.group(1)])
        params.update({"lang": "ru", "size": "43"})
        if cursor:
            params["cursor"] = cursor
        r = self._get(SEARCH_API, params=params, accept_json=True)
        try:
            j = r.json()
        except ValueError as e:
            raise KufarError("API вернул не JSON") from e
        return _parse_listing_obj(j) or {"ads": [], "next": None, "total": 0}

    def search(self, url: str, max_pages: int = 3) -> tuple[list[dict], int | None]:
        ads, cursor, total, seen = [], None, None, set()
        for page in range(1, max_pages + 1):
            res = self.listing_page(url, cursor)
            if total is None:
                total = res.get("total")
            for a in res["ads"]:
                if a["ad_id"] in seen:   # list shifted between pages (someone bumped)
                    continue
                seen.add(a["ad_id"])
                a["page"] = page
                a["position"] = len(ads) + 1   # overall place in the result list
                ads.append(a)
            cursor = res.get("next")
            if not cursor or not res["ads"]:
                break
        return ads, total

    # ---------------- item page ----------------
    def item(self, ad_id: int) -> dict:
        """Best effort: {'active': bool, 'views':..., 'phone_views':..., 'favorites':...}."""
        try:
            r = self._get(f"https://www.kufar.by/item/{ad_id}")
        except KufarError as e:
            if "HTTP 404" in str(e) or "HTTP 410" in str(e):
                return {"active": False}
            raise
        out = {"active": True}
        data = _next_data(r.text)
        if data is None:
            return out
        found = _find_ad(data, ad_id)
        if found:
            out["ad"] = normalize_ad(found)
        ad = found or data
        out["views"] = _find_int(ad, VIEW_KEYS)
        out["phone_views"] = _find_int(ad, PHONE_KEYS)
        out["favorites"] = _find_int(ad, FAV_KEYS)
        txt = json.dumps(ad, ensure_ascii=False)[:200000]
        if '"is_active":false' in txt.replace(" ", "") or '"status":"closed"' in txt:
            out["active"] = False
        return out


# ---------------- personal cabinet (own ads stats) ----------------
MY_ITEMS = "https://api.kufar.by/my-items-v2/v2/items"


def jwt_from_setting(value: str) -> str:
    v = (value or "").strip()
    m = re.search(r"(?:^|;\s*)k_jwt=([^;]+)", v)
    if m:
        return m.group(1).strip()
    if v.lower().startswith("bearer "):
        return v[7:].strip()
    return v if v.count(".") == 2 else ""


class CabinetAuthError(KufarError):
    pass


def my_items(token: str, proxy: str = "") -> list[dict]:
    """Own active ads with counters from the cabinet API. Raises CabinetAuthError on 401/403."""
    out = []
    with httpx.Client(timeout=30, proxy=proxy.strip() or None,
                      headers={"User-Agent": UA, "Accept": "application/json",
                               "Authorization": f"Bearer {token}",
                               "Origin": "https://www.kufar.by", "Referer": "https://www.kufar.by/"}) as c:
        for status in ("active",):
            offset = 0
            while True:
                r = c.get(MY_ITEMS, params={"limit": 100, "offset": offset, "stats": 1, "status": status})
                if r.status_code in (401, 403):
                    raise CabinetAuthError("кабинет Kufar: токен не принят (истёк?) — обнови k_jwt в настройках")
                if r.status_code >= 400:
                    raise KufarError(f"кабинет Kufar: HTTP {r.status_code}")
                j = r.json()
                items = None
                for d in _walk(j):
                    for k, v in d.items():
                        if isinstance(v, list) and v and isinstance(v[0], dict) and \
                                any(x in v[0] for x in ("ad_id", "id", "list_id")):
                            items = v
                            break
                    if items:
                        break
                items = items or []
                for it in items:
                    ad_id = it.get("ad_id") or it.get("id") or it.get("list_id")
                    try:
                        ad_id = int(ad_id)
                    except (TypeError, ValueError):
                        continue
                    st = it.get("statistics") if isinstance(it.get("statistics"), dict) else {}

                    def stat(k):
                        try:
                            return int(st[k])
                        except (KeyError, TypeError, ValueError):
                            return None
                    if st:   # verified 15.12.2026: {"view", "phone", "mail", "favorite"}
                        out.append({"ad_id": ad_id, "subject": it.get("subject"), "views": stat("view"),
                                    "phone_views": stat("phone"), "messages": stat("mail"),
                                    "favorites": stat("favorite"), "raw_keys": [],
                                    "category": str(it.get("category") or "")})
                        continue
                    out.append({"ad_id": ad_id, "subject": it.get("subject"),
                                "views": _find_int(it, VIEW_KEYS + ("views_total", "total_views")),
                                "phone_views": _find_int(it, PHONE_KEYS + ("phone_shows", "show_phone", "phone_clicks", "phone_show")),
                                "favorites": _find_int(it, FAV_KEYS + ("favourites", "favorite")),
                                "raw_keys": sorted(_all_keys(it))[:80], "category": str(it.get("category") or "")})
                if len(items) < 100:
                    break
                offset += 100
    return out


def _all_keys(o):
    keys = set()
    for d in _walk(o):
        keys |= set(d.keys())
    return keys


# ---------------- parsing helpers ----------------
def _with_param(url, key, value):
    p = urlsplit(url)
    q = [(k, v) for k, v in parse_qsl(p.query) if k != key] + [(key, value)]
    return urlunsplit((p.scheme, p.netloc, p.path, urlencode(q), p.fragment))


def _next_data(html: str):
    m = NEXT_RE.search(html)
    if not m:
        return None
    try:
        return json.loads(m.group(1))
    except ValueError:
        return None


def _walk(o):
    stack = [o]
    while stack:
        x = stack.pop()
        if isinstance(x, dict):
            yield x
            stack.extend(x.values())
        elif isinstance(x, list):
            stack.extend(x)


def _is_ad_list(v):
    return isinstance(v, list) and v and isinstance(v[0], dict) and "ad_id" in v[0]


def _find_listing(data):
    try:
        direct = data["props"]["initialState"]["listing"]
        if isinstance(direct, dict) and isinstance(direct.get("ads"), list):
            return _parse_listing_obj(direct)
    except (KeyError, TypeError):
        pass
    for d in _walk(data):
        if _is_ad_list(d.get("ads")):
            res = _parse_listing_obj(d)
            if res:
                return res
    return None


def _parse_listing_obj(d: dict):
    ads = d.get("ads")
    if not isinstance(ads, list):
        return None
    nxt = None
    pag = d.get("pagination")
    pages = pag.get("pages") if isinstance(pag, dict) else pag
    if isinstance(pages, list):
        for p in pages:
            if isinstance(p, dict) and p.get("label") == "next" and p.get("token"):
                nxt = p["token"]
    total = d.get("total")
    if total is None:
        total = d.get("count")
    try:
        total = int(total)
    except (TypeError, ValueError):
        total = None
    norm = []
    for i, a in enumerate(ads, 1):
        n = normalize_ad(a)
        if n:
            n["position"] = i
            norm.append(n)
    return {"ads": norm, "next": nxt, "total": total}


def _param(lst, key):
    for p in lst or []:
        if isinstance(p, dict) and p.get("p") == key:
            return p.get("v")
    return None


def normalize_ad(a: dict):
    try:
        ad_id = int(a["ad_id"])
    except (KeyError, TypeError, ValueError):
        return None
    price = a.get("price_byn")
    try:
        price = round(int(price) / 100, 2) if price not in (None, "") else None
    except (TypeError, ValueError):
        price = None
    if price == 0:
        price = None  # «договорная»
    paid = a.get("paid_services") or {}
    paid_list = sorted(k for k, v in paid.items() if v) if isinstance(paid, dict) else []
    name = _param(a.get("account_parameters"), "name")
    if isinstance(name, list):
        name = name[0] if name else None
    image = None
    imgs = a.get("images") or []
    if imgs and isinstance(imgs[0], dict):
        path = imgs[0].get("path")
        if path:
            image = f"https://rms.kufar.by/v1/list_thumbs_2x/{path}"
    fb = a.get("feedback_info") or {}
    try:
        reviews, rating = int(fb.get("count")), float(fb.get("overall_score"))
    except (TypeError, ValueError):
        reviews, rating = None, None
    return {
        "reviews": reviews, "rating": rating,
        "ad_id": ad_id,
        "account_id": str(a.get("account_id") or ""),
        "seller": name,
        "company": bool(a.get("company_ad")),
        "subject": a.get("subject") or "",
        "link": a.get("ad_link") or f"https://www.kufar.by/item/{ad_id}",
        "image": image,
        "price_byn": price,
        "list_time": a.get("list_time"),
        "paid": ",".join(paid_list),
        "body": (a.get("body_short") or a.get("body") or "")[:600],
    }


def _find_ad(data, ad_id):
    for d in _walk(data):
        if str(d.get("ad_id")) == str(ad_id) and ("subject" in d or "list_time" in d):
            return d
    return None


def _find_int(o, keys):
    for d in _walk(o):
        for k in keys:
            v = d.get(k)
            if isinstance(v, bool):
                continue
            if isinstance(v, int):
                return v
            if isinstance(v, str) and v.isdigit():
                return int(v)
    return None
