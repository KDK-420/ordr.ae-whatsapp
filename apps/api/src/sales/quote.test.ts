import { describe, expect, it } from "vitest";
import { approvalReasons, mayDecide, priceLine, totalsOf, workingHoursBetween } from "./quote";
import { SalesSettingsSchema, applySettingsPatch, salesSettings } from "./settings";

const settings = SalesSettingsSchema.parse({});
const money = (m: number) => `AED ${(m / 100).toFixed(2)}`;
const terms = { paymentTerms: settings.quotation.paymentTerms, deliveryTerms: settings.quotation.deliveryTerms, currency: "AED" };

describe("quotation arithmetic", () => {
  it("prices a line from an offered price or a discount and totals with VAT on top", () => {
    const a = priceLine({ description: "Tile adhesive C1, 25 kg", unit: "bag", quantity: 400, listPriceMinor: 1850, unitPriceMinor: 1700 });
    expect(a).toMatchObject({ discountPercent: 8.11, lineTotalMinor: 680000 });
    const b = priceLine({ description: "Block mortar", quantity: 12.5, listPriceMinor: 30000, discountPercent: 10 });
    expect(b).toMatchObject({ unitPriceMinor: 27000, discountPercent: 10, lineTotalMinor: 337500 });
    expect(totalsOf([a, b], 0.05)).toEqual({ subtotalMinor: 1017500, discountMinor: 97500, vatRate: 0.05, vatMinor: 50875, totalMinor: 1068375, maxDiscountPercent: 10 });
  });

  it("does not call a price above the list a discount", () => {
    expect(priceLine({ description: "x", quantity: 1, listPriceMinor: 1000, unitPriceMinor: 1200 }).discountPercent).toBe(0);
  });
});

describe("approval rules", () => {
  const line = (unit: number, min?: number) => priceLine({ description: "Plaster", quantity: 10, listPriceMinor: 1000, unitPriceMinor: unit, minPriceMinor: min });
  const quote = (unit: number, min?: number, over: Partial<typeof terms> = {}) => {
    const lines = [line(unit, min)];
    return { lines, ...totalsOf(lines, 0.05), ...terms, ...over };
  };

  it("asks a manager above the discount limit, below the minimum price and for changed terms", () => {
    expect(approvalReasons(quote(960), settings, null, money)).toEqual([]);
    expect(approvalReasons(quote(900), settings, null, money)).toEqual(["Discount of 10% is above the 5% limit"]);
    expect(approvalReasons(quote(900), settings, 12, money)).toEqual([]);
    expect(approvalReasons(quote(980, 990), settings, null, money)).toEqual(["Plaster at AED 9.80 is below its minimum price of AED 9.90"]);
    expect(approvalReasons(quote(1000, undefined, { paymentTerms: "60 days credit" }), settings, null, money)).toEqual(['Payment terms differ from the standard: "60 days credit"']);
  });

  it("can be switched off, and each rule is a setting", () => {
    const off = applySettingsPatch(settings, { approvals: { enabled: false } });
    expect(approvalReasons(quote(500), off, null, money)).toEqual([]);
    const totalOnly = applySettingsPatch(settings, { approvals: { discountAbovePercent: null, totalAboveMinor: 5000 } });
    expect(approvalReasons(quote(500), totalOnly, null, money)).toEqual(["Total of AED 52.50 is above AED 50.00"]);
    expect(totalOnly.approvals.allowSelfApproval).toBe(false);
  });

  it("lets only a manager decide, and not on their own quotation unless allowed", () => {
    const asked = { approval: { reasons: ["x"], state: "pending" as const, requestedAt: "", requestedByName: "Ali", requestedByMemberId: "m1" } };
    expect(mayDecide({ name: "Sara", role: "manager", memberId: "m2" }, asked, settings, { hasManager: true })).toEqual({ ok: true });
    expect(mayDecide({ name: "Ali", role: "manager", memberId: "m1" }, asked, settings, { hasManager: true })).toMatchObject({ ok: false, reason: expect.stringContaining("another manager") });
    expect(mayDecide({ name: "Rep", role: "agent", memberId: "m3" }, asked, settings, { hasManager: true })).toMatchObject({ ok: false });
    expect(mayDecide({ name: "Boss", role: "owner", userId: "u1" }, asked, settings, { hasManager: true })).toMatchObject({ ok: false, reason: "only a sales manager can approve quotations" });
    expect(mayDecide({ name: "Boss", role: "owner", userId: "u1" }, asked, settings, { hasManager: false })).toEqual({ ok: true });
    const open = applySettingsPatch(settings, { approvals: { allowSelfApproval: true, approvers: "managers_and_owner" } });
    expect(mayDecide({ name: "Ali", role: "manager", memberId: "m1" }, asked, open, { hasManager: true })).toEqual({ ok: true });
    expect(mayDecide({ name: "Boss", role: "owner", userId: "u1" }, asked, open, { hasManager: true })).toEqual({ ok: true });
  });

  it("counts working hours only", () => {
    // Thursday 17:00 to Friday 10:00 in Dubai: one hour on Thursday, two on Friday.
    const from = new Date("2026-12-17T13:00:00Z");
    const to = new Date("2026-12-18T06:00:00Z");
    expect(workingHoursBetween(from, to, settings, "Asia/Dubai")).toBe(3);
    // Sunday is off by default.
    expect(workingHoursBetween(new Date("2026-12-20T05:00:00Z"), new Date("2026-12-20T12:00:00Z"), settings, "Asia/Dubai")).toBe(0);
  });
});

describe("sales settings", () => {
  it("lays the company's choices over the business type's, one level deep", () => {
    const s = salesSettings({ sales: { approvals: { discountAbovePercent: 5 }, stages: ["New", "Quoted"] } }, { sales: { approvals: { allowSelfApproval: true } } });
    expect(s.approvals).toMatchObject({ discountAbovePercent: 5, allowSelfApproval: true, approvers: "managers" });
    expect(s.stages).toEqual(["New", "Quoted"]);
  });

  it("falls back to the defaults when a stored value is broken", () => {
    expect(salesSettings({}, { sales: { stages: "nonsense" } }).stages).toEqual(["New", "Qualified", "Quoted", "Negotiation"]);
  });
});
