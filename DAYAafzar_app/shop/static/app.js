/* ===== ارتباط با بک‌اند (Flask) =====
   همه داده‌ها و تاریخچه روی سرور و داخل فایل اکسل ذخیره می‌شن. */
async function call(method, url, body) {
  let res;
  try {
    res = await fetch("/api" + url, {method, headers: {"Content-Type": "application/json"}, body: body === undefined ? undefined : JSON.stringify(body)});
  } catch { throw new Error("ارتباط با سرور برقرار نیست؛ مطمئن شو برنامه (app.py) در حال اجراست."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "خطای ناشناخته از سرور");
  return data;
}
const api = {
  getAll: () => call("GET", "/all"),
  addSale: s => call("POST", "/sales", s), updateSale: s => call("PUT", `/sales/${s.id}`, s), deleteSale: id => call("DELETE", `/sales/${id}`),
  addPurchase: p => call("POST", "/purchases", p), deletePurchase: id => call("DELETE", `/purchases/${id}`),
  addItem: i => call("POST", "/items", i), addItemWithPurchase: i => call("POST", "/items/with-purchase", i), updateItem: i => call("PUT", `/items/${i.code}`, i), addSaler: v => call("POST", "/salers", v), updateSaler: (name,v) => call("PUT", `/salers/${encodeURIComponent(name)}`, v), deleteSaler: name => call("DELETE", `/salers/${encodeURIComponent(name)}`), deleteHistory: id => call("DELETE", `/history/${id}`), reduceStock: (code,qty) => call("POST", `/stock/${code}/reduce`, {qty}),
};
// اجرای یک درخواست؛ اگه سرور خطا داد، پیامش رو توی همون فرم نشون می‌ده
async function run(msgId, fn) {
  try { await fn(); return true; }
  catch (e) { msgId ? say(msgId, e.message, false) : alert(e.message); return false; }
}
const TYPES = ["فروش", "ویرایش فروش", "حذف فروش", "ورود کالا", "حذف ورود کالا", "کالای جدید", "ویرایش کالا", "فروشنده جدید", "حذف تاریخچه", "ویرایش فروشنده", "حذف فروشنده", "کاهش موجودی"];

/* ===== کمکی‌ها ===== */
const $ = id => document.getElementById(id);
const h = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
const latin = t => String(t).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d)).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
const toFa = t => String(t).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[d]);
const fmt = n => Number(n).toLocaleString("fa-IR", {maximumFractionDigits: 2});
const wordsFa = n => { n = Math.floor(Math.abs(Number(n)||0)); if (!n) return "صفر"; const u=["","یک","دو","سه","چهار","پنج","شش","هفت","هشت","نه"], teen=["ده","یازده","دوازده","سیزده","چهارده","پانزده","شانزده","هفده","هجده","نوزده"], ten=["","","بیست","سی","چهل","پنجاه","شصت","هفتاد","هشتاد","نود"], hun=["","یکصد","دویست","سیصد","چهارصد","پانصد","ششصد","هفتصد","هشتصد","نهصد"], scales=["","هزار","میلیون","میلیارد","تریلیون"]; const under=x=>{let a=[]; if(x>=100){a.push(hun[Math.floor(x/100)]);x%=100;} if(x>=10&&x<20)a.push(teen[x-10]); else {if(x>=20){a.push(ten[Math.floor(x/10)]);x%=10;}if(x)a.push(u[x]);} return a.join(" و ");}; let out=[],i=0; while(n){let part=n%1000;if(part)out.unshift(under(part)+(scales[i]?" "+scales[i]:""));n=Math.floor(n/1000);i++;}return out.join(" و "); };
const moneyWords = (n, cur="تومان") => wordsFa(n) + " " + cur;
const fmtDate = d => d ? toFa(d) : "—";
const numOf = id => Number(latin($(id).value).replace(/[,٬،\s]/g, ""));
const pad = n => String(n).padStart(2, "0");
const cell = c => c instanceof HTMLTableCellElement ? c : h("td", {}, c);
const rowOf = cs => h("tr", {}, ...cs.map(cell));
const emptyRow = (tb, n, t) => tb.appendChild(h("tr", {}, h("td", {colSpan: n, className: "empty"}, t)));
const mini = (t, fn, cls = "") => h("button", {className: "mini " + cls, type: "button", textContent: t, onclick: fn});
function say(id, text, ok) { const e = $(id); e.textContent = text; e.className = "hint " + (ok ? "ok" : "bad"); }

