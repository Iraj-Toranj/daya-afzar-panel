"""منطق فروشگاه: اعتبارسنجی، محاسبه مانده و ثبت تاریخچه. هر تابع یک تراکنش اکسل است."""
import re
from datetime import datetime

import excel_db as xdb


class ValidationError(ValueError):
    pass


class NotFound(Exception):
    pass


V = ValidationError
CURRENCIES = ("تومان", "ریال", "درهم", "افغانی")
LEAP = {1, 5, 9, 13, 17, 22, 26, 30}
KIND = {"فروش": "add", "ویرایش فروش": "edit", "حذف فروش": "del", "ورود کالا": "add", "حذف ورود کالا": "del",
        "کالای جدید": "add", "ویرایش کالا": "edit", "فروشنده جدید": "add", "حذف تاریخچه": "del", "ویرایش فروشنده": "edit", "حذف فروشنده": "del", "کاهش موجودی": "del"}
SALE_L = {"date": "تاریخ", "code": "کد", "price": "مبلغ", "cur": "واحد", "qty": "تعداد", "by": "فروشنده",
          "byPhone": "تلفن فروشنده", "buyer": "خریدار", "phone": "تلفن خریدار"}
ITEM_L = {"name": "نام", "cab": "کمد", "row": "ردیف", "price": "مبلغ پیش‌فرض", "init": "موجودی اولیه", "cur": "واحد پول", "notes": "توضیحات"}

