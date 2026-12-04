import { describe, expect, it } from "vitest";
import { academy, blueprints, salon } from "./index";

describe("academy blueprint", () => {
  it("is registered, books coaches on the spot and turns the classes module on", () => {
    expect(blueprints.academy).toBe(academy);
    expect(academy.offeringType).toBe("service");
    expect(academy.orderStates.initial).toBe("confirmed");
    expect(academy.orderStates.states).not.toContain("requested");
    expect(academy.dashboardModules).toEqual(expect.arrayContaining(["calendar", "resources", "classes"]));
    expect(academy.settings).toMatchObject({ bufferMinutes: 0, maxAdvanceDays: 30, conversationStyle: "natural" });
    expect(academy.flows.map((f) => f.id).sort()).toEqual(["book_class", "book_service", "language", "main_menu", "my_bookings", "photos", "talk_to_us"]);
  });

  it("offers a group class, a lesson with a coach and the customer's bookings in the guided menu", () => {
    const welcome = academy.flows.find((f) => f.id === "main_menu")!.nodes.find((n) => n.id === "welcome") as { input: { options: Array<{ id: string; title: { en: string } }> } };
    expect(welcome.input.options.map((o) => o.title.en)).toEqual(["Book a class", "Trial or private", "My bookings"]);
    // WhatsApp cuts button titles at 20 characters.
    for (const o of welcome.input.options) for (const title of Object.values(o.title)) expect(title.length).toBeLessThanOrEqual(20);
  });
  it("uses lesson and coach wording in the booking steps it shares with the salon", () => {
    const flow = academy.flows.find((f) => f.id === "book_service")!;
    const prompt = (id: string) => (flow.nodes.find((n) => n.id === id) as { prompt?: { en: string }; text?: { en: string } });
    expect(prompt("pick_service").prompt!.en).toBe("Which lesson would you like?");
    expect(prompt("pick_staff").prompt!.en).toContain("which coach");
    expect(prompt("no_staff").text!.en).toContain("No coach is available");
    // The salon keeps its own words.
    expect((salon.flows.find((f) => f.id === "book_service")!.nodes.find((n) => n.id === "pick_service") as { prompt: { en: string } }).prompt.en).toBe("Which service would you like?");
  });
});