let stock = [], sales = [], salers = [], purchases = [], history = [];
let editSaleId = null, editItemCode = null, editSalerName = null, sortKey = "code", sortDir = 1, openCust = null;
async function reload() {
  ({stock, sales, salers, purchases, history} = await api.getAll());
  renderAll();
}

/* ===== تاریخ شمسی و تلفن ===== */
const LEAP = [1, 5, 9, 13, 17, 22, 26, 30];
const jLen = (y, m) => m <= 6 ? 31 : m <= 11 ? 30 : LEAP.includes(y % 33) ? 30 : 29;
const MONTHS = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];
const today = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn",
    {year: "numeric", month: "2-digit", day: "2-digit"}).formatToParts(new Date()).map(x => [x.type, x.value]));
  return `${p.year || p.relatedYear}/${p.month}/${p.day}`;
};
function normDate(v) {
  const m = latin(v.trim()).match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (y < 1300 || y > 1500 || mo < 1 || mo > 12 || d < 1 || d > jLen(y, mo)) return null;
  return `${y}/${pad(mo)}/${pad(d)}`;
}
const normPhone = v => { const t = latin(v).replace(/[\s\-]/g, ""); return /^0\d{10}$/.test(t) ? t : null; };
const PHONE_ERR = "شماره تماس باید ۱۱ رقم و با ۰ شروع بشه (مثل 09123456789).";

/* ===== موجودی = اولیه + ورودی‌ها − فروش‌ها ===== */
const nameOf = c => (stock.find(i => i.code === c) || {}).name || "";
const soldOf = code => sales.filter(s => s.code === code).reduce((a, s) => a + s.qty, 0);
const inOf = code => purchases.filter(p => p.code === code && !p.initial).reduce((a, p) => a + p.qty, 0);
function remaining(code, except = null) {
  const it = stock.find(i => i.code === code);
  return it ? it.init + inOf(code) - sales.filter(s => s.code === code && s.id !== except).reduce((a, s) => a + s.qty, 0) - (it.removed || 0) : 0;
}

/* ===== تقویم شمسی (برای هر فیلد تاریخ) ===== */
function initCal(btnId, inpId, boxId, onPick) {
  const inp = $(inpId), box = $(boxId); let cy = 0, cm = 0, anchor = null;
  const firstWd = (y, m) => {   // روز هفته (۰=یکشنبه) اولِ ماه
    let [a, b, wd] = [anchor.y, anchor.m, anchor.wd];
    while (a * 12 + b < y * 12 + m) { wd = (wd + jLen(a, b)) % 7; if (++b > 12) { b = 1; a++; } }
    while (a * 12 + b > y * 12 + m) { if (--b < 1) { b = 12; a--; } wd = ((wd - jLen(a, b)) % 7 + 7) % 7; }
    return wd;
  };
  function render() {
    const sel = normDate(inp.value), td = today();
    const nav = (t, d) => h("button", {type: "button", textContent: t, onclick: () => { cm += d; if (cm > 12) { cm = 1; cy++; } if (cm < 1) { cm = 12; cy--; } render(); }});
    const grid = h("div", {className: "calgrid"}, ...["ش", "ی", "د", "س", "چ", "پ", "ج"].map(d => h("span", {}, d)));
    for (let i = 0; i < (firstWd(cy, cm) + 1) % 7; i++) grid.append(h("span"));
    for (let d = 1; d <= jLen(cy, cm); d++) {
      const v = `${cy}/${pad(cm)}/${pad(d)}`;
      grid.append(h("button", {type: "button", textContent: toFa(d), className: (v === sel ? "sel " : "") + (v === td ? "tod" : ""),
        onclick: () => { inp.value = v; inp.classList.remove("invalid"); box.hidden = true; onPick && onPick(); }}));
    }
    box.replaceChildren(h("div", {className: "calhead"}, nav("›", -1), h("b", {}, `${MONTHS[cm - 1]} ${toFa(cy)}`), nav("‹", 1)), grid);
  }
  $(btnId).addEventListener("click", () => {
    if (!box.hidden) { box.hidden = true; return; }
    const t = today().split("/").map(Number);
    anchor = {y: t[0], m: t[1], wd: ((new Date().getDay() - (t[2] - 1)) % 7 + 7) % 7};
    [cy, cm] = (normDate(inp.value) || today()).split("/").map(Number); render(); box.hidden = false;
  });
  document.addEventListener("click", e => { if (!box.hidden && !box.contains(e.target) && e.target.id !== btnId) box.hidden = true; });
  inp.addEventListener("blur", () => { const n = normDate(inp.value); if (n) inp.value = n; });
}

