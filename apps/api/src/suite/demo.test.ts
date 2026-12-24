import { describe, expect, it } from "vitest";
import { demoSettings, servesPublicPages } from "./types";

/**
 * The demo flag is the only thing standing between a retired prospect shop and the open web, so
 * what an absent or malformed setting means matters as much as what a set one does.
 */

describe("reading a tenant's demo state", () => {
  it("treats a shop that has saved nothing as an ordinary shop", () => {
    expect(demoSettings({})).toEqual({ isDemo: false, retired: false });
    expect(servesPublicPages({})).toBe(true);
  });

  it("does not take a demo flag from a value that is not an object", () => {
    for (const raw of [true, "yes", 1, [], null]) {
      expect(demoSettings({ demo: raw })).toEqual({ isDemo: false, retired: false });
      expect(servesPublicPages({ demo: raw })).toBe(true);
    }
  });

  it("reads a demo that is live, which is shown but still served", () => {
    expect(demoSettings({ demo: { isDemo: true } })).toEqual({ isDemo: true, retired: false });
    expect(servesPublicPages({ demo: { isDemo: true } })).toBe(true);
  });

  it("stops serving a retired demo", () => {
    expect(servesPublicPages({ demo: { isDemo: true, retired: true } })).toBe(false);
  });

  it("takes only a real true, never a truthy string or number", () => {
    expect(demoSettings({ demo: { isDemo: "true", retired: 1 } })).toEqual({ isDemo: false, retired: false });
    expect(servesPublicPages({ demo: { retired: "yes" } })).toBe(true);
  });

  it("can retire a shop that was never marked a demo, and that is still off", () => {
    // Retiring is the off switch; it does not depend on the banner having been on.
    expect(servesPublicPages({ demo: { retired: true } })).toBe(false);
  });
});
