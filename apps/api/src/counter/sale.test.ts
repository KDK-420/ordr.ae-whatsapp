import { describe, expect, it } from "vitest";
import { counterText, plainNumber } from "./counter.i18n";
import { buildSale, money, priceTolerance, type SaleContext, type SaleInput, type SaleProduct } from "./sale";

/**
 * Every figure here was recorded from the shop's own counter
 * (420Vegetables/docs/counter-api/samples 16 to 26, 42 and 49), with the answer the shop gave.
 */

const PRODUCTS: SaleProduct[] = [
  { id: "scale16", nameEn: "Green Apples", nameAr: "تفاح أخضر", unit: "kg", price: 20 },
  { id: "scale7", nameEn: "Cauliflower", nameAr: "زهرة", unit: "kg", price: 10 },
  { id: "scale32", nameEn: "Dragon Fruit", nameAr: "فاكهة التنين", unit: "pcs", price: 15 },
  { id: "unpriced", nameEn: "New Thing", nameAr: "شيء جديد", unit: "kg", price: null },
];

const staff: SaleContext = {
  product: (id) => PRODUCTS.find((p) => p.id === id),
  isOwner: false,
  maxDiscountPercent: 10,
};
const owner: SaleContext = { ...staff, isOwner: true };

/** The screen's own defaults, so a test only writes what it is about. */
const body = (over: Partial<SaleInput> = {}): SaleInput => ({
  lines: [{ id: "scale16", qty: 1, line: null, source: "tap" }],
  method: "cash",
  paid: 50,
  customer: "",
  ...over,
});

/** The refusal as the counter would send it, in the screen's language. */
const refusal = (input: SaleInput, ctx: SaleContext = staff, lang: "en" | "ar" | "am" = "en"): string => {
  const r = buildSale(input, ctx);
  if (r.ok) throw new Error("the sale was accepted, but a refusal was expected");
  return counterText(r.error.en, lang, ...r.error.args);
};

const accepted = (input: SaleInput, ctx: SaleContext = staff) => {
  const r = buildSale(input, ctx);
  if (!r.ok) throw new Error(`the sale was refused: ${r.error.en}`);
  return r.sale;
};

describe("refusing a sale", () => {
  it("asks for a payment method first, even when the basket is empty (sample 17)", () => {
    expect(refusal(body({ lines: [], method: "x", paid: 0 }))).toBe("Choose how the customer pays.");
  });

  it("refuses an empty basket (sample 16)", () => {
    expect(refusal(body({ lines: [], paid: 0 }))).toBe("The basket is empty.");
  });

  it("says the empty basket in Arabic (sample 42)", () => {
    expect(refusal(body({ lines: [], paid: 0 }), staff, "ar")).toBe("السلة فارغة.");
  });

  it("refuses more than two hundred lines as a stuck screen, not a basket", () => {
    const lines = Array.from({ length: 201 }, () => ({ id: "scale16", qty: 1, line: null, source: "tap" }));
    expect(refusal(body({ lines, paid: 5000 }))).toBe("The basket is empty.");
  });

  it("refuses a line whose product is not in the catalogue (sample 23)", () => {
    expect(refusal(body({ lines: [{ id: "nope", qty: 1, line: null, source: "tap" }] }))).toBe(
      "A line in the basket is not valid. Remove it and add it again.",
    );
  });

  it("refuses a line with no quantity, and one past ten thousand", () => {
    expect(refusal(body({ lines: [{ id: "scale16", qty: 0 }] }))).toBe("A line in the basket is not valid. Remove it and add it again.");
    expect(refusal(body({ lines: [{ id: "scale16", qty: 10001 }], paid: 300000 }))).toBe(
      "A line in the basket is not valid. Remove it and add it again.",
    );
  });

  it("refuses a product that has no price yet", () => {
    expect(refusal(body({ lines: [{ id: "unpriced", qty: 1 }] }))).toBe(
      "A product in the basket has no price. Set its price in the admin first.",
    );
  });

  it("refuses a scanned line whose printed price is not the product's price (sample 19)", () => {
    expect(refusal(body({ lines: [{ id: "scale16", qty: 1, line: 5, source: "scan" }] }))).toBe(
      "A line price does not match the product price. Scan it again.",
    );
  });

  it("refuses cash that is less than the total (sample 18)", () => {
    expect(refusal(body({ paid: 5 }))).toBe("The cash received is less than the total.");
  });

  it("refuses a discount larger than the sale", () => {
    expect(refusal(body({ discount: { type: "amount", value: 25 } }), owner)).toBe("The discount is more than the total.");
  });

  it("holds staff to their ceiling and names it (sample 20)", () => {
    expect(refusal(body({ discount: { type: "percent", value: 20 } }))).toBe("Staff can give up to 10% discount. Ask the owner.");
  });

  it("names the ceiling without trailing zeros, whatever the tenant set", () => {
    const half: SaleContext = { ...staff, maxDiscountPercent: 12.5 };
    expect(refusal(body({ discount: { type: "percent", value: 20 } }), half)).toBe("Staff can give up to 12.5% discount. Ask the owner.");
  });

  it("says the ceiling in Arabic with the number in place", () => {
    expect(refusal(body({ discount: { type: "percent", value: 20 } }), staff, "ar")).toBe("يمكن للموظف إعطاء خصم حتى 10%. اسأل المالك.");
  });

  it("asks for the Talabat order number before it reads the basket (sample 21)", () => {
    expect(refusal(body({ method: "talabat", paid: 0, orderRef: "" }))).toBe("Type the Talabat order number.");
    expect(refusal(body({ lines: [], method: "talabat", paid: 0, orderRef: "" }))).toBe("Type the Talabat order number.");
  });

  it("refuses a Talabat total that is nowhere near the basket (sample 22)", () => {
    expect(refusal(body({ method: "talabat", paid: 0, orderRef: "T-1", talabatTotal: 90 }))).toBe(
      "The Talabat total is too far from the basket total. Check it.",
    );
  });
});

