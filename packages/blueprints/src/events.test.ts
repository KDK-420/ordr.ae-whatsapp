import { FlowRunner, MapActionRegistry } from "@ordr/flow-schema";
import type { InboundContent, OutboundMessage } from "@ordr/whatsapp";
import { describe, expect, it } from "vitest";
import { blueprints, events } from "./index";

function body(m: OutboundMessage | undefined): string {
  if (!m) return "";
  if (m.type === "text") return m.text.body;
  if (m.type === "interactive" && "body" in m.interactive) return m.interactive.body.text;
  return m.type;
}

function stubActions(calls: Array<Record<string, unknown>> = []) {
  return new MapActionRegistry()
    .register("event.packages", async () => [{ id: "pkg_100", title: "100 cups", description: "AED 1,600.00 · 5 hours" }])
    .register("event.price_list", async () => ({ text: "100 cups, 5 hours: AED 1,600.00" }))
    .register("event.date", async (params) => {
      if (String(params.text).includes("1999")) throw new Error("too soon");
      return { id: "2026-12-20", title: "Sun 20 Dec" };
    })
    .register("event.slots", async () => [{ id: "2026-12-20T14:00:00.000Z|res_station_1", title: "18:00" }])
    .register("event.quote", async () => ({ text: "100 cups on Sun 20 Dec, 18:00 to 23:00. Total AED 1,600.00, advance payment AED 800.00." }))
    .register("event.create", async (params) => {
      calls.push(params);
      return { id: "ord_1", number: 42, text: "Request #42 received." };
    })
    .register("event.upcoming", async () => ({ count: 0, rows: [], text: "" }));
}

const actionCtx = { tenantId: "t1", customer: { id: "c1", waId: "971500000001", name: "Noor" } };
const context = { tenant: { name: "Demo Events" }, customer: { name: "Noor" } };
const btn = (id: string): InboundContent => ({ kind: "button", id, title: id });
const row = (id: string, title = id): InboundContent => ({ kind: "list", id, title });
const say = (text: string): InboundContent => ({ kind: "text", text });

describe("events blueprint", () => {
  it("is registered: an event starts as a request and has a team to staff", () => {
    expect(blueprints.events).toBe(events);
    expect(events.flows.map((f) => f.id).sort()).toEqual(["book_event", "language", "main_menu", "my_bookings", "packages", "photos", "talk_to_us"]);
    expect(events.offeringType).toBe("service");
    // An event is at the venue; the shop beside it also takes pickup, delivery and dine-in. The first one is what an event uses.
    expect(events.fulfillmentTypes).toEqual(["at_venue", "pickup", "delivery", "dine_in"]);
    expect(events.shopOrderStates?.initial).toBe("placed");
    expect(events.shopOrderStates?.states).toContain("preparing");
    expect(events.orderStates.initial).toBe("requested");
    expect(events.orderStates.transitions).toContainEqual({ from: "confirmed", to: "in_progress", on: "begin" });
    expect(events.dashboardModules).toContain("staffing");
    expect(events.settings).toMatchObject({ maxAdvanceDays: 365, conversationStyle: "natural", events: { depositPercent: 50, allocateOn: "request" } });
  });

  it("takes an event request step by step and passes every detail on", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const runner = new FlowRunner(events, stubActions(calls));
    let r = await runner.start("main_menu", { language: "en", context }, actionCtx);
    expect(JSON.stringify(r.outbound[0])).toContain("Book an event");

    r = await runner.resume(r.session!, btn("book"), actionCtx);
    expect(body(r.outbound[0])).toBe("Which package would you like?");
    r = await runner.resume(r.session!, row("pkg_100", "100 cups"), actionCtx);
    expect(body(r.outbound[0])).toContain("date of your event");

    // A date we cannot take asks again instead of ending the chat.
    r = await runner.resume(r.session!, say("01/01/1999"), actionCtx);
    expect(r.outbound.map(body).join("\n")).toContain("could not take that date");
    r = await runner.resume(r.session!, say("20/12/2026"), actionCtx);
    expect(body(r.outbound[0])).toBe("Sun 20 Dec: when should service start?");

    r = await runner.resume(r.session!, btn("evening"), actionCtx);
    expect(body(r.outbound[0])).toBe("Pick the time service starts:");
    r = await runner.resume(r.session!, row("2026-12-20T14:00:00.000Z|res_station_1", "18:00"), actionCtx);
    expect(body(r.outbound[0])).toBe("Which emirate is the event in?");
    r = await runner.resume(r.session!, row("dubai", "Dubai"), actionCtx);
    expect(body(r.outbound[0])).toContain("venue name and area");
    r = await runner.resume(r.session!, say("Marina Hall, Dubai Marina"), actionCtx);
    expect(body(r.outbound[0])).toBe("What kind of event is it?");
    r = await runner.resume(r.session!, row("wedding", "Wedding"), actionCtx);
    expect(body(r.outbound[0])).toContain("advance payment AED 800.00");

    r = await runner.resume(r.session!, btn("confirm"), actionCtx);
    expect(body(r.outbound[0])).toBe("Request #42 received.");
    expect(calls).toEqual([{ packageId: "pkg_100", slotId: "2026-12-20T14:00:00.000Z|res_station_1", emirate: "Dubai", venue: "Marina Hall, Dubai Marina", eventType: "Wedding" }]);
  });

  it("answers in Arabic and shows the price list from the menu", async () => {
    const runner = new FlowRunner(events, stubActions());
    let r = await runner.start("main_menu", { language: "ar", context }, actionCtx);
    expect(JSON.stringify(r.outbound[0])).toContain("احجز لمناسبة");
    r = await runner.resume(r.session!, btn("packages"), actionCtx);
    expect(r.outbound.map(body).join("\n")).toContain("100 cups, 5 hours");
  });
});