/* ===== نمایش: موجودی ===== */
function leftCell(left, init) {
  const fill = h("i"); fill.style.width = (init > 0 ? Math.max(0, Math.min(100, left / init * 100)) : 0) + "%";
  const cls = left < 0 ? " neg" : left <= 2 ? " low" : "";
  return h("td", {}, h("div", {className: "left" + cls}, h("b", {}, left), h("div", {className: "bar"}, fill)));
}
function renderStats() {
  const l = stock.map(i => remaining(i.code));
  const t = [["تعداد کالا", stock.length, ""], ["جمع مانده", l.reduce((a, n) => a + n, 0), ""],
    ["کم‌موجودی (۲ یا کمتر)", l.filter(n => n >= 0 && n <= 2).length, "warn"], ["مانده منفی", l.filter(n => n < 0).length, "bad"]];
  $("stats").replaceChildren(...t.map(([a, v, c]) => h("div", {className: "stat " + c}, h("span", {}, a), h("b", {}, fmt(v)))));
}
function renderStock() {
  renderStats();
  const q = latin($("search").value.trim());
  const val = (i, k) => k === "sold" ? soldOf(i.code) : k === "in" ? inOf(i.code) : k === "left" ? remaining(i.code) : i[k];
  const cmp = (a, b) => { const x = val(a, sortKey), y = val(b, sortKey); return (typeof x === "string" ? x.localeCompare(y, "fa") : x - y) * sortDir; };
  const list = stock.filter(i => !q || [i.name, i.code, i.cab, i.row].join(" ").includes(q)).sort(cmp);
  document.querySelectorAll("#tab-stock th[data-k]").forEach(t => t.dataset.dir = t.dataset.k === sortKey ? (sortDir > 0 ? "▲" : "▼") : "");
  const tb = $("stock-rows"); tb.replaceChildren();
  if (!list.length) return emptyRow(tb, 16, "کالایی پیدا نشد.");
  list.forEach(i => { const p=purchases.filter(x=>x.code===i.code).slice(-1)[0]; tb.appendChild(rowOf([h("td", {}, h("span", {className: "code"}, i.code)), i.name || "—", i.cab || "—", i.row || "—", `${fmt(i.price)} ${i.cur || ""}`, i.init, i.removed || 0, inOf(i.code),
    soldOf(i.code), leftCell(remaining(i.code), i.init), i.cur || p?.cur || "—", p?.supplier || "—", p?.supplierPhone || "—", fmtDate(p?.date), i.notes || p?.notes || "—", h("td", {className:"acts"}, mini("ویرایش", () => startEditItem(i.code)), mini("کاهش موجودی", () => reduceStockPrompt(i.code), "danger"))])); });
}

