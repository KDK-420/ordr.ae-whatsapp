import { describe, expect, it } from "vitest";
import { grocery } from "./grocery";
import { restaurant } from "./restaurant";

describe("grocery blueprint", () => {
  it("takes orders in conversation and is paid on delivery", () => {
    expect(grocery.id).toBe("grocery");
    expect(grocery.offeringType).toBe("product");
    expect(grocery.fulfillmentTypes).toEqual(["delivery", "pickup"]);
    const settings = grocery.settings as Record<string, unknown>;
    expect(settings.conversationStyle).toBe("natural");
    expect(settings.paymentMethods).toEqual(["cash"]);
  });

  it("moves an order through the same steps as a restaurant, so the order board is the same", () => {
    expect(grocery.orderStates).toEqual(restaurant.orderStates);
  });
});
