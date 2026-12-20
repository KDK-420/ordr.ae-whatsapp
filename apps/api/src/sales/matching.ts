import type { MatchKeys, SalesAccount, SalesContact } from "./types";
import { phoneDigits } from "./types";
import { isDemoWaId } from "../simulator/demo-number";

/**
 * Finding a customer that is already in the book. Exact facts (a phone number, an email, a tax
 * number, a website) are certain; a name alone is only likely, so it is shown as "possibly the
 * same" and a person decides.
 */

/** Words that say what kind of company it is, not which one. */
const LEGAL = new Set(["llc", "l.l.c", "fze", "fzc", "fzco", "fz", "ltd", "limited", "co", "company", "corp", "corporation", "inc", "est", "establishment", "wll", "psc", "pjsc", "plc", "group", "the", "and", "trading", "general", "international", "intl", "uae", "dubai", "abu", "dhabi", "sharjah", "ajman", "rak", "branch", "br", "dmcc", "sole", "proprietorship", "spc", "saoc", "gmbh", "pvt", "private"]);

/** Mail hosts anyone can have: sharing one says nothing about the company. */
const PUBLIC_MAIL = new Set(["gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com", "icloud.com", "me.com", "aol.com", "ymail.com", "msn.com", "protonmail.com", "proton.me", "mail.com", "gmx.com", "yahoo.co.uk", "hotmail.co.uk", "rediffmail.com", "eim.ae", "emirates.net.ae"]);

/** "Al Fajr Contracting L.L.C." and "AL-FAJR CONTRACTING LLC" give the same key. */
export function nameKey(name: string): string {
  const words = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/l\.l\.c\.?/g, " llc ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const kept = words.filter((w) => !LEGAL.has(w));
  // A company named only with such words ("General Trading LLC") keeps them, or every such company would match.
  return (kept.length ? kept : words).join(" ");
}

/** "https://www.Alfa.ae/contact" and "sales@alfa.ae" both give "alfa.ae"; null for a public mail host. */
export function domainOf(value: string | null | undefined): string | null {
  if (!value) return null;
  let v = value.trim().toLowerCase();
  if (!v) return null;
  if (v.includes("@")) v = v.split("@").pop()!;
  v = v.replace(/^[a-z]+:\/\//, "").replace(/^www\./, "").split(/[/?#:]/)[0]!;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v)) return null;
  return PUBLIC_MAIL.has(v) ? null : v;
}

export const emailKey = (email: string | null | undefined): string | null => {
  const v = email?.trim().toLowerCase();
  return v && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? v : null;
};

/** Digits only, 8 to 15 of them; a UAE mobile typed as 050… gets its country code. */
export function phoneKey(phone: string | null | undefined, defaultCountryCode = "971"): string | null {
  if (!phone) return null;
  let d = phoneDigits(phone.replace(/\p{Cf}/gu, ""));
  // Example people in a demo have numbers no phone can have; they stay as they are.
  if (isDemoWaId(d)) return d.length >= 8 && d.length <= 15 ? d : null;
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.length === 10 && d.startsWith("0")) d = defaultCountryCode + d.slice(1);
  else if (d.length === 9 && /^[5]/.test(d) && defaultCountryCode === "971") d = defaultCountryCode + d;
  return d.length >= 8 && d.length <= 15 ? d : null;
}

export const trnKey = (trn: string | null | undefined): string | null => {
  const d = trn?.replace(/\D/g, "") ?? "";
  return d.length >= 9 ? d : null;
};

export interface LeadFacts {
  company?: string | null;
  website?: string | null;
  trn?: string | null;
  contactName?: string | null;
  phones?: string[];
  email?: string | null;
}

/** The exact facts to look up for a lead. */
export function matchKeys(facts: LeadFacts): MatchKeys {
  const phones = [...new Set((facts.phones ?? []).flatMap((p) => phoneKey(p) ?? []))];
  const email = emailKey(facts.email);
  const domains = [...new Set([domainOf(facts.website), domainOf(facts.email)].flatMap((d) => d ?? []))];
  const key = facts.company ? nameKey(facts.company) : "";
  const trn = trnKey(facts.trn);
  return { nameKeys: key ? [key] : [], domains, trns: trn ? [trn] : [], phones, emails: email ? [email] : [] };
}

