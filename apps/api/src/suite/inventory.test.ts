import { describe, expect, it } from "vitest";
import type { Order, OrderItem } from "@ordr/domain";
import { usageOf } from "./inventory.service";
import type { RecipeLine } from "./types";

/**
 * What a sale takes off the shelf. A grocery keeps one stock item per product, so its recipe is
 * one-for-one and the amount sold is the line's own measure; a restaurant's recipe turns a count
 * of drinks into cups and syrup.
 */

const line = (o: Partial<OrderItem> & { offeringId: string }): OrderItem => ({
  title: "",
  quantity: 1,
  unitPriceMinor: 0,
  modifiers: [],
  lineTotalMinor: 0,
  ...o,
});

const recipe = (offeringId: string, stockItemId: string, quantity: number): RecipeLine => ({
  id: `rec_${offeringId}_${stockItemId}`,
  tenantId: "ten_1",
  offeringId,
  stockItemId,
  quantity,
  appliesTo: "all",
});

const order = (items: OrderItem[], fulfillmentType = "pickup"): Pick<Order, "items" | "fulfillmentType"> => ({ items, fulfillmentType });

describe("what a sale takes off the shelf", () => {
  it("takes the weight off a weighed line, not one of it", () => {
    const sold = usageOf(order([line({ offeringId: "apples", quantity: 1, measure: 0.385, measureUnit: "kg" })]), [recipe("apples", "stock_apples", 1)]);
    expect(sold.get("stock_apples")).toBe(0.385);
  });

  it("still counts a line that is counted", () => {
    const sold = usageOf(order([line({ offeringId: "plate", quantity: 3 })]), [recipe("plate", "stock_plate", 1)]);
    expect(sold.get("stock_plate")).toBe(3);
  });

  it("adds a weighed line and a counted one of the same product together", () => {
    const sold = usageOf(
      order([line({ offeringId: "apples", quantity: 1, measure: 0.5, measureUnit: "kg" }), line({ offeringId: "apples", quantity: 2 })]),
      [recipe("apples", "stock_apples", 1)],
    );
    expect(sold.get("stock_apples")).toBe(2.5);
  });

  it("multiplies a recipe by the amount sold, so half a kilo of a two-for-one product is one", () => {
    const sold = usageOf(order([line({ offeringId: "mix", quantity: 1, measure: 0.5, measureUnit: "kg" })]), [recipe("mix", "stock_nuts", 2)]);
    expect(sold.get("stock_nuts")).toBe(1);
  });

  it("takes nothing for a product with no recipe", () => {
    expect(usageOf(order([line({ offeringId: "untracked", quantity: 4 })]), []).size).toBe(0);
  });
});
