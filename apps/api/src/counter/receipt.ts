/**
 * The printed invoice, in English and Arabic on one 80 mm slip, as the shop's own
 * `veg_receipt_html` and `veg_receipt_text` print it. The counter screen, a reprint and the admin
 * all render from here, so the three never drift apart.
 *
 * Whether the invoice carries VAT is the tenant's own business: a tenant that is registered sets
 * its rate and its registration number, and the slip then shows the taxable amount and the tax,
 * with prices inclusive. A tenant that is not registered leaves the rate at zero, and the slip
 * says so in both languages instead of printing a tax line. The default is not registered.
 */

/** The shop's own words on the slip. Everything is the tenant's to set. */
export interface ReceiptSettings {
  shopEn: string;
  shopAr: string;
  address: string;
  phone: string;
  /** The tax registration number, printed only when the tenant has one. */
  trn: string;
  titleEn: string;
  titleAr: string;
  /** The VAT rate the prices already include. Zero means the tenant charges none. */
  vatPercent: number;
  footer: string;
  /** Where the slip's logo is served from, relative to the counter screen. */
  logoUrl: string;
  /** For the date on the slip, so a reprint abroad still shows the shop's own clock. */
  timezone: string;
}

/** A tenant that has said nothing: no VAT, and the invoice titled as one. */
export const DEFAULT_RECEIPT_SETTINGS: ReceiptSettings = {
  shopEn: "",
  shopAr: "",
  address: "",
  phone: "",
  trn: "",
  titleEn: "Invoice",
  titleAr: "فاتورة",
  vatPercent: 0,
  footer: "",
  logoUrl: "",
  timezone: "Asia/Dubai",
};

export interface ReceiptItem {
  nameEn: string;
  nameAr: string;
  unit: string | null;
  qty: number;
  price: number;
  lineTotal: number;
}

export interface ReceiptSale {
  /** The invoice number as it is printed, e.g. P-000004. */
  no: string;
  at: Date;
  staffName: string;
  items: ReceiptItem[];
  subtotal: number;
  discount: number;
  total: number;
  paid: number;
  changeDue: number;
  method: string;
  /** Cancelled sales are reprinted with VOID across them, never deleted. */
  void?: boolean;
  orderRef?: string | null;
  onlineNo?: string | null;
}

/** Unit names on the slip, in both languages. An unknown unit is printed as it stands. */
const UNITS: Record<string, [string, string]> = {
  kg: ["kg", "كغ"],
  pcs: ["pc", "حبة"],
  box: ["box", "صندوق"],
  plate: ["plate", "صحن"],
  bag: ["bag", "كيس"],
};

const METHODS: Record<string, [string, string]> = {
  cash: ["Cash", "نقداً"],
  card: ["Card", "بطاقة"],
  transfer: ["Bank transfer", "تحويل بنكي"],
  talabat: ["Talabat", "طلبات"],
};

