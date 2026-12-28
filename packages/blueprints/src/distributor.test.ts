import { describe, expect, it } from "vitest";
import { distributor } from "./distributor";
import { getBlueprint } from "./index";

describe("distributor blueprint", () => {
  it("parses and is registered", () => {
    expect(distributor.id).toBe("distributor");
    expect(getBlueprint("distributor")).toBe(distributor);
    expect(distributor.dashboardModules).toEqual(["orderdesk"]);
    expect(distributor.flows.map((f) => f.id)).toContain("main_menu");
  });

  it("answers a WhatsApp message by handing it to the order team", () => {
    const menu = distributor.flows.find((f) => f.id === distributor.entryFlow)!;
    expect(menu.nodes[0]).toMatchObject({ type: "handoff" });
  });
});
