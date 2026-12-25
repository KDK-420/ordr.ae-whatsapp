import { describe, expect, it } from "vitest";
import { cardPhone, DEFAULT_LOYALTY, loyaltySettings, readSearch } from "./types";

describe("a phone, as the card keeps it", () => {
  it("writes a UAE mobile the way WhatsApp and the orders do, whichever way it was typed", () => {
    for (const typed of ["0501234567", "050 123 4567", "+971 50 123 4567", "00971501234567", "971501234567", "٠٥٠١٢٣٤٥٦٧"]) {
      expect(cardPhone(typed), typed).toBe("971501234567");
    }
  });

  it("leaves a foreign number as its digits", () => {
    expect(cardPhone("+44 20 7946 0958")).toBe("442079460958");
  });

  it("refuses something that is not a phone, rather than keeping a card nobody can find", () => {
    expect(cardPhone("12")).toBeNull();
    expect(cardPhone("abc")).toBeNull();
    expect(cardPhone("1234567890123456")).toBeNull();
    expect(cardPhone(null)).toBeNull();
  });
});

describe("what a worker types in the search box", () => {
  it("looks in the card number and the phone when it is digits", () => {
    expect(readSearch("1004")).toEqual({ number: "1004", phone: ["1004"], text: null });
  });

  it("also looks for a local mobile in the form the card stores it, even half typed", () => {
    // The card has 971501234567; the worker types the first digits of 0501234567.
    expect(readSearch("05012").phone).toEqual(["05012", "9715012"]);
    expect(readSearch("050 123 4567").phone).toContain("971501234567");
  });

  it("reads Arabic digits as digits", () => {
    expect(readSearch("١٠٠٤")).toMatchObject({ number: "1004" });
  });

  it("looks in the name for anything else, without caring about capitals", () => {
    expect(readSearch("  Fatima ")).toEqual({ number: null, phone: [], text: "fatima" });
    expect(readSearch("محمد")).toEqual({ number: null, phone: [], text: "محمد" });
  });

  it("asks for the newest cards when nothing is typed", () => {
    expect(readSearch("")).toEqual({ number: null, phone: [], text: null });
    expect(readSearch(undefined)).toEqual({ number: null, phone: [], text: null });
  });
});

describe("the owner's rules for the card", () => {
  it("starts switched off, at ten stamps for a kilo of fruit", () => {
    expect(loyaltySettings({})).toEqual(DEFAULT_LOYALTY);
    expect(DEFAULT_LOYALTY).toMatchObject({ enabled: false, stampsNeeded: 10, minOrderMinor: 3000 });
  });

  it("keeps a changed reward and count", () => {
    const s = loyaltySettings({ loyalty: { enabled: true, stampsNeeded: 8, reward: { en: "A free mango box", ar: "صندوق مانجو مجاني" } } });
    expect(s).toMatchObject({ enabled: true, stampsNeeded: 8, reward: { en: "A free mango box", ar: "صندوق مانجو مجاني" } });
  });

  it("falls back field by field when a setting is broken, so the card never stops working", () => {
    const s = loyaltySettings({ loyalty: { enabled: "yes", stampsNeeded: 1, reward: { en: "", ar: 5 }, minOrderMinor: -1 } });
    expect(s).toEqual({ ...DEFAULT_LOYALTY, enabled: false });
  });
});
