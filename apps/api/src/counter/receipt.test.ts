import { describe, expect, it } from "vitest";
import {
  amount,
  DEFAULT_RECEIPT_SETTINGS,
  invoiceNo,
  quantity,
  receiptDate,
  receiptHtml,
  receiptText,
  vatSplit,
  type ReceiptSale,
  type ReceiptSettings,
} from "./receipt";

/**
 * The shop's own invoices, recorded with the sale that produced them
 * (420Vegetables/docs/counter-api/samples 24, 25, 26, 49). The `text` in each sample is the
 * message the counter sends on WhatsApp, so these tests compare it character for character.
 */

/** The shop's settings on the day the invoices were recorded. It is registered for VAT. */
const SHOP: ReceiptSettings = {
  shopEn: "Four Twenty Vegetables & Fruits",
  shopAr: "فور توينتي للخضروات والفواكه",
  address: "New Shahama, Building No. 91, Abu Dhabi - Mafraq Road",
  phone: "056 777 3420",
  trn: "100483175400003",
  titleEn: "Tax Invoice",
  titleAr: "فاتورة ضريبية",
  vatPercent: 5,
  footer: "Thank you · شكراً لكم",
  logoUrl: "../assets/logo-v2.png",
  timezone: "Asia/Dubai",
};

/** 24/12/2026 18:22 in Abu Dhabi, the moment every recorded invoice carries. */
const AT = new Date("2026-12-24T14:22:00Z");

const sale = (over: Partial<ReceiptSale>): ReceiptSale => ({
  no: "P-000001",
  at: AT,
  staffName: "Ahmed",
  items: [],
  subtotal: 0,
  discount: 0,
  total: 0,
  paid: 0,
  changeDue: 0,
  method: "cash",
  ...over,
});

const apples = (qty: number, price: number, lineTotal: number) => ({
  nameEn: "Green Apples",
  nameAr: "تفاح أخضر",
  unit: "kg",
  qty,
  price,
  lineTotal,
});
const cauliflower = (qty: number, price: number, lineTotal: number) => ({
  nameEn: "Cauliflower",
  nameAr: "زهرة",
  unit: "kg",
  qty,
  price,
  lineTotal,
});

/**
 * The `text` the shop's own counter printed for each recorded sale, copied here so these tests
 * stand on their own: `420Vegetables/docs/counter-api/samples/<name>.json`, field `answer.text`.
 */
const RECORDED: Record<string, string> = {
  "24-sale-cash-ok":
    "Four Twenty Vegetables & Fruits / فور توينتي للخضروات والفواكه\nTax Invoice / فاتورة ضريبية P-000004\n24/12/2026 18:22\nTRN: 100483175400003\n\nGreen Apples تفاح أخضر: 0.385 × 20.00 = 7.70\nCauliflower زهرة: 1.25 × 10.00 = 12.50\n\nSubtotal / المجموع: 20.20\nDiscount / خصم: -2.02\nTotal / الإجمالي: 18.18 AED\nTotal taxable: 17.31 | VAT 5%: 0.87 (included)\n056 777 3420",
  "25-sale-card-ok":
    "Four Twenty Vegetables & Fruits / فور توينتي للخضروات والفواكه\nTax Invoice / فاتورة ضريبية P-000005\n24/12/2026 18:22\nTRN: 100483175400003\n\nDragon Fruit فاكهة التنين: 2 × 15.00 = 30.00\n\nTotal / الإجمالي: 30.00 AED\nTotal taxable: 28.57 | VAT 5%: 1.43 (included)\n056 777 3420",
  "26-sale-talabat-ok":
    "Four Twenty Vegetables & Fruits / فور توينتي للخضروات والفواكه\nTax Invoice / فاتورة ضريبية P-000006\n24/12/2026 18:22\nTalabat order / طلب طلبات: T-12345\nTRN: 100483175400003\n\nGreen Apples تفاح أخضر: 0.5 × 23.00 = 11.50\nCauliflower زهرة: 1 × 11.50 = 11.50\n\nTotal / الإجمالي: 23.00 AED\nTotal taxable: 21.90 | VAT 5%: 1.10 (included)\n056 777 3420",
  "49-sale-owner-big-discount":
    "Four Twenty Vegetables & Fruits / فور توينتي للخضروات والفواكه\nTax Invoice / فاتورة ضريبية P-000008\n24/12/2026 18:22\nTRN: 100483175400003\n\nGreen Apples تفاح أخضر: 1 × 20.00 = 20.00\n\nSubtotal / المجموع: 20.00\nDiscount / خصم: -5.00\nTotal / الإجمالي: 15.00 AED\nTotal taxable: 14.29 | VAT 5%: 0.71 (included)\n056 777 3420",
};

const recorded = (name: string): string => RECORDED[name] ?? "";

describe("the invoice as WhatsApp text", () => {
  it("matches the recorded invoice for a discounted cash sale (sample 24)", () => {
    const s = sale({
      no: "P-000004",
      items: [apples(0.385, 20, 7.7), cauliflower(1.25, 10, 12.5)],
      subtotal: 20.2,
      discount: 2.02,
      total: 18.18,
      paid: 20,
      changeDue: 1.82,
      method: "cash",
    });
    expect(receiptText(s, SHOP)).toBe(recorded("24-sale-cash-ok"));
  });

  it("matches the recorded invoice for a card sale with no discount (sample 25)", () => {
    const s = sale({
      no: "P-000005",
      items: [{ nameEn: "Dragon Fruit", nameAr: "فاكهة التنين", unit: "pcs", qty: 2, price: 15, lineTotal: 30 }],
      subtotal: 30,
      total: 30,
      paid: 30,
      method: "card",
    });
    expect(receiptText(s, SHOP)).toBe(recorded("25-sale-card-ok"));
  });

  it("matches the recorded invoice for a Talabat order, order number and all (sample 26)", () => {
    const s = sale({
      no: "P-000006",
      items: [apples(0.5, 23, 11.5), cauliflower(1, 11.5, 11.5)],
      subtotal: 23,
      total: 23,
      paid: 0,
      method: "talabat",
      orderRef: "T-12345",
    });
    expect(receiptText(s, SHOP)).toBe(recorded("26-sale-talabat-ok"));
  });

  it("matches the recorded invoice for the owner's own discount (sample 49)", () => {
    const s = sale({
      no: "P-000008",
      items: [apples(1, 20, 20)],
      subtotal: 20,
      discount: 5,
      total: 15,
      paid: 15,
      method: "transfer",
    });
    expect(receiptText(s, SHOP)).toBe(recorded("49-sale-owner-big-discount"));
  });
});