/* ===== نمایش: فروش‌ها، مشتریان، ورودها، تاریخچه، فروشندگان ===== */
function renderSales() {
  const q = latin($("sales-search").value.trim());
  const list = [...sales].reverse().filter(s => !q || [s.date, s.code, nameOf(s.code), s.buyer, s.phone, s.by].join(" ").includes(q));
  const tb = $("sales-rows"); tb.replaceChildren();
  if (!list.length) return emptyRow(tb, 11, "فروشی پیدا نشد.");
  list.forEach(s => tb.appendChild(rowOf([fmtDate(s.date), s.code, nameOf(s.code) || "—", `${fmt(s.price)} ${s.cur}`, s.qty, `${fmt(s.price * s.qty)} ${s.cur}`,
    s.by || "—", s.byPhone || "—", s.buyer || "—", s.phone || "—",
    h("td", {className: "acts"}, mini("ویرایش", () => startEditSale(s.id)), mini("فاکتور", () => printInvoice(s)), mini("حذف", () => delSale(s.id), "danger"))])));
}
function customers() {   // گروه‌بندی فروش‌ها بر اساس شماره تماس
  const m = new Map();
  sales.forEach(s => {
    if (!s.phone && !s.buyer) return;
    const k = s.phone || "n:" + s.buyer, c = m.get(k) || {key: k, phone: s.phone, names: new Set(), name: "", list: [], tot: {}, last: ""};
    c.names.add(s.buyer); c.name = s.buyer || c.name; c.list.push(s);
    c.tot[s.cur] = (c.tot[s.cur] || 0) + s.price * s.qty; if (s.date > c.last) c.last = s.date; m.set(k, c);
  });
  return [...m.values()];
}
const totText = t => Object.entries(t).map(([c, v]) => `${fmt(v)} ${c}`).join(" + ");
function renderCustomers() {
  const q = latin($("cust-search").value.trim()), sort = $("cust-sort").value;
  const list = customers().filter(c => !q || [c.name, c.phone].join(" ").includes(q)).sort((a, b) =>
    sort === "count" ? b.list.length - a.list.length : sort === "sum" ? (b.tot["تومان"] || 0) - (a.tot["تومان"] || 0)
    : sort === "name" ? a.name.localeCompare(b.name, "fa") : b.last.localeCompare(a.last));
  const tb = $("cust-rows"); tb.replaceChildren();
  if (!list.length) return emptyRow(tb, 7, "هنوز مشتری‌ای ثبت نشده.");
  list.forEach(c => {
    const names = [...c.names].filter(Boolean), th = t => h("th", {}, t);
    tb.appendChild(rowOf([h("td", {}, c.name || "—", names.length > 1 ? h("small", {className: "warnnote", title: names.join("، ")}, " (چند نام)") : ""),
      c.phone || "—", c.list.length, c.list.reduce((a, s) => a + s.qty, 0), totText(c.tot), fmtDate(c.last),
      h("td", {className: "acts"}, mini(openCust === c.key ? "بستن" : "جزئیات", () => { openCust = openCust === c.key ? null : c.key; renderCustomers(); }),
        mini("خرید جدید", () => startSaleFor(c)))]));
    if (openCust === c.key) tb.appendChild(h("tr", {className: "subrow"}, h("td", {colSpan: 7}, h("table", {},
      h("thead", {}, h("tr", {}, ...["تاریخ", "کد", "نام کالا", "تعداد", "مبلغ واحد", "جمع", "فروشنده"].map(th))),
      h("tbody", {}, ...[...c.list].reverse().map(s => rowOf([fmtDate(s.date), s.code, nameOf(s.code) || "—", s.qty, `${fmt(s.price)} ${s.cur}`, `${fmt(s.price * s.qty)} ${s.cur}`, s.by || "—"])))))));
  });
}
function renderPurchases() {
  const tb = $("pur-rows"); tb.replaceChildren();
  if (!purchases.length) emptyRow(tb, 9, "هنوز ورودی ثبت نشده.");
  [...purchases].reverse().forEach(p => tb.appendChild(rowOf([fmtDate(p.date), p.code, nameOf(p.code) || "—", p.qty, `${fmt(p.price)} ${p.cur}`, `${fmt(p.price * p.qty)} ${p.cur}`,
    p.supplier, p.supplierPhone, h("td", {}, mini("حذف", () => delPurchase(p.id), "danger"))])));
}
function renderHistory() {
  const q = latin($("h-search").value.trim()), t = $("h-type").value;
  const list = [...history].reverse().filter(e => (!t || e.type === t) && (!q || [e.code, e.text, e.detail].join(" ").includes(q)));
  const tb = $("hist-rows"); tb.replaceChildren();
  if (!list.length) return emptyRow(tb, 7, "رویدادی ثبت نشده.");
  list.forEach(e => tb.appendChild(rowOf([toFa(e.ts), h("td", {}, h("span", {className: "badge " + e.kind}, e.type)), e.code || "—",
    h("td", {className: "wrap"}, toFa(e.text)), h("td", {className: "wrap"}, toFa(e.detail || "—")), e.who || "—", h("td", {}, mini("حذف", () => delHistory(e.id), "danger"))])));
}
function renderSalers() {
  const tb = $("salers-rows"); tb.replaceChildren();
  salers.forEach(v => tb.appendChild(rowOf([v.name, v.phone || "—", v.notes || "—", h("td", {className:"acts"}, mini("ویرایش", () => editSaler(v.name)), mini("حذف", () => delSaler(v.name), "danger"))])));
}

/* ===== فرم‌ها: لیست‌های انتخابی ===== */
function renderForms() {
  const codes = () => [new Option("انتخاب کد", ""), ...stock.map(i => new Option(i.name ? `${i.code} — ${i.name}` : i.code, i.code))];
  const c = $("s-code").value, by = $("s-by").value, supplier = $("i-supplier").value;
  $("s-code").replaceChildren(...codes());
  $("s-by").replaceChildren(new Option("انتخاب فروشنده", ""), ...salers.map(v => new Option(v.name, v.name)));
  $("i-supplier").replaceChildren(new Option("انتخاب فروشنده", ""), ...salers.map(v => new Option(v.name, v.name)));
  $("s-code").value = c; $("s-by").value = by; $("i-supplier").value = supplier;
  const dl = (id, arr, k) => $(id).replaceChildren(...[...new Set(arr.map(x => x[k]).filter(Boolean))].map(v => h("option", {value: v})));
  dl("dl-names", sales, "buyer"); dl("dl-phones", sales, "phone");
  updateSaleInfo(false);
}

