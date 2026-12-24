import { describe, expect, it } from "vitest";
import { addItem, cartCount, describeCart, emptyCart, labelTotalAgrees, measureFromLabel, quote, removeItem } from "./cart";
import { formatMoney, vatIncludedIn } from "./money";

const shawarma = { offeringId: "sh", title: "Chicken Shawarma", quantity: 2, unitPriceMinor: 1800, modifiers: [] };
const large = { groupId: "size", optionId: "large", title: "Large", priceDeltaMinor: 500 };

describe("money", () => {
  it("formats minor units", () => {
    expect(formatMoney(1800, "AED")).toBe("AED 18.00");
    expect(formatMoney(123456, "AED")).toBe("AED 1,234.56");
    expect(formatMoney(5, "AED")).toBe("AED 0.05");
  });
  it("extracts included VAT", () => {
    expect(vatIncludedIn(10500, 0.05)).toBe(500);
  });
});

describe("cart", () => {
  it("adds lines and computes totals with modifiers", () => {
    let cart = addItem(emptyCart("AED"), shawarma);
    cart = addItem(cart, { ...shawarma, quantity: 1, modifiers: [large] });
    expect(cart.items).toHaveLength(2);
    expect(cart.items[0]?.lineTotalMinor).toBe(3600);
    expect(cart.items[1]?.lineTotalMinor).toBe(2300);
    expect(cart.subtotalMinor).toBe(5900);
    expect(cartCount(cart)).toBe(3);
  });

  it("merges identical lines", () => {
    let cart = addItem(emptyCart("AED"), shawarma);
    cart = addItem(cart, shawarma);
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]?.quantity).toBe(4);
  });

  it("removes lines", () => {
    const cart = removeItem(addItem(emptyCart("AED"), shawarma), 0);
    expect(cart.items).toHaveLength(0);
    expect(cart.subtotalMinor).toBe(0);
  });

  it("describes the cart for a text message", () => {
    const cart = addItem(emptyCart("AED"), { ...shawarma, quantity: 1, modifiers: [large] });
    expect(describeCart(cart)).toBe("1 x Chicken Shawarma (Large)  AED 23.00");
  });

  it("quotes delivery with inclusive VAT and pickup without a fee", () => {
    const cart = addItem(emptyCart("AED"), shawarma);
    const delivery = quote(cart, { fulfillmentType: "delivery", deliveryFeeMinor: 1000, vatRate: 0.05 });
    expect(delivery).toMatchObject({ deliveryFeeMinor: 1000, totalMinor: 4600, vatMinor: 219 });
    const pickup = quote(cart, { fulfillmentType: "pickup", deliveryFeeMinor: 1000, vatRate: 0.05 });
    expect(pickup).toMatchObject({ deliveryFeeMinor: 0, totalMinor: 3600 });
    const exclusive = quote(cart, { fulfillmentType: "pickup", vatRate: 0.05, vatInclusive: false });
    expect(exclusive.totalMinor).toBe(3780);
  });
});

describe("measured (grocery) lines", () => {
  const tomatoes = { offeringId: "tom", title: "Tomatoes", quantity: 1, unitPriceMinor: 650, modifiers: [], measureUnit: "kg" };

  it("charges the price the scale label printed, not a recomputed one", () => {
    // 0.385 kg at 6.50/kg is 2.5025, which no till can charge. The label said 2.50 and that is what the bag says.
    const cart = addItem(emptyCart("AED"), { ...tomatoes, measure: 0.385, lineTotalOverrideMinor: 250 });
    expect(cart.items[0]?.lineTotalMinor).toBe(250);
    expect(cart.subtotalMinor).toBe(250);
  });

  it("keeps two weighings of the same product apart", () => {
    let cart = addItem(emptyCart("AED"), { ...tomatoes, measure: 0.385, lineTotalOverrideMinor: 250 });
    cart = addItem(cart, { ...tomatoes, measure: 1.2, lineTotalOverrideMinor: 780 });
    expect(cart.items).toHaveLength(2);
    expect(cart.subtotalMinor).toBe(1030);
  });

  it("still merges ordinary counted lines", () => {
    let cart = addItem(emptyCart("AED"), { offeringId: "bag", title: "Carrier bag", quantity: 1, unitPriceMinor: 50, modifiers: [] });
    cart = addItem(cart, { offeringId: "bag", title: "Carrier bag", quantity: 2, unitPriceMinor: 50, modifiers: [] });
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]?.quantity).toBe(3);
    expect(cart.items[0]?.lineTotalMinor).toBe(150);
  });

  it("reads the amount, not the line count, to the customer", () => {
    const cart = addItem(emptyCart("AED"), { ...tomatoes, measure: 0.385, lineTotalOverrideMinor: 250 });
    expect(describeCart(cart)).toBe("0.385 kg Tomatoes  AED 2.50");
  });

  it("counts a weighed line once", () => {
    const cart = addItem(emptyCart("AED"), { ...tomatoes, measure: 0.385, lineTotalOverrideMinor: 250 });
    expect(cartCount(cart)).toBe(1);
  });

  it("refuses a measure that is not a real amount", () => {
    expect(() => addItem(emptyCart("AED"), { ...tomatoes, measure: 0 })).toThrow(/measure/);
    expect(() => addItem(emptyCart("AED"), { ...tomatoes, measure: -1 })).toThrow(/measure/);
  });

  it("accepts a label within rounding and refuses one priced from a different list", () => {
    expect(labelTotalAgrees(250, 0.385, 650)).toBe(true); // 2.50 vs 2.5025
    expect(labelTotalAgrees(1000, 0.385, 650)).toBe(false); // someone weighed against another price
  });

  it("allows 5 fils on a small line, and 1% once the line is large", () => {
    expect(labelTotalAgrees(100, 0.05, 2000)).toBe(true); // 1.00 vs 1.00, exact
    expect(labelTotalAgrees(105, 0.05, 2000)).toBe(true); // 5 fils out on a 1.00 line
    expect(labelTotalAgrees(106, 0.05, 2000)).toBe(false);
    expect(labelTotalAgrees(10100, 5, 2000)).toBe(true); // 1 fil under 1% of 100.00
  });

  it("derives the weight a label implies, to three decimals", () => {
    expect(measureFromLabel(250, 650)).toBe(0.385);
    expect(() => measureFromLabel(250, 0)).toThrow(/price per unit/);
  });
});