/** Money on the slip: always two decimals, with thousands separated, as `number_format` prints it. */
export function amount(value: number): string {
  return Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** A quantity: up to three decimals, with the zeros dropped, so 0.385 and 1 both read plainly. */
export function quantity(value: number): string {
  return String(Number(Number(value).toFixed(3)));
}

/** A rate: 5, not 5.00, and 7.5, not 7.50. */
const rate = (value: number): string => String(Number(Number(value).toFixed(2)));

/** d/m/Y H:i in the shop's own timezone. */
export function receiptDate(at: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}`;
}

/** The taxable amount under a VAT-inclusive total, and the tax inside it. */
export function vatSplit(total: number, vatPercent: number): { taxable: number; vat: number } {
  const taxable = Math.round((total / (1 + vatPercent / 100) + Number.EPSILON) * 100) / 100;
  return { taxable, vat: Math.round((total - taxable + Number.EPSILON) * 100) / 100 };
}

const esc = (v: string): string =>
  String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");

/** The slip as the screen shows it and the printer prints it. */
export function receiptHtml(sale: ReceiptSale, s: ReceiptSettings): string {
  const unit = (u: string | null) => UNITS[u ?? ""] ?? [u ?? "", u ?? ""];
  const method = METHODS[sale.method] ?? [sale.method, sale.method];

  let o = '<div class="receipt" dir="ltr">';
  o += '<div class="r-head">';
  if (s.logoUrl !== "") o += `<img src="${esc(s.logoUrl)}" alt="" width="44" height="44">`;
  o += `<b>${esc(s.shopEn)}</b><b dir="rtl">${esc(s.shopAr)}</b>`;
  o += `<span>${esc(s.address)}</span><span>${esc(s.phone)}</span>`;
  if (s.trn !== "") o += `<span class="r-trn">TRN / الرقم الضريبي: ${esc(s.trn)}</span>`;
  o += "</div>";
  o += `<div class="r-title">${esc(s.titleEn)} / <span dir="rtl">${esc(s.titleAr)}</span></div>`;
  o += `<div class="r-meta"><span>Invoice no. / رقم الفاتورة</span><b>${esc(sale.no)}</b>`;
  o += `<span>Date / التاريخ</span><b>${esc(receiptDate(sale.at, s.timezone))}</b>`;
  if (sale.orderRef) o += `<span>Talabat order / طلب طلبات</span><b>${esc(sale.orderRef)}</b>`;
  if (sale.onlineNo) o += `<span>Online order / طلب أونلاين</span><b>${esc(sale.onlineNo)}</b>`;
  o += `<span>Staff / الموظف</span><b>${esc(sale.staffName)}</b></div>`;
  o +=
    '<table class="r-lines"><thead><tr><th>#</th><th class="r-it">Item / الصنف</th><th>Qty<br>الكمية</th><th>Rate<br>السعر</th><th>Amount<br>المبلغ</th></tr></thead><tbody>';
  sale.items.forEach((it, i) => {
    const u = unit(it.unit);
    o += `<tr><td>${i + 1}</td><td class="r-it"><b>${esc(it.nameEn)}</b>`;
    if (it.nameAr !== "") o += `<br><span dir="rtl">${esc(it.nameAr)}</span>`;
    o += `</td><td class="r-num">${esc(quantity(it.qty))}<br><small>${esc(u[0])}</small></td>`;
    o += `<td class="r-num">${amount(it.price)}</td><td class="r-num r-amt">${amount(it.lineTotal)}</td></tr>`;
  });

  if (sale.discount > 0) {
    o += `</tbody></table><div class="r-pay r-sub"><span>Subtotal / المجموع</span><span>${amount(sale.subtotal)}</span>`;
    o += `<span>Discount / خصم</span><span>-${amount(sale.discount)}</span></div><table><tbody>`;
  }

  let vatBlock = "";
  if (s.vatPercent > 0) {
    const { taxable, vat } = vatSplit(sale.total, s.vatPercent);
    vatBlock =
      `<div class="r-pay r-sub"><span>Total taxable / المبلغ الخاضع للضريبة</span><span>${amount(taxable)}</span>` +
      `<span>VAT ${rate(s.vatPercent)}% / ضريبة القيمة المضافة</span><span>${amount(vat)}</span></div>`;
  }

  o += `</tbody></table>${vatBlock}<div class="r-total"><span>Total / الإجمالي (AED)</span><b>${amount(sale.total)}</b></div>`;
  o += `<div class="r-pay"><span>${esc(method[0])} / <span dir="rtl">${esc(method[1])}</span></span>`;
  o += `<span>${amount(sale.method === "talabat" ? sale.total : sale.paid)}</span>`;
  if (sale.changeDue > 0) o += `<span>Change / الباقي</span><span>${amount(sale.changeDue)}</span>`;
  o += "</div>";
  o +=
    s.vatPercent > 0
      ? '<p class="r-note">Prices include VAT / الأسعار شاملة ضريبة القيمة المضافة</p>'
      : '<p class="r-note">Price is final. No VAT is charged.<br><span dir="rtl">السعر نهائي، لا تُفرض ضريبة القيمة المضافة.</span></p>';
  if (sale.void) o += '<p class="r-void">VOID / ملغاة</p>';
  o += `<p class="r-foot">${esc(s.footer)}</p></div>`;
  return o;
}

/** The same invoice as plain text, for sending on WhatsApp. */
export function receiptText(sale: ReceiptSale, s: ReceiptSettings): string {
  const lines: string[] = [
    `${s.shopEn} / ${s.shopAr}`,
    `${s.titleEn} / ${s.titleAr} ${sale.no}`,
    receiptDate(sale.at, s.timezone),
  ];
  if (sale.orderRef) lines.push(`Talabat order / طلب طلبات: ${sale.orderRef}`);
  if (sale.onlineNo) lines.push(`Online order / طلب أونلاين: ${sale.onlineNo}`);
  if (s.trn !== "") lines.push(`TRN: ${s.trn}`);
  lines.push("");
  for (const it of sale.items) {
    lines.push(`${`${it.nameEn} ${it.nameAr}`.trim()}: ${quantity(it.qty)} × ${amount(it.price)} = ${amount(it.lineTotal)}`);
  }
  lines.push("");
  if (sale.discount > 0) {
    lines.push(`Subtotal / المجموع: ${amount(sale.subtotal)}`);
    lines.push(`Discount / خصم: -${amount(sale.discount)}`);
  }
  lines.push(`Total / الإجمالي: ${amount(sale.total)} AED`);
  if (s.vatPercent > 0) {
    const { taxable, vat } = vatSplit(sale.total, s.vatPercent);
    lines.push(`Total taxable: ${amount(taxable)} | VAT ${rate(s.vatPercent)}%: ${amount(vat)} (included)`);
  } else {
    lines.push("Price is final. No VAT is charged.");
  }
  lines.push(s.phone);
  return lines.join("\n");
}

/** The invoice number as the counter prints it: P-000004. */
export const invoiceNo = (id: number): string => `P-${String(id).padStart(6, "0")}`;