describe("taking a sale", () => {
  it("prices a weighed line and a tapped one, takes the discount, and gives the change (sample 24)", () => {
    const sale = accepted(
      body({
        lines: [
          { id: "scale16", qty: 0.385, line: 7.7, source: "scan" },
          { id: "scale7", qty: 1.25, line: null, source: "tap" },
        ],
        paid: 20,
        customer: "0500000000",
        discount: { type: "percent", value: 10 },
      }),
    );
    expect(sale.rows.map((r) => [r.product.id, r.qty, r.price, r.lineTotal, r.source])).toEqual([
      ["scale16", 0.385, 20, 7.7, "scan"],
      ["scale7", 1.25, 10, 12.5, "tap"],
    ]);
    expect([sale.subtotal, sale.discount, sale.total, sale.paid, sale.change]).toEqual([20.2, 2.02, 18.18, 20, 1.82]);
    expect(sale.customer).toBe("0500000000");
    expect(sale.unpaid).toBe(false);
  });

  it("takes the total exactly on a card, whatever the screen sent as paid (sample 25)", () => {
    const sale = accepted(body({ lines: [{ id: "scale32", qty: 2 }], method: "card", paid: 30, discount: null }));
    expect([sale.subtotal, sale.discount, sale.total, sale.paid, sale.change]).toEqual([30, 0, 30, 30, 0]);
    expect(sale.customer).toBeNull();
  });

  it("lets the owner give a discount past the staff ceiling (sample 49)", () => {
    const sale = accepted(body({ method: "transfer", paid: 0, discount: { type: "amount", value: 5 } }), owner);
    expect([sale.subtotal, sale.discount, sale.total, sale.paid, sale.change]).toEqual([20, 5, 15, 15, 0]);
  });

  it("stretches the lines to the total Talabat shows, and leaves nothing to pay at the counter (sample 26)", () => {
    const sale = accepted(
      body({
        lines: [
          { id: "scale16", qty: 0.5 },
          { id: "scale7", qty: 1 },
        ],
        method: "talabat",
        paid: 0,
        orderRef: "T-12345",
        talabatTotal: 23,
      }),
    );
    expect(sale.rows.map((r) => [r.qty, r.price, r.lineTotal])).toEqual([
      [0.5, 23, 11.5],
      [1, 11.5, 11.5],
    ]);
    expect([sale.subtotal, sale.discount, sale.total, sale.paid, sale.change]).toEqual([23, 0, 23, 0, 0]);
    expect(sale.orderRef).toBe("T-12345");
    expect([sale.unpaid, sale.balance, sale.dueInDays]).toEqual([true, 23, 14]);
  });

  it("drops a Talabat discount, because Talabat's own total is what the customer paid", () => {
    const sale = accepted(body({ method: "talabat", paid: 0, orderRef: "T-9", talabatTotal: 25, discount: { type: "amount", value: 2 } }), owner);
    expect([sale.subtotal, sale.discount, sale.total]).toEqual([25, 0, 25]);
  });

  // The discount is dropped INSIDE the rescaling and nowhere else, so a Talabat sale that is not
  // rescaled keeps it, and one that would have been rescaled is still refused for it first.
  it("keeps a Talabat discount when there is no Talabat total to rescale to", () => {
    const sale = accepted(body({ method: "talabat", paid: 0, orderRef: "T-9", discount: { type: "amount", value: 5 } }), owner);
    expect([sale.subtotal, sale.discount, sale.total]).toEqual([20, 5, 15]);
  });

  it("keeps a Talabat discount when Talabat's total is the basket's own", () => {
    const sale = accepted(body({ method: "talabat", paid: 0, orderRef: "T-9", talabatTotal: 20, discount: { type: "amount", value: 5 } }), owner);
    expect([sale.subtotal, sale.discount, sale.total]).toEqual([20, 5, 15]);
  });

  it("still refuses a staff discount over the ceiling on a Talabat sale a rescale would have dropped", () => {
    expect(refusal(body({ method: "talabat", paid: 0, orderRef: "T-9", talabatTotal: 25, discount: { type: "percent", value: 20 } }))).toBe(
      "Staff can give up to 10% discount. Ask the owner.",
    );
  });

  it("leaves the basket alone when Talabat's total is the basket's own", () => {
    const sale = accepted(body({ method: "talabat", paid: 0, orderRef: "T-9", talabatTotal: 20 }));
    expect(sale.rows[0]?.price).toBe(20);
    expect(sale.total).toBe(20);
  });

  it("gives the last line whatever the rescaling rounded away, so the lines add to the total", () => {
    const sale = accepted(
      body({
        lines: [
          { id: "scale16", qty: 1 },
          { id: "scale7", qty: 1 },
          { id: "scale32", qty: 1 },
        ],
        method: "talabat",
        paid: 0,
        orderRef: "T-7",
        talabatTotal: 50.01,
      }),
    );
    const sum = money(sale.rows.reduce((t, r) => t + r.lineTotal, 0));
    expect(sum).toBe(50.01);
    expect(sale.total).toBe(50.01);
  });

  it("keeps only digits, spaces and a plus in the customer's number, and nothing else", () => {
    // The shop strikes the other characters out where they stand; it does not tidy the spaces.
    expect(accepted(body({ customer: " +971 50-123 4567 (home) " })).customer).toBe(" +971 50123 4567  ");
    expect(accepted(body({ customer: "nodigits" })).customer).toBeNull();
    expect(accepted(body({ customer: "0" })).customer).toBeNull();
  });

  it("allows a label price that is out by rounding, and refuses one that is out by more", () => {
    expect(accepted(body({ lines: [{ id: "scale16", qty: 0.385, line: 7.66, source: "scan" }] })).total).toBe(7.66);
    expect(refusal(body({ lines: [{ id: "scale16", qty: 0.385, line: 7.6, source: "scan" }] }))).toBe(
      "A line price does not match the product price. Scan it again.",
    );
  });

  it("widens the tolerance to one per cent on a large line, and never below five fils", () => {
    expect(priceTolerance(1)).toBe(0.05);
    expect(priceTolerance(100)).toBe(1);
  });

  it("writes a whole number of per cent without its zeros", () => {
    expect(plainNumber(10)).toBe("10");
    expect(plainNumber(12.5)).toBe("12.5");
    expect(plainNumber(12.3456)).toBe("12.35");
  });
});
