import { describe, expect, it } from "vitest";
import { priceOf, tokenCostUsd } from "./prices";
import { countChats } from "./usage.service";

const at = (iso: string) => new Date(iso);

describe("usage: counting chats", () => {
  const from = at("2026-12-01T00:00:00Z");

  it("opens a chat with a customer message and keeps it for 24 hours", () => {
    expect(countChats([], from)).toBe(0);
    expect(countChats([at("2026-12-03T10:00:00Z")], from)).toBe(1);
    // Ten messages in one evening are one chat; the next morning is still the same chat.
    expect(countChats([at("2026-12-03T10:00:00Z"), at("2026-12-03T10:05:00Z"), at("2026-12-03T22:00:00Z"), at("2026-12-04T09:59:59Z")], from)).toBe(1);
    // Exactly 24 hours after the chat opened, a message opens a new one.
    expect(countChats([at("2026-12-03T10:00:00Z"), at("2026-12-04T10:00:00Z")], from)).toBe(2);
    // The window runs from the message that opened the chat, not from the last message.
    expect(countChats([at("2026-12-03T10:00:00Z"), at("2026-12-04T09:00:00Z"), at("2026-12-04T11:00:00Z")], from)).toBe(2);
  });

  it("does not count again a chat that opened just before the period", () => {
    // Opened at 23:00 on the last day of November: the messages after midnight belong to it.
    expect(countChats([at("2026-11-30T23:00:00Z"), at("2026-12-01T00:30:00Z"), at("2026-12-01T08:00:00Z")], from)).toBe(0);
    expect(countChats([at("2026-11-30T23:00:00Z"), at("2026-12-01T00:30:00Z"), at("2026-12-01T23:30:00Z")], from)).toBe(1);
  });
});

describe("usage: model prices", () => {
  it("prices the models the assistant runs on and nothing it does not know", () => {
    expect(priceOf("claude-opus-5-5")).toEqual({ input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 });
    // A newer model with a similar name is not costed at the older one's price.
    expect(priceOf("claude-opus-5-6")).toBeUndefined();
    expect(priceOf("claude-opus-5-5-20261001")).toEqual(priceOf("claude-opus-5-5"));
    // "claude-opus-5-5" must not be read as "claude-opus-5", and a dated id is the same model.
    expect(priceOf("claude-opus-5")?.input).toBe(5);
    expect(priceOf("claude-opus-5-5-20260901")?.input).toBe(4);
    expect(priceOf("claude-sonnet-5-5")).toEqual({ input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 });
    expect(priceOf("unknown")).toBeUndefined();
    expect(priceOf("gpt-4o")).toBeUndefined();
  });

  it("charges cached tokens at their own rates", () => {
    const opus = priceOf("claude-opus-5-5")!;
    expect(tokenCostUsd(opus, { inputTokens: 1_000_000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBeCloseTo(4);
    expect(tokenCostUsd(opus, { inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 100_000 })).toBeCloseTo(6.7);
  });
});