describe("a tenant that charges no VAT", () => {
  /** What a KDK420 tenant gets when it sets nothing: an invoice, not a tax invoice. */
  const PLAIN: ReceiptSettings = { ...DEFAULT_RECEIPT_SETTINGS, shopEn: "A Shop", phone: "02 000 0000" };

  it("titles it Invoice, prints no registration number and says the price is final", () => {
    const text = receiptText(sale({ no: "P-000001", items: [apples(1, 20, 20)], subtotal: 20, total: 20, paid: 20 }), PLAIN);
    expect(text).toContain("Invoice / فاتورة P-000001");
    expect(text).not.toContain("Tax Invoice");
    expect(text).not.toContain("TRN");
    expect(text).not.toContain("VAT 5%");
    expect(text).toContain("Price is final. No VAT is charged.");
  });

  it("says the same on the printed slip, in both languages", () => {
    const html = receiptHtml(sale({ no: "P-000001", items: [apples(1, 20, 20)], subtotal: 20, total: 20, paid: 20 }), PLAIN);
    expect(html).toContain("Price is final. No VAT is charged.");
    expect(html).toContain("السعر نهائي، لا تُفرض ضريبة القيمة المضافة.");
    expect(html).not.toContain("r-trn");
    expect(html).not.toContain("Total taxable");
  });
});

describe("the printed slip", () => {
  const s = sale({
    no: "P-000004",
    items: [apples(0.385, 20, 7.7), cauliflower(1.25, 10, 12.5)],
    subtotal: 20.2,
    discount: 2.02,
    total: 18.18,
    paid: 20,
    changeDue: 1.82,
  });

  it("carries the shop, the invoice number, the date and the staff member", () => {
    const html = receiptHtml(s, SHOP);
    expect(html).toContain("Four Twenty Vegetables &amp; Fruits");
    expect(html).toContain("<b>P-000004</b>");
    expect(html).toContain("<b>24/12/2026 18:22</b>");
    expect(html).toContain("<b>Ahmed</b>");
    expect(html).toContain("TRN / الرقم الضريبي: 100483175400003");
  });

  it("shows the discount, the tax inside the total, the total and the change", () => {
    const html = receiptHtml(s, SHOP);
    expect(html).toContain("<span>Discount / خصم</span><span>-2.02</span>");
    expect(html).toContain("<span>Total taxable / المبلغ الخاضع للضريبة</span><span>17.31</span>");
    expect(html).toContain("<span>VAT 5% / ضريبة القيمة المضافة</span><span>0.87</span>");
    expect(html).toContain("<b>18.18</b>");
    expect(html).toContain("<span>Change / الباقي</span><span>1.82</span>");
  });

  it("escapes what the shop typed, so a name can never break the slip", () => {
    const html = receiptHtml(sale({ no: "P-1", items: [{ ...apples(1, 1, 1), nameEn: '<script>"x"' }], total: 1, paid: 1 }), SHOP);
    expect(html).toContain("&lt;script&gt;&quot;x&quot;");
    expect(html).not.toContain("<script>");
  });

  it("stamps a cancelled sale VOID instead of hiding it", () => {
    expect(receiptHtml(sale({ no: "P-1", items: [apples(1, 1, 1)], total: 1, paid: 1, void: true }), SHOP)).toContain('<p class="r-void">VOID / ملغاة</p>');
  });

  it("numbers the lines from one and names the unit in English", () => {
    const html = receiptHtml(s, SHOP);
    expect(html).toContain("<td>1</td>");
    expect(html).toContain("<td>2</td>");
    expect(html).toContain("<small>kg</small>");
  });
});

describe("the small print of the figures", () => {
  it("writes money with two decimals and quantities without trailing zeros", () => {
    expect(amount(7.7)).toBe("7.70");
    expect(amount(1234.5)).toBe("1,234.50");
    expect(quantity(0.385)).toBe("0.385");
    expect(quantity(1)).toBe("1");
    expect(quantity(1.5)).toBe("1.5");
  });

  it("splits a VAT-inclusive total into the taxable amount and the tax", () => {
    expect(vatSplit(18.18, 5)).toEqual({ taxable: 17.31, vat: 0.87 });
    expect(vatSplit(30, 5)).toEqual({ taxable: 28.57, vat: 1.43 });
    expect(vatSplit(23, 5)).toEqual({ taxable: 21.9, vat: 1.1 });
  });

  it("reads the date in the shop's own clock, wherever it is reprinted", () => {
    expect(receiptDate(AT, "Asia/Dubai")).toBe("24/12/2026 18:22");
    expect(receiptDate(AT, "UTC")).toBe("24/12/2026 14:22");
  });

  it("pads the invoice number to six digits", () => {
    expect(invoiceNo(4)).toBe("P-000004");
    expect(invoiceNo(123456)).toBe("P-123456");
  });
});