function updateSaleInfo(resetPrice) {
  const code = Number($("s-code").value), it = stock.find(i => i.code === code);
  if (!it) { ["s-name", "s-init", "s-in", "s-sold", "s-left"].forEach(id => $(id).value = ""); $("s-info").textContent = ""; }
  else {
    $("s-name").value = it.name; $("s-init").value = it.init; $("s-in").value = inOf(code); $("s-sold").value = soldOf(code); $("s-left").value = remaining(code);
    if (resetPrice) $("s-price").value = it.price;
    $("s-info").textContent = `کمد ${it.cab}، ردیف ${it.row}`;
  }
  updateTotal();
}
const updateTotal = () => { const total=(numOf("s-price") || 0) * (numOf("s-qty") || 0); $("s-total").textContent = fmt(total) + " " + $("s-cur").value; const w=$("s-price-words"); if(w)w.textContent=moneyWords(numOf("s-price"), $("s-cur").value); };
function renderAll() { renderStock(); renderSales(); renderCustomers(); renderHistory(); renderSalers(); renderForms(); }

/* ===== فرم فروش ===== */
const SALE_REQ = ["s-code", "s-price", "s-qty", "s-date", "s-by", "s-by-phone", "s-buyer", "s-phone"];
const setSaleMode = () => {
  $("s-submit").textContent = editSaleId ? "ذخیره تغییرات" : "اضافه کردن"; $("s-cancel").hidden = !editSaleId;
  $("sale-title").textContent = editSaleId ? "ویرایش فروش" : "ثبت فروش"; $("s-submit").disabled = false;
};
function clearSale(keepBuyer) {
  editSaleId = null;
  (keepBuyer ? SALE_REQ.filter(id => id !== "s-buyer" && id !== "s-phone") : SALE_REQ).forEach(id => $(id).value = "");
  SALE_REQ.forEach(id => $(id).classList.remove("invalid"));
  $("s-date").value = today(); setSaleMode(); updateSaleInfo(false); say("s-msg", "", true); $("s-code").focus();
}
const unlock = () => { if (!editSaleId) $("s-submit").disabled = false; };
SALE_REQ.concat("s-cur").forEach(id => ["input", "change"].forEach(ev => $(id).addEventListener(ev, () => { $(id).classList.remove("invalid"); unlock(); })));
$("s-code").addEventListener("change", () => updateSaleInfo(true));
$("s-price").addEventListener("input", updateTotal); $("s-qty").addEventListener("input", updateTotal); $("s-cur").addEventListener("change", updateTotal);
$("s-by").addEventListener("change", () => { const v = salers.find(x => x.name === $("s-by").value); $("s-by-phone").value = v ? v.phone : ""; });
$("s-buyer").addEventListener("change", () => {
  const c = sales.find(s => s.buyer === $("s-buyer").value.trim() && s.phone); if (c && !$("s-phone").value.trim()) $("s-phone").value = c.phone;
});
$("s-phone").addEventListener("change", () => {
  const c = sales.find(s => s.phone === latin($("s-phone").value.trim()) && s.buyer); if (c && !$("s-buyer").value.trim()) $("s-buyer").value = c.buyer;
});
initCal("s-cal", "s-date", "cal", unlock);