# ---------- تاریخ شمسی (بدون کتابخانه) ----------
def g2j(gy, gm, gd):
    gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
    if gy > 1600:
        jy, gy = 979, gy - 1600
    else:
        jy, gy = 0, gy - 621
    gy2 = gy + 1 if gm > 2 else gy
    days = 365 * gy + (gy2 + 3) // 4 - (gy2 + 99) // 100 + (gy2 + 399) // 400 - 80 + gd + gdm[gm - 1]
    jy += 33 * (days // 12053); days %= 12053
    jy += 4 * (days // 1461); days %= 1461
    if days > 365:
        jy += (days - 1) // 365; days = (days - 1) % 365
    if days < 186:
        return jy, 1 + days // 31, 1 + days % 31
    return jy, 7 + (days - 186) // 30, 1 + (days - 186) % 30


def jlen(y, m):
    return 31 if m <= 6 else 30 if m <= 11 else (30 if y % 33 in LEAP else 29)


def now_ts():
    n = datetime.now()
    jy, jm, jd = g2j(n.year, n.month, n.day)
    return f"{jy}/{jm:02d}/{jd:02d} {n:%H:%M}"


# ---------- اعتبارسنجی ----------
_DIG = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
latin = lambda s: str(s).translate(_DIG)


def text(d, key, label):
    v = d.get(key)
    v = "" if v is None else str(v).strip()
    if not v:
        raise V(f"{label} الزامی است.")
    return v


def phone(d, key, label):
    v = latin(text(d, key, label)).replace(" ", "").replace("-", "")
    if not re.fullmatch(r"0\d{10}", v):
        raise V(f"شماره تماس {label} باید ۱۱ رقم و با ۰ شروع بشه.")
    return v


def jdate(d, key="date"):
    m = re.fullmatch(r"(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})", latin(text(d, key, "تاریخ")))
    if m:
        y, mo, da = map(int, m.groups())
        if 1300 <= y <= 1500 and 1 <= mo <= 12 and 1 <= da <= jlen(y, mo):
            return f"{y}/{mo:02d}/{da:02d}"
    raise V("تاریخ شمسی معتبر نیست (مثل 1405/09/17).")


def number(d, key, label, minimum=0, integer=False):
    try:
        f = float(latin(text(d, key, label)))
    except ValueError:
        raise V(f"{label} باید عدد باشه.")
    if f != f or f in (float("inf"), float("-inf")):
        raise V(f"{label} نامعتبر است.")
    if integer and not f.is_integer():
        raise V(f"{label} باید عدد صحیح باشه.")
    if f < minimum:
        raise V(f"{label} نمی‌تونه کمتر از {minimum} باشه.")
    return int(f) if f.is_integer() else f


def currency(d):
    c = text(d, "cur", "واحد پول")
    if c not in CURRENCIES:
        raise V("واحد پول معتبر نیست.")
    return c


# ---------- کمکی‌های داده ----------
def fmt(n):
    return f"{float(n):,.2f}".rstrip("0").rstrip(".")


def diff(a, b, labels):
    parts = [f"{lb}: {a.get(k) or '—'} ← {b.get(k) or '—'}" for k, lb in labels.items() if str(a.get(k, "")) != str(b.get(k, ""))]
    return " | ".join(parts) or "بدون تغییر"


def _item(data, code):
    return next((i for i in data["stock"] if i["code"] == code), None)


def _cl(data, code):
    it = _item(data, code)
    return f"{code} ({it['name']})" if it and it["name"] else str(code)


def _remaining(data, code, except_sale=None):
    it = _item(data, code)
    if not it:
        return 0
    bought = sum(p["qty"] for p in data["purchases"] if p["code"] == code and not p.get("initial", 0))
    sold = sum(s["qty"] for s in data["sales"] if s["code"] == code and s["id"] != except_sale)
    return it["init"] + bought - sold - it.get("removed", 0)


def _next_id(rows):
    return max((r["id"] for r in rows), default=0) + 1


def _log(tx, type_, code, text_, detail="", who=""):
    h = tx.data["history"]
    h.append({"id": _next_id(h), "ts": now_ts(), "type": type_, "code": code, "text": text_, "detail": detail, "who": who})
    tx.touch("history")


def _existing_code(data, d):
    code = number(d, "code", "کد کالا", 1, True)
    if not _item(data, code):
        raise V("کالایی با این کد وجود نداره.")
    return code


def _clean_sale(data, d):
    s = {"date": jdate(d), "code": _existing_code(data, d), "price": number(d, "price", "مبلغ"), "cur": currency(d),
         "qty": number(d, "qty", "تعداد", 1, True), "by": text(d, "by", "نام فروشنده"),
         "byPhone": phone(d, "byPhone", "فروشنده"), "buyer": text(d, "buyer", "نام خریدار"), "phone": phone(d, "phone", "خریدار")}
    if not any(v["name"] == s["by"] for v in data["salers"]):
        raise V("این فروشنده ثبت نشده؛ اول از تب فروشندگان اضافه‌اش کن.")
    return s


# ---------- عملیات ----------
def get_all():
    data = xdb.read_all()
    for e in data["history"]:
        e["kind"] = KIND.get(e["type"], "edit")
    return data


def add_sale(d):
    with xdb.transaction() as tx:
        s = _clean_sale(tx.data, d)
        left = _remaining(tx.data, s["code"])
        if s["qty"] > left:
            raise V(f"موجودی کافی نیست؛ فقط {left} عدد مانده.")
        s["id"] = _next_id(tx.data["sales"])
        tx.data["sales"].append(s)
        _log(tx, "فروش", s["code"], f"فروش {s['qty']} عدد کالای {_cl(tx.data, s['code'])} به {s['buyer']} — {fmt(s['price'] * s['qty'])} {s['cur']}", "", s["by"])
        tx.touch("sales")


def update_sale(sale_id, d):
    with xdb.transaction() as tx:
        old = next((x for x in tx.data["sales"] if x["id"] == sale_id), None)
        if not old:
            raise NotFound("این فروش پیدا نشد.")
        s = _clean_sale(tx.data, d)
        left = _remaining(tx.data, s["code"], except_sale=sale_id)
        if s["qty"] > left:
            raise V(f"موجودی کافی نیست؛ فقط {left} عدد مانده.")
        s["id"] = sale_id
        tx.data["sales"] = [s if x["id"] == sale_id else x for x in tx.data["sales"]]
        _log(tx, "ویرایش فروش", s["code"], f"ویرایش فروش کالای {_cl(tx.data, s['code'])} ({s['buyer']})", diff(old, s, SALE_L))
        tx.touch("sales")


def delete_sale(sale_id):
    with xdb.transaction() as tx:
        old = next((x for x in tx.data["sales"] if x["id"] == sale_id), None)
        if not old:
            raise NotFound("این فروش پیدا نشد.")
        tx.data["sales"] = [x for x in tx.data["sales"] if x["id"] != sale_id]
        _log(tx, "حذف فروش", old["code"], f"حذف فروش {old['qty']} عدد کالای {_cl(tx.data, old['code'])} ({old['buyer'] or '—'})",
             f"{fmt(old['price'] * old['qty'])} {old['cur']} — تاریخ {old['date'] or '—'}")
        tx.touch("sales")


def add_purchase(d):
    with xdb.transaction() as tx:
        p = {"date": jdate(d), "code": _existing_code(tx.data, d), "price": number(d, "price", "مبلغ خرید"), "cur": currency(d),
             "qty": number(d, "qty", "تعداد", 1, True), "supplier": text(d, "supplier", "نام واسطه"),
             "supplierPhone": phone(d, "supplierPhone", "واسطه")}
        p["id"] = _next_id(tx.data["purchases"])
        tx.data["purchases"].append(p)
        _log(tx, "ورود کالا", p["code"], f"ورود {p['qty']} عدد کالای {_cl(tx.data, p['code'])} از {p['supplier']} — {fmt(p['price'] * p['qty'])} {p['cur']}")
        tx.touch("purchases")


def delete_purchase(pid):
    with xdb.transaction() as tx:
        old = next((x for x in tx.data["purchases"] if x["id"] == pid), None)
        if not old:
            raise NotFound("این ورود کالا پیدا نشد.")
        if _remaining(tx.data, old["code"]) - old["qty"] < 0:
            raise V("حذف ممکن نیست؛ مانده این کالا منفی می‌شه.")
        tx.data["purchases"] = [x for x in tx.data["purchases"] if x["id"] != pid]
        _log(tx, "حذف ورود کالا", old["code"], f"حذف ورود {old['qty']} عدد کالای {_cl(tx.data, old['code'])} از {old['supplier']}")
        tx.touch("purchases")


def _clean_item(d):
    optional_num = lambda key: number(d, key, key, 0, True) if str(d.get(key, "")).strip() else ""
    return {"code": number(d, "code", "کد", 1, True), "name": text(d, "name", "نام کالا"), "cab": optional_num("cab"),
            "row": optional_num("row"), "price": number(d, "price", "مبلغ"),
            "init": number(d, "init", "تعداد", 0, True), "cur": currency(d), "notes": str(d.get("notes", "")).strip()}


def add_item(d):
    with xdb.transaction() as tx:
        i = _clean_item(d)
        if _item(tx.data, i["code"]):
            raise V("این کد قبلاً ثبت شده.")
        tx.data["stock"].append(i)
        _log(tx, "کالای جدید", i["code"], f"کالای جدید {i['code']} — {i['name']} (کمد {i['cab']}، ردیف {i['row']}، موجودی اولیه {i['init']})")
        tx.touch("stock")


def update_item(code, d):
    with xdb.transaction() as tx:
        old = _item(tx.data, code)
        if not old:
            raise NotFound("این کالا پیدا نشد.")
        i = _clean_item({**d, "code": code})
        i["removed"] = old.get("removed", 0)
        tx.data["stock"] = [i if x["code"] == code else x for x in tx.data["stock"]]
        _log(tx, "ویرایش کالا", code, f"ویرایش کالای {_cl(tx.data, code)}", diff(old, i, ITEM_L))
        tx.touch("stock")


def add_saler(d):
    with xdb.transaction() as tx:
        v = {"name": text(d, "name", "نام فروشنده"), "phone": phone(d, "phone", "فروشنده"), "notes": str(d.get("notes", "")).strip()}
        if any(x["name"] == v["name"] for x in tx.data["salers"]):
            raise V("این فروشنده قبلاً ثبت شده.")
        tx.data["salers"].append(v)
        _log(tx, "فروشنده جدید", "", f"فروشنده جدید: {v['name']}")
        tx.touch("salers")


def update_saler(old_name, d):
    with xdb.transaction() as tx:
        old = next((x for x in tx.data["salers"] if x["name"] == old_name), None)
        if not old: raise NotFound("فروشنده پیدا نشد.")
        v = {"name": text(d, "name", "نام فروشنده"), "phone": phone(d, "phone", "فروشنده"), "notes": str(d.get("notes", "")).strip()}
        if v["name"] != old_name and any(x["name"] == v["name"] for x in tx.data["salers"]): raise V("این نام فروشنده قبلاً ثبت شده.")
        tx.data["salers"] = [v if x["name"] == old_name else x for x in tx.data["salers"]]
        _log(tx, "ویرایش فروشنده", "", f"ویرایش فروشنده {old_name}", diff(old, v, {"name":"نام", "phone":"تلفن", "notes":"توضیحات"}))
        tx.touch("salers")


def delete_saler(name):
    with xdb.transaction() as tx:
        old = next((x for x in tx.data["salers"] if x["name"] == name), None)
        if not old: raise NotFound("فروشنده پیدا نشد.")
        tx.data["salers"] = [x for x in tx.data["salers"] if x["name"] != name]
        _log(tx, "حذف فروشنده", "", f"حذف فروشنده {name}")
        tx.touch("salers")


def delete_history(entry_id):
    with xdb.transaction() as tx:
        if not any(x["id"] == entry_id for x in tx.data["history"]): raise NotFound("رویداد پیدا نشد.")
        tx.data["history"] = [x for x in tx.data["history"] if x["id"] != entry_id]
        # حذف تاریخچه را در تاریخچه ثبت نمی‌کنیم تا حذف دوباره قابل مشاهده نباشد.
        tx.touch("history")


def reduce_stock(code, qty):
    with xdb.transaction() as tx:
        it = _item(tx.data, code)
        if not it: raise NotFound("کالا پیدا نشد.")
        qty = int(qty)
        if qty < 1: raise V("تعداد باید حداقل ۱ باشد.")
        left = _remaining(tx.data, code)
        if qty > left: raise V(f"موجودی کافی نیست؛ فقط {left} عدد موجود است.")
        it["removed"] = it.get("removed", 0) + qty
        _log(tx, "کاهش موجودی", code, f"کاهش دستی {qty} عدد از {_cl(tx.data, code)}")
        tx.touch("stock")


def add_item_with_purchase(d):
    with xdb.transaction() as tx:
        i = _clean_item(d)
        if _item(tx.data, i["code"]): raise V("این کد قبلاً ثبت شده.")
        supplier = text(d, "supplier", "نام فروشنده")
        initial_qty = i["init"]
        p = {"id": _next_id(tx.data["purchases"]), "date": jdate(d), "code": i["code"], "price": i["price"],
             "cur": i["cur"], "qty": initial_qty, "supplier": supplier, "supplierPhone": phone(d, "supplierPhone", "فروشنده"),
             "cab": i["cab"], "row": i["row"], "notes": i["notes"], "initial": 1}
        tx.data["stock"].append(i); tx.data["purchases"].append(p)
        _log(tx, "کالای جدید", i["code"], f"افزودن کالا {i['name']} با موجودی {initial_qty} از {supplier}", i["notes"])
        tx.touch("stock", "purchases")
