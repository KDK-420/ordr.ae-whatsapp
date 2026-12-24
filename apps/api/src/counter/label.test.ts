import { describe, expect, it } from "vitest";
import { cleanCode, DEFAULT_LABEL_SETTINGS, LabelCatalogue, type LabelProduct, type LabelSettings, readCode, scaleKey } from "./label";

/**
 * Every code here was recorded from the shop's own scale and search box
 * (420Vegetables/docs/counter-api/samples 08 to 15, 40), with the answer the shop gave.
 */

/** The shop's settings on the day the codes were recorded, pieces included. */
const SETTINGS: LabelSettings = {
  ...DEFAULT_LABEL_SETTINGS,
  scalePieces: [2, 5, 25, 32, 36, 41, 42, 49, 50, 51, 53, 54, 55, 56, 59, 65, 66, 67, 68, 69, 71, 72, 75, 76, 77, 78, 79, 80, 84, 87, 88, 89, 92, 93, 94, 96, 97, 98, 100, 112],
};

const p = (o: Partial<LabelProduct> & { id: string }): LabelProduct => ({ unit: "kg", price: null, shown: true, ...o });

/** Tomatoes at 20 the kilo (scale 16) and a plate sold by the piece (scale 32), as recorded. */
const CATALOGUE = new LabelCatalogue([
  p({ id: "scale16", plu: "16", unit: "kg", price: 20 }),
  p({ id: "scale32", plu: "32", unit: "pcs", price: 5 }),
  p({ id: "boxed", sku: "6215302000001", unit: "box", price: 45 }),
]);

const read = (code: string, catalogue = CATALOGUE) => readCode(code, SETTINGS, catalogue);

describe("reading a scanned code", () => {
  it("reads a weighed label: the product, the printed price and the weight it stands for (sample 08)", () => {
    expect(read("2100001607700")).toEqual({ id: "scale16", qty: 0.385, line: 7.7, how: "label" });
  });

  it("reads the same label written in Arabic digits (sample 14)", () => {
    expect(read("٢١٠٠٠٠١٦٠٧٧٠٠")).toEqual({ id: "scale16", qty: 0.385, line: 7.7, how: "label" });
  });

  it("reads a scale number typed by hand (sample 09)", () => {
    expect(read("16")).toEqual({ id: "scale16", qty: null, line: null, how: "plu" });
  });

  it("reads a label whose value is too small to be a price, and asks for the weight (sample 12)", () => {
    expect(read("2100001600027")).toEqual({ id: "scale16", qty: null, line: null, how: "label-no-price" });
  });

  it("reads a piece label, which carries its number and no price (sample 15)", () => {
    expect(read("2100000000328")).toEqual({ id: "scale32", qty: 1, line: null, how: "label-piece" });
  });

  it("reads a price-only label, with no product (sample 10)", () => {
    expect(read("0100000003152")).toEqual({ id: null, qty: null, line: 3.15, how: "price-only" });
  });

  it("reads the same label when the scanner drops its leading zero (sample 11)", () => {
    expect(read("100000003152")).toEqual({ id: null, qty: null, line: 3.15, how: "price-only" });
  });

  it("finds nothing for a number no product carries (samples 13, 40)", () => {
    expect(read("999999")).toBeNull();
  });

  it("reads a product's own barcode before anything else", () => {
    expect(read("6215302000001")).toEqual({ id: "boxed", qty: null, line: null, how: "sku" });
  });
});

describe("the rules behind the codes", () => {
  it("takes a scale flag other than this shop's, as long as it is 13 digits starting with 2", () => {
    // The scale's flag digits change between 21, 22 and 28; the rest of the label does not.
    expect(read("2200001607700")).toMatchObject({ id: "scale16", how: "label" });
    expect(read("2800001607700")).toMatchObject({ id: "scale16", how: "label" });
  });

  it("gives up on a piece label whose product is gone, instead of reading its digits as a price", () => {
    const without = new LabelCatalogue([p({ id: "scale16", plu: "16", price: 20 })]);
    expect(readCode("2100000000328", SETTINGS, without)).toBeNull();
  });

  it("reads an all-zero label as the number the shop names, for its old tomato labels", () => {
    // 0000000011 is not a piece number, so the fallback decides. Without one it is not found.
    expect(readCode("2100000000117", SETTINGS, CATALOGUE)).toBeNull();
    const withFallback = { ...SETTINGS, zeroScaleFallback: 16 };
    expect(readCode("2100000000117", withFallback, CATALOGUE)).toMatchObject({ id: "scale16", how: "label" });
  });

  it("counts whole pieces when a printed price divides evenly, and one piece when it does not", () => {
    // "21" + scale number 000032 + value 1500 + check digit: 15.00, which is three at 5 each.
    expect(read("2100003215000")).toEqual({ id: "scale32", qty: 3, line: 15, how: "label" });
    // 13.00 is not a whole number of pieces, so it is one piece at the printed price.
    expect(read("2100003213000")).toEqual({ id: "scale32", qty: 1, line: 13, how: "label" });
  });

  it("treats a product with no price as one of whatever the label says", () => {
    const free = new LabelCatalogue([p({ id: "nop", plu: "77", unit: "kg", price: null })]);
    expect(readCode("2100007707700", SETTINGS, free)).toEqual({ id: "nop", qty: 1, line: 7.7, how: "label" });
  });

  it("reads the value as grams when the shop's scale prints weight", () => {
    const byWeight: LabelSettings = { ...SETTINGS, valKind: "weight" };
    expect(readCode("2100001603850", byWeight, CATALOGUE)).toEqual({ id: "scale16", qty: 0.385, line: null, how: "label" });
  });

  it("ignores leading zeros on both sides, and never matches an all-zero number", () => {
    const padded = new LabelCatalogue([p({ id: "x", plu: "0016", price: 20 })]);
    expect(readCode("16", SETTINGS, padded)).toMatchObject({ id: "x", how: "plu" });
    expect(scaleKey("0016")).toBe("16");
    expect(scaleKey("0000")).toBeNull();
    expect(scaleKey("")).toBeNull();
    expect(scaleKey(undefined)).toBeNull();
  });

  it("lets a product on the website win when two share a scale number", () => {
    const both = new LabelCatalogue([p({ id: "hidden", plu: "16", price: 20, shown: false }), p({ id: "shown", plu: "016", price: 20, shown: true })]);
    expect(readCode("16", SETTINGS, both)).toMatchObject({ id: "shown" });
  });

  it("refuses a code that is empty, too long, or not letters, digits and a dash", () => {
    expect(cleanCode("")).toBeNull();
    expect(cleanCode("   ")).toBeNull();
    expect(cleanCode("x".repeat(41))).toBeNull();
    expect(cleanCode("abc/def")).toBeNull();
    expect(cleanCode(" 21 0000 1607700 ")).toBe("2100001607700");
    expect(cleanCode("AB-12")).toBe("AB-12");
  });

  it("finds nothing for a price-only label that carries no price", () => {
    expect(read("0100000000002")).toBeNull();
  });
});