$("s-submit").addEventListener("click", async () => {
  let missing = false;
  SALE_REQ.forEach(id => { const bad = $(id).value.trim() === ""; $(id).classList.toggle("invalid", bad); if (bad) missing = true; });
  if (missing) return say("s-msg", "باید همه فیلدهای الزامی رو وارد کنی.", false);
  const date = normDate($("s-date").value);
  if (!date) { $("s-date").classList.add("invalid"); return say("s-msg", "تاریخ شمسی معتبر نیست (مثل 1405/09/17).", false); }
  const byPhone = normPhone($("s-by-phone").value), phone = normPhone($("s-phone").value);
  if (!byPhone) $("s-by-phone").classList.add("invalid"); if (!phone) $("s-phone").classList.add("invalid");
  if (!byPhone || !phone) return say("s-msg", PHONE_ERR, false);
  const code = Number($("s-code").value), qty = numOf("s-qty"), price = numOf("s-price");
  if (!Number.isInteger(qty) || qty < 1) return say("s-msg", "تعداد باید عدد صحیح و حداقل ۱ باشه.", false);
  if (!(price >= 0)) return say("s-msg", "مبلغ نمی‌تونه منفی باشه.", false);
  const left = remaining(code, editSaleId);
  if (qty > left) return say("s-msg", `موجودی کافی نیست؛ فقط ${left} عدد مانده.`, false);
  const sale = {date, code, price, cur: $("s-cur").value, qty, by: $("s-by").value, byPhone, buyer: $("s-buyer").value.trim(), phone};
  $("s-date").value = date; $("s-by-phone").value = byPhone; $("s-phone").value = phone;
  if (editSaleId) {
    if (!await run("s-msg", () => api.updateSale({...sale, id: editSaleId}))) return;
    await reload(); clearSale(false); return say("s-msg", "تغییرات ذخیره شد.", true);
  }
  if (!confirm("مطمئنی می‌خوای این فروش ثبت بشه؟")) return;
  if (!await run("s-msg", () => api.addSale(sale))) return;
  await reload();
  $("s-submit").disabled = true;                                   // جلوگیری از ثبت تکراری
  say("s-msg", "فروش اضافه شد. برای فروش بعدی «خرید جدید» یا «خرید با مشتری قبلی» رو بزن.", true);
});
$("s-new").addEventListener("click", () => { if (confirm("مطمئنی می‌خوای فرم خرید جدید باز بشه؟")) clearSale(false); });
$("s-prev").addEventListener("click", () => { if (confirm("مطمئنی می‌خوای خرید با مشتری قبلی رو شروع کنی؟")) clearSale(true); });
$("s-cancel").addEventListener("click", () => clearSale(false));

/* ===== تب‌ها، ویرایش، حذف، فاکتور ===== */
const TABS = ["sale", "sales", "customers", "stock", "item", "salers", "history", "settings"];
function setTab(t) {
  document.querySelectorAll("nav button").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === t));
  TABS.forEach(x => $("tab-" + x).hidden = x !== t);
}
document.querySelectorAll("nav button").forEach(b => b.addEventListener("click", () => setTab(b.dataset.tab)));
function startEditSale(id) {
  const s = sales.find(x => x.id === id); if (!s) return; editSaleId = id;
  [["s-code", s.code], ["s-price", s.price], ["s-cur", s.cur], ["s-qty", s.qty], ["s-date", s.date || today()],
   ["s-by", s.by], ["s-by-phone", s.byPhone], ["s-buyer", s.buyer], ["s-phone", s.phone]].forEach(([k, v]) => $(k).value = v);
  SALE_REQ.forEach(k => $(k).classList.remove("invalid")); setSaleMode(); updateSaleInfo(false); say("s-msg", "", true); setTab("sale");
}
function startSaleFor(c) { clearSale(false); $("s-buyer").value = c.name; $("s-phone").value = c.phone; setTab("sale"); }
async function delSale(id) { if (confirm("این فروش حذف بشه؟") && await run(null, () => api.deleteSale(id))) await reload(); }
function printInvoice(s) {
  const th = t => h("th", {}, t);
  $("invoice").replaceChildren(h("h2", {}, "فاکتور فروش"), h("p", {}, `تاریخ: ${fmtDate(s.date)}`),
    h("p", {}, `خریدار: ${s.buyer || "—"} — ${s.phone || "—"}`), h("p", {}, `فروشنده: ${s.by || "—"} — ${s.byPhone || "—"}`),
    h("table", {}, h("thead", {}, h("tr", {}, th("کد کالا"), th("نام کالا"), th("تعداد"), th("مبلغ واحد"), th("جمع"))),
      h("tbody", {}, rowOf([s.code, nameOf(s.code) || "—", s.qty, `${fmt(s.price)} ${s.cur}`, `${fmt(s.price * s.qty)} ${s.cur}`]))));
  window.print();
}
$("sales-search").addEventListener("input", renderSales);
$("cust-search").addEventListener("input", renderCustomers); $("cust-sort").addEventListener("change", renderCustomers);
$("h-search").addEventListener("input", renderHistory); $("h-type").addEventListener("change", renderHistory);
$("h-type").replaceChildren(new Option("همه رویدادها", ""), ...TYPES.map(t => new Option(t, t)));

