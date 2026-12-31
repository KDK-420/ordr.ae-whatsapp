import { describe, expect, it } from "vitest";
import { travel } from "./travel";

describe("travel blueprint", () => {
  it("prices a request before it can be approved, and lets the team quote again", () => {
    const on = (from: string) => travel.orderStates.transitions.filter((t) => t.from === from).map((t) => `${t.on}>${t.to}`);
    expect(travel.orderStates.initial).toBe("requested");
    expect(on("requested")).toEqual(["quote>quoted", "complete>completed", "reject>rejected", "cancel>cancelled"]);
    expect(on("quoted")).toContain("quote>quoted");
    expect(on("quoted")).toContain("approve>approved");
    expect(travel.dashboardModules).toContain("travel");
    expect(travel.settings.conversationStyle).toBe("natural");
  });
});