export type MatchStrength = "same" | "likely";

export interface AccountMatch {
  account: SalesAccount;
  strength: MatchStrength;
  /** What matched, in words a person can read. */
  reasons: string[];
  /** The people there whose phone or email matched. */
  contacts: SalesContact[];
}

/** How alike two name keys are, 0 to 1: shared word pairs (Dice), which forgives a typo and a swapped word. */
export function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const grams = (s: string): Map<string, number> => {
    const m = new Map<string, number>();
    const t = ` ${s} `;
    for (let i = 0; i < t.length - 1; i++) m.set(t.slice(i, i + 2), (m.get(t.slice(i, i + 2)) ?? 0) + 1);
    return m;
  };
  const ga = grams(a);
  const gb = grams(b);
  let shared = 0;
  let total = 0;
  for (const [g, n] of ga) {
    shared += Math.min(n, gb.get(g) ?? 0);
    total += n;
  }
  for (const n of gb.values()) total += n;
  return (2 * shared) / total;
}

/** A name this close is shown as "possibly the same". */
export const LIKELY_NAME = 0.82;

/**
 * Ranks the customers a lead may already be. `exact` are the rows the store found by an exact
 * fact; `others` are the rest of the book, searched by name only.
 */
export function rankMatches(facts: LeadFacts, exact: { accounts: SalesAccount[]; contacts: SalesContact[] }, others: SalesAccount[]): AccountMatch[] {
  const keys = matchKeys(facts);
  const byId = new Map<string, AccountMatch>();
  const hit = (account: SalesAccount, strength: MatchStrength, reason: string, contact?: SalesContact) => {
    const m = byId.get(account.id) ?? { account, strength, reasons: [], contacts: [] };
    if (strength === "same") m.strength = "same";
    if (!m.reasons.includes(reason)) m.reasons.push(reason);
    if (contact && !m.contacts.some((c) => c.id === contact.id)) m.contacts.push(contact);
    byId.set(account.id, m);
  };
  const accounts = new Map([...exact.accounts, ...others].map((a) => [a.id, a]));

  for (const c of exact.contacts) {
    const account = accounts.get(c.accountId);
    if (!account) continue;
    const phone = c.phones.find((p) => keys.phones.includes(p));
    if (phone) hit(account, "same", `same phone number (+${phone}, ${c.name})`, c);
    if (c.email && keys.emails.includes(c.email.toLowerCase())) hit(account, "same", `same email (${c.email}, ${c.name})`, c);
  }
  for (const a of exact.accounts) {
    if (a.trn && keys.trns.includes(a.trn.replace(/\D/g, ""))) hit(a, "same", "same tax registration number");
    if (a.domain && keys.domains.includes(a.domain)) hit(a, "same", `same website or email domain (${a.domain})`);
    if (keys.nameKeys.includes(a.nameKey)) hit(a, "same", "same company name");
  }
  const key = keys.nameKeys[0];
  if (key) {
    for (const a of accounts.values()) {
      if (byId.has(a.id) || a.nameKey === key) continue;
      // Names written from Arabic are spaced every which way ("Al Noor", "Alnoor", "Al-Noor"), so they are compared without spaces too.
      const [k, n] = [key.replace(/ /g, ""), a.nameKey.replace(/ /g, "")];
      const score = Math.max(similarity(key, a.nameKey), similarity(k, n));
      // One name inside the other ("Alfa Contracting" / "Alfa Contracting Fit Out") is worth a look too, when it is long enough to mean something.
      const contained = (key.length >= 6 && a.nameKey.length >= 6 && (a.nameKey.startsWith(`${key} `) || key.startsWith(`${a.nameKey} `))) || (k.length >= 8 && n.length >= 8 && (n.startsWith(k) || k.startsWith(n)));
      if (score >= LIKELY_NAME || contained) hit(a, "likely", `similar company name ("${a.name}")`);
    }
  }
  return [...byId.values()].sort((x, y) => Number(y.strength === "same") - Number(x.strength === "same") || y.reasons.length - x.reasons.length);
}