/* ===== موجودی و کالا ===== */
$("search").addEventListener("input", renderStock);
document.querySelectorAll("#tab-stock th[data-k]").forEach(t => t.addEventListener("click", () => {
  sortDir = sortKey === t.dataset.k ? -sortDir : 1; sortKey = t.dataset.k; renderStock();
}));
const ITEM_IDS = ["i-code", "i-name", "i-cab", "i-row", "i-price", "i-qty"];
function setItemMode() {
  $("i-submit").textContent = editItemCode ? "ذخیره تغییرات کالا" : "ثبت کالا و موجودی"; $("i-cancel").hidden = !editItemCode;
  $("i-code").readOnly = !!editItemCode; $("item-title").textContent = editItemCode ? "ویرایش کالا" : "افزودن کالا";
  ["i-date","i-supplier","i-supplier-phone","i-notes","i-cur"].forEach(id => $(id).disabled = !!editItemCode);
}
function startEditItem(code) {
  const i = stock.find(x => x.code === code); if (!i) return; editItemCode = code;
  [i.code, i.name, i.cab || "", i.row || "", i.price, i.init].forEach((v, k) => $(ITEM_IDS[k]).value = v);
  $("i-cur").value = i.cur || "تومان"; if($("i-price-words"))$("i-price-words").textContent=moneyWords(i.price,$("i-cur").value); setItemMode(); say("i-msg", "", true); setTab("item");
}
$("i-cancel").addEventListener("click", () => { editItemCode = null; ITEM_IDS.forEach(id => $(id).value = ""); ["i-notes","i-supplier","i-supplier-phone"].forEach(id => $(id).value=""); $("i-date").value=today(); if($("i-price-words"))$("i-price-words").textContent=moneyWords(0,$("i-cur").value); setItemMode(); say("i-msg", "", true); });
$("i-submit").addEventListener("click", async () => {
  const v = id => $(id).value.trim();
  const item = {code: numOf("i-code"), name: v("i-name"), cab: v("i-cab") ? numOf("i-cab") : "", row: v("i-row") ? numOf("i-row") : "", price: numOf("i-price"), init: numOf("i-qty"), cur: $("i-cur").value, notes: v("i-notes")};
  if (ITEM_IDS.some(id => v(id) === "") || !Number.isInteger(item.code) || item.code < 1 || !Number.isInteger(item.init) || item.init < 0 || item.price < 0) return say("i-msg", "کد، نام، مبلغ و تعداد را درست وارد کن.", false);
  if (editItemCode) {
    if (!await run("i-msg", () => api.updateItem(item))) return;
    editItemCode = null; await reload(); setItemMode(); return say("i-msg", "مشخصات کالا ویرایش شد.", true);
  }
  const date = normDate(v("i-date")), supplier = v("i-supplier"), supplierPhone = normPhone(v("i-supplier-phone"));
  if (!date) return say("i-msg", "تاریخ شمسی معتبر نیست.", false);
  if (!supplier || !supplierPhone) return say("i-msg", "فروشنده و شماره تماس معتبر الزامی است.", false);
  if (!Number.isInteger(item.cab || 0) || !Number.isInteger(item.row || 0)) return say("i-msg", "کمد و ردیف فقط باید عدد باشند.", false);
  if (!await run("i-msg", () => api.addItemWithPurchase({...item, date, supplier, supplierPhone}))) return;
  ITEM_IDS.forEach(id => $(id).value = ""); ["i-notes","i-supplier","i-supplier-phone"].forEach(id => $(id).value=""); $("i-date").value=today(); if($("i-price-words"))$("i-price-words").textContent=moneyWords(0,$("i-cur").value); await reload();
  say("i-msg", "کالا و موجودی اولیه ثبت شد.", true);
});
initCal("i-cal", "i-date", "i-calbox");
$("i-supplier").addEventListener("change", () => { const v = salers.find(x => x.name === $("i-supplier").value); $("i-supplier-phone").value = v ? v.phone : ""; });

