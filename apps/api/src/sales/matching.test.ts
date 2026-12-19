import { describe, expect, it } from "vitest";
import { domainOf, matchKeys, nameKey, phoneKey, rankMatches, similarity } from "./matching";
import type { SalesAccount, SalesContact } from "./types";

const account = (id: string, name: string, extra: Partial<SalesAccount> = {}): SalesAccount => ({ id, tenantId: "t", name, nameKey: nameKey(name), type: "company", tags: [], lastActivityAt: "2026-01-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z", ...extra });
const contact = (id: string, accountId: string, extra: Partial<SalesContact> = {}): SalesContact => ({ id, tenantId: "t", accountId, name: "Someone", phones: [], createdAt: "2026-01-01T00:00:00.000Z", ...extra });

describe("sales matching", () => {
  it("reads the same company through legal endings, case and punctuation", () => {
    expect(nameKey("Al Fajr Contracting L.L.C.")).toBe(nameKey("AL-FAJR CONTRACTING LLC"));
    expect(nameKey("Bin Ali & Sons Co.")).toBe("bin ali sons");
    expect(nameKey("General Trading LLC")).toBe("general trading llc");
  });

  it("takes a domain from a website or a work email, never from a public mail host", () => {
    expect(domainOf("https://www.Alfa.ae/contact")).toBe("alfa.ae");
    expect(domainOf("omar@alfa.ae")).toBe("alfa.ae");
    expect(domainOf("omar@gmail.com")).toBeNull();
    expect(domainOf("not a site")).toBeNull();
  });

  it("writes phone numbers one way", () => {
    expect(phoneKey("+971 50 123 4567")).toBe("971501234567");
    expect(phoneKey("050 123 4567")).toBe("971501234567");
    expect(phoneKey("00971-50-1234567")).toBe("971501234567");
    expect(phoneKey("12")).toBeNull();
  });

  it("is certain on a shared phone, email, tax number or domain and only likely on a similar name", () => {
    const alfa = account("a1", "Alfa Contracting LLC", { domain: "alfa.ae" });
    const beta = account("a2", "Beta Building Materials");
    const alpha = account("a3", "Alpha Contracting Co");
    const omar = contact("c1", "a2", { name: "Omar", phones: ["971501234567"] });
    const facts = { company: "ALFA Contracting", email: "sara@alfa.ae", phones: ["050 123 4567"] };
    const keys = matchKeys(facts);
    expect(keys).toMatchObject({ nameKeys: ["alfa contracting"], domains: ["alfa.ae"], phones: ["971501234567"] });
    const ranked = rankMatches(facts, { accounts: [alfa], contacts: [omar] }, [beta, alpha]);
    expect(ranked.map((m) => [m.account.id, m.strength])).toEqual([["a1", "same"], ["a2", "same"], ["a3", "likely"]]);
    expect(ranked[0]!.reasons).toEqual(["same website or email domain (alfa.ae)", "same company name"]);
    expect(ranked[1]!.contacts[0]!.name).toBe("Omar");
  });

  it("does not call unrelated names alike", () => {
    expect(similarity(nameKey("Alfa Contracting"), nameKey("Gulf Steel Industries"))).toBeLessThan(0.5);
    expect(rankMatches({ company: "Gulf Steel Industries" }, { accounts: [], contacts: [] }, [account("a1", "Alfa Contracting")])).toEqual([]);
  });

  it("sees through spacing in names written from Arabic, as a likely match and never a certain one", () => {
    const noor = account("a1", "Al Noor Contracting LLC");
    for (const written of ["Alnoor Contracting", "Alnoor Contracting and Maintenance"]) {
      const found = rankMatches({ company: written }, { accounts: [], contacts: [] }, [noor]);
      expect(found.map((m) => m.account.id), written).toEqual(["a1"]);
    }
    // "Al-Noor ... Est" has the very same words once the dash and the legal ending are gone.
    expect(nameKey("Al-Noor Contracting Est")).toBe(noor.nameKey);
    expect(rankMatches({ company: "Alnoor Contracting" }, { accounts: [], contacts: [] }, [noor])[0]!.strength).toBe("likely");
    expect(rankMatches({ company: "Marina Steel" }, { accounts: [], contacts: [] }, [account("a2", "Marina Bay Contracting")])).toEqual([]);
  });

  it("keeps a demo number whole and strips the 00 some people dial first", () => {
    expect(matchKeys({ phones: ["0005550201", "00971 50 123 4567", "050 123 4567", "+971501234567"] }).phones).toEqual(["0005550201", "971501234567"]);
  });
});
