import { describe, expect, it } from "vitest";
import { getBlueprint } from "./index";
import { sales } from "./sales";

describe("sales blueprint", () => {
  it("parses and is registered", () => {
    expect(sales.id).toBe("sales");
    expect(getBlueprint("sales")).toBe(sales);
    expect(sales.dashboardModules).toEqual(["sales", "catalog", "inbox"]);
    expect(sales.flows.map((f) => f.id)).toContain("main_menu");
  });

  it("ships one-level manager approval with no self-approval as the default", () => {
    const s = (sales.settings as { sales: { approvals: Record<string, unknown> } }).sales;
    expect(s.approvals).toMatchObject({ enabled: true, approvers: "managers", allowSelfApproval: false, discountAbovePercent: 5 });
    expect((sales.settings as Record<string, unknown>).vatInclusive).toBe(false);
  });
});
