"""لایه ذخیره‌سازی: فقط خواندن و نوشتن فایل اکسل. هیچ منطق فروشگاهی اینجا نیست."""
import os
import shutil
import threading
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

from openpyxl import Workbook, load_workbook

BASE = Path(__file__).parent
FILE = BASE / "inventory.xlsx"
BACKUP_DIR = BASE / "backups"
KEEP_BACKUPS = 30

# نام داخلی جدول: (نام شیت در اکسل، [(کلید داخلی، عنوان ستون)])
TABLES = {
    "stock": ("کالاها", [("code", "کد"), ("name", "نام کالا"), ("cab", "کمد"), ("row", "ردیف"),
                         ("price", "مبلغ پیش‌فرض"), ("init", "موجودی اولیه"), ("cur", "واحد پول"), ("notes", "توضیحات"), ("removed", "کاهش دستی")]),
    "sales": ("فروش", [("id", "شناسه"), ("date", "تاریخ"), ("code", "کد"), ("price", "مبلغ"), ("cur", "واحد پول"),
                       ("qty", "تعداد"), ("by", "فروشنده"), ("byPhone", "تلفن فروشنده"),
                       ("buyer", "خریدار"), ("phone", "تلفن خریدار")]),
    "purchases": ("ورود کالا", [("id", "شناسه"), ("date", "تاریخ"), ("code", "کد"), ("price", "مبلغ"), ("cur", "واحد پول"),
                                ("qty", "تعداد"), ("supplier", "واسطه"), ("supplierPhone", "تلفن واسطه"), ("cab", "کمد"), ("row", "ردیف"), ("notes", "توضیحات"), ("initial", "ورود اولیه")]),
    "salers": ("فروشندگان", [("name", "نام"), ("phone", "تلفن"), ("notes", "توضیحات")]),
    "history": ("تاریخچه", [("id", "شناسه"), ("ts", "زمان"), ("type", "نوع"), ("code", "کد"),
                            ("text", "شرح"), ("detail", "تغییرات"), ("who", "ثبت‌کننده")]),
}
INT_KEYS = {"id", "code", "qty", "cab", "row", "init", "initial", "removed"}
TEXT_KEYS = {"date", "ts", "phone", "byPhone", "supplierPhone"}   # همیشه متن (که صفر اول تلفن نیفته)
PHONE_KEYS = {"phone", "byPhone", "supplierPhone"}

lock = threading.RLock()


class FileLockedError(Exception):
    """فایل اکسل توسط برنامه دیگری (مثلاً خود اکسل) باز است."""


class StructureError(Exception):
    """ساختار فایل اکسل با چیزی که برنامه انتظار دارد نمی‌خواند."""


def _style(ws, headers):
    from openpyxl.styles import Font
    for c in ws[1]:
        c.font = Font(bold=True)
    for i in range(1, len(headers) + 1):
        ws.column_dimensions[chr(64 + i)].width = 20
    ws.sheet_view.rightToLeft = True
    ws.freeze_panes = "A2"


def _make_sheet(wb, sheet, cols):
    ws = wb.create_sheet(sheet)
    headers = [h for _, h in cols]
    ws.append(headers)
    _style(ws, headers)


def _save(wb):
    tmp = FILE.with_name("inventory.tmp.xlsx")
    wb.save(tmp)
    try:
        os.replace(tmp, FILE)          # جایگزینی اتمیک: یا کامل ذخیره می‌شه یا اصلاً
    except PermissionError:
        tmp.unlink(missing_ok=True)
        raise FileLockedError("فایل inventory.xlsx باز است؛ ببندش و دوباره امتحان کن.")


def _open():
    if not FILE.exists():
        wb = Workbook()
        wb.remove(wb.active)
        for sheet, cols in TABLES.values():
            _make_sheet(wb, sheet, cols)
        _save(wb)
        return wb
    wb = load_workbook(FILE)
    changed = False
    for sheet, cols in TABLES.values():
        if sheet not in wb.sheetnames:
            _make_sheet(wb, sheet, cols); changed = True
            continue
        ws = wb[sheet]
        have = [c.value for c in ws[1]]
        expected = [h for _, h in cols]
        if have != expected[:len(have)]:
            raise StructureError(f"ساختار شیت «{sheet}» توی inventory.xlsx با برنامه نمی‌خونه؛ قبل از اجرا از فایل بکاپ بگیر.")
        if len(have) < len(expected):
            for title in expected[len(have):]:
                ws.cell(row=1, column=ws.max_column + 1, value=title)
            _style(ws, expected); changed = True
    if changed:
        _save(wb)
    return wb


def _coerce(key, v):
    if key == "code" and v in (None, ""):
        return ""                      # رویدادهایی مثل «فروشنده جدید» کد کالا ندارن
    if key in INT_KEYS:
        try:
            return int(float(v))
        except (TypeError, ValueError):
            return 0
    if key == "price":
        try:
            f = float(v)
        except (TypeError, ValueError):
            return 0
        return int(f) if f.is_integer() else f
    if v is None:
        return ""
    if key in PHONE_KEYS and isinstance(v, (int, float)):
        return str(int(v)).zfill(11)    # اکسل اگه تلفن رو عدد کرده باشه، صفر اول برمی‌گرده
    return str(v)


def _read(ws, cols):
    rows = []
    for r in ws.iter_rows(min_row=2, values_only=True):
        r = list(r) + [None] * len(cols)
        if all(v is None or v == "" for v in r[:len(cols)]):
            continue
        rows.append({k: _coerce(k, v) for (k, _), v in zip(cols, r)})
    return rows


def _write(ws, cols, rows):
    if ws.max_row >= 2:
        ws.delete_rows(2, ws.max_row)
    for row in rows:
        ws.append([row.get(k, "") for k, _ in cols])
    for r in ws.iter_rows(min_row=2):
        for cell, (k, _) in zip(r, cols):
            if k in TEXT_KEYS:
                cell.number_format = "@"


def _backup():
    """یک بکاپ در روز (حالتِ فایل قبل از اولین تغییرِ آن روز) و نگه داشتن ۳۰ تای آخر."""
    if not FILE.exists():
        return
    BACKUP_DIR.mkdir(exist_ok=True)
    dst = BACKUP_DIR / f"inventory_{datetime.now():%Y%m%d}.xlsx"
    if not dst.exists():
        shutil.copy2(FILE, dst)
    for old in sorted(BACKUP_DIR.glob("inventory_*.xlsx"))[:-KEEP_BACKUPS]:
        old.unlink(missing_ok=True)


def read_all():
    with lock:
        wb = _open()
        return {name: _read(wb[sheet], cols) for name, (sheet, cols) in TABLES.items()}


class Tx:
    def __init__(self, wb):
        self.wb = wb
        self.data = {name: _read(wb[sheet], cols) for name, (sheet, cols) in TABLES.items()}
        self.touched = set()

    def touch(self, *names):
        self.touched.update(names)


@contextmanager
def transaction():
    """همه تغییرات داخل with، با هم و فقط اگر خطایی نباشه ذخیره می‌شن."""
    with lock:
        tx = Tx(_open())
        yield tx
        if tx.touched:
            for name in tx.touched:
                sheet, cols = TABLES[name]
                _write(tx.wb[sheet], cols, tx.data[name])
            _backup()
            _save(tx.wb)
