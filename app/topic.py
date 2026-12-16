"""Is an ad about Ruslan's field? Kufar's text search also returns furniture assembly, auto electricians etc."""
import re

DEFAULT_INCLUDE = ("компьют, комп , пк, ноут, макбук, macbook, imac, mac , windows, виндов, виндоус, linux, ос , "
                   "драйвер, программ, софт, установка по, настройка по, 1с, эцп, office, вирус, термопаст, видеокарт, материнск, комплектующ, ssd, "
                   "сисадмин, системн, админ, сервер, devops, it , it-, сет, интернет, роутер, модем, wi-fi, wifi, "
                   "вай фай, вайфай, оптоволок, принтер, мфу, сканер, оргтехн, кассов, касс , видеонаблюд, камер, "
                   "видеодомофон, кабел, операцион, монитор, телевиз, тв , smart tv, телемастер, телефон, смартфон, планшет, iphone, "
                   "apple, xiaomi, техник, электрон")
DEFAULT_EXCLUDE = ("мебел, перетяжк, двер, кухн, сборщик, муж на час, автоэлектр, авто , автомобил, сто , geely, "
                   "belgee, dongfeng, hyundai, русификац, тормоз, колес, развал, сажев, магнитол, грузчик, уборк, "
                   "электромонтаж, электрик, проектор")

_norm_re = re.compile(r"[^0-9a-zа-яё+\-]+")


def _norm(text: str) -> str:
    t = (text or "").lower().replace("ё", "е").replace("wi fi", "wi-fi")
    return " " + _norm_re.sub(" ", t).strip() + " "


def stems(setting: str):
    out = []
    for item in (setting or "").replace("\n", ",").split(","):
        item = item.lstrip().lower().replace("ё", "е")
        if item.strip():
            out.append(" " + item.rstrip() + (" " if item.endswith(" ") else ""))
    return out


def _hit(text, st):
    # a stem matches at the start of a word; a trailing space in the stem means «the whole word»
    return any(s in text for s in st)


def relevant(subject: str, body: str, include, exclude) -> int:
    if not include:
        return 1
    s = _norm(subject)
    if _hit(s, exclude):
        return 0
    if _hit(s, include):
        return 1
    return int(bool(body) and _hit(_norm(body), include))
