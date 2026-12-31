import { describe, expect, it } from "vitest";
import { blueprints } from "./index";

describe("product groups", () => {
  it("sells Sales Desk and Distributors as enterprise services, and every other business type as a small business tool", () => {
    const groups = Object.fromEntries(Object.values(blueprints).map((b) => [b.id, b.productGroup]));
    expect(groups).toEqual({
      restaurant: "small_business",
      grocery: "small_business",
      retail: "small_business",
      salon: "small_business",
      sports: "small_business",
      resort: "small_business",
      academy: "small_business",
      events: "small_business",
      travel: "small_business",
      sales: "enterprise",
      distributor: "enterprise",
    });
  });
});
