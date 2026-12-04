import { describe, expect, it } from "vitest";
import { brief, toActions } from "./actions";

describe("assistant actions for the inbox", () => {
  it("keeps the outcome and drops ids and the advice written for the assistant", () => {
    expect(brief("Saved Mohammed (participant_id p_1, born 2017).")).toBe("Saved Mohammed (born 2017).");
    expect(brief("Saved Sara (participant_id p_2).")).toBe("Saved Sara.");
    expect(brief("Held (hold_id h_9) until 17:05: Trial lesson with Coach Omar, Mon 7 Dec, 16:00, free. Ask the customer to confirm.")).toBe("Held until 17:05: Trial lesson with Coach Omar, Mon 7 Dec, 16:00, free.");
    expect(brief("Booked. Booking number 12, Trial lesson with Coach Omar, Mon 7 Dec, 16:00, total AED 0.00. Status: Confirmed. Tell the customer where to come: Sports Hall.")).toBe("Booked. Booking number 12, Trial lesson with Coach Omar, Mon 7 Dec, 16:00, total AED 0.00. Status: Confirmed.");
    expect(brief("x".repeat(500))).toHaveLength(200);
  });

  it("lists actions oldest first and leaves look-ups out", () => {
    const run = { tenantId: "t", conversationId: "c", channel: "whatsapp", model: "m", memoryIds: [], inputTokens: 0, outputTokens: 0, durationMs: 0, outcome: "replied" as const };
    const actions = toActions([
      { ...run, id: "b", createdAt: "2026-12-04T10:05:00.000Z", tools: [{ name: "my_class_bookings", input: {}, ok: true, ms: 1 }, { name: "cancel_class_booking", input: {}, ok: false, ms: 1, result: "Not possible: not found." }] },
      { ...run, id: "a", createdAt: "2026-12-04T10:00:00.000Z", tools: [{ name: "book_class", input: {}, ok: true, ms: 1 }] },
    ]);
    expect(actions).toEqual([
      { id: "a:0", at: "2026-12-04T10:00:00.000Z", tool: "book_class", label: "Book a class place", ok: true },
      { id: "b:0", at: "2026-12-04T10:05:00.000Z", tool: "cancel_class_booking", label: "Cancel a class place", ok: false, result: "Not possible: not found." },
    ]);
  });
});