/* ===== فروشندگان ===== */
$("v-submit").addEventListener("click", async () => {
  const name = $("v-name").value.trim(), phone = normPhone($("v-phone").value), notes = $("v-notes").value.trim();
  if (!name || !$("v-phone").value.trim()) return say("v-msg", "نام و شماره تماس الزامیه.", false);
  if (!phone) return say("v-msg", PHONE_ERR, false);
  const payload = {name, phone, notes};
  if (!editSalerName && salers.some(v => v.name === name)) return say("v-msg", "این فروشنده قبلاً ثبت شده.", false);
  const ok = editSalerName ? await run("v-msg", () => api.updateSaler(editSalerName, payload)) : await run("v-msg", () => api.addSaler(payload));
  if (!ok) return; editSalerName = null; $("v-name").value = $("v-phone").value = $("v-notes").value = ""; $("v-submit").textContent="افزودن فروشنده";
  await reload(); say("v-msg", "اطلاعات فروشنده ذخیره شد.", true);
});
function editSaler(name) { const v=salers.find(x=>x.name===name); if(!v)return; editSalerName=name; $("v-name").value=v.name; $("v-phone").value=v.phone; $("v-notes").value=v.notes||""; $("v-submit").textContent="ذخیره ویرایش"; $("v-name").focus(); }
async function delSaler(name) { if(confirm(`فروشنده «${name}» حذف بشه؟`)&&await run(null,()=>api.deleteSaler(name))) await reload(); }
async function delHistory(id) { if(confirm("این رویداد از تاریخچه حذف بشه؟")&&await run(null,()=>api.deleteHistory(id))) await reload(); }
async function reduceStockPrompt(code) { const raw=prompt("چند عدد از موجودی کم بشه؟"); if(raw===null)return; const qty=Number(latin(raw)); if(!Number.isInteger(qty)||qty<1)return alert("فقط عدد صحیح مثبت وارد کن."); if(confirm(`از موجودی کالای ${code} تعداد ${qty} عدد کم بشه؟`)&&await run(null,()=>api.reduceStock(code,qty))) await reload(); }

document.querySelectorAll("input.digits, input.money, input.num").forEach(el => el.addEventListener("input", () => {
  const normalized=latin(el.value), digits=normalized.replace(/[,٬،\s]/g,""), cleaned=digits.replace(/[^0-9]/g, "");
  if (cleaned !== digits) { const msgId=el.id.startsWith("s-")?"s-msg":"i-msg"; if($(msgId))say(msgId, "فقط عدد وارد کن.", false); }
  if (el.classList.contains("money")) { const n=cleaned.replace(/^0+(?=\d)/,""); el.value=n.replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  else if (el.value !== cleaned) el.value=cleaned;
}));
document.querySelectorAll("input.money, input.num").forEach(el => el.addEventListener("blur",()=>{const n=Number(latin(el.value).replace(/[,٬،\s]/g,"")); if(Number.isFinite(n)&&n>=0) el.title=moneyWords(n, el.id==="s-price"?$("s-cur").value:$("i-cur").value);}));
["i-date"].forEach(id=>$(id).value=today());
function setTheme(theme){document.documentElement.dataset.theme=theme;localStorage.setItem("daya-theme",theme);}
$("theme-dark").addEventListener("click",()=>setTheme("dark")); $("theme-light").addEventListener("click",()=>setTheme("light"));
$("export-db").addEventListener("click",async()=>{try{const res=await fetch("/api/export");if(!res.ok)throw new Error("ساخت فایل اکسل ناموفق بود.");const blob=await res.blob();if(window.showSaveFilePicker){const handle=await window.showSaveFilePicker({suggestedName:"daya_inventory.xlsx",types:[{description:"Excel Workbook",accept:{"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":[".xlsx"]}}]});const writable=await handle.createWritable();await writable.write(blob);await writable.close();say("export-msg","فایل اکسل در مسیر انتخاب‌شده ذخیره شد.",true);}else{const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="daya_inventory.xlsx";a.click();URL.revokeObjectURL(url);say("export-msg","فایل دانلود شد؛ برای تعیین مسیر، گزینه پرسیدن محل ذخیره را در تنظیمات مرورگر فعال کن.",true);}}catch(e){if(e.name!=="AbortError")say("export-msg",e.message,false);}});
const savedTheme=localStorage.getItem("daya-theme"); if(savedTheme)document.documentElement.dataset.theme=savedTheme;


["s-price","i-price"].forEach(id=>{ const el=$(id); if(el){ const curId=id==="s-price"?"s-cur":"i-cur"; const hint=h("small",{className:"money-words",id:id+"-words"},moneyWords(0,$(curId).value)); el.parentElement.append(hint); const update=()=>hint.textContent=moneyWords(numOf(id),$(curId).value); el.addEventListener("input",update); $(curId).addEventListener("change",update); }});

/* ===== شروع ===== */
(async () => { try { await reload(); } catch (e) { alert(e.message); } $("s-date").value = today(); $("i-date").value = today(); setSaleMode(); setItemMode(); })();
