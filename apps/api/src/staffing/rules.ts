import type { EventRules, RoleNeed } from "./types";

const ROLE_LABELS: Record<string, Record<string, string>> = {
  barista: { en: "Barista", ar: "باريستا" },
  assistant: { en: "Assistant", ar: "مساعد" },
  driver: { en: "Driver", ar: "سائق" },
  supervisor: { en: "Supervisor", ar: "مشرف" },
  setup_coordinator: { en: "Setup coordinator", ar: "منسق التجهيز" },
};

/** "Barista" for a known role in the reader's language; any other role reads as it was typed. */
export function roleLabel(role: string, language = "en"): string {
  const known = ROLE_LABELS[role];
  if (known) return known[language] ?? known.en!;
  const words = role.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A role as stored: lower case, words joined by "_". */
export const roleId = (raw: string): string => raw.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_|_$/g, "");

const whole = (v: unknown, fallback: number, min: number, max: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback);

/** The business's event rules: its own settings over the blueprint's, with every value checked. */
export function eventRules(blueprintSettings: Record<string, unknown>, tenantSettings: Record<string, unknown>): EventRules {
  const base = (blueprintSettings.events ?? {}) as Record<string, unknown>;
  const own = (tenantSettings.events ?? {}) as Record<string, unknown>;
  const raw = { ...base, ...own };
  const roles = (Array.isArray(raw.roles) ? raw.roles : []).filter((r): r is string => typeof r === "string").map(roleId).filter(Boolean);
  const staffing: EventRules["staffing"] = {};
  for (const [offeringId, need] of Object.entries((raw.staffing ?? {}) as Record<string, unknown>)) {
    if (!need || typeof need !== "object") continue;
    const clean: Record<string, number> = {};
    for (const [role, count] of Object.entries(need as Record<string, unknown>)) {
      const n = whole(count, 0, 0, 50);
      if (n > 0 && roleId(role)) clean[roleId(role)] = n;
    }
    staffing[offeringId] = clean;
  }
  return {
    depositPercent: whole(raw.depositPercent, 50, 0, 100),
    setupMinutes: whole(raw.setupMinutes, 60, 0, 600),
    dismantleMinutes: whole(raw.dismantleMinutes, 30, 0, 600),
    inviteExpiryMinutes: whole(raw.inviteExpiryMinutes, 180, 5, 7 * 24 * 60),
    allocateOn: raw.allocateOn === "confirmed" ? "confirmed" : "request",
    assign: raw.assign === "owner" ? "owner" : "invite",
    digestHour: whole(raw.digestHour, 7, 0, 23),
    roles: [...new Set(roles)],
    staffing,
  };
}

/** Who a package needs. A package nobody has set up yet needs one person of the first role. */
export function requirementsFor(rules: EventRules, offeringId: string): RoleNeed[] {
  const set = rules.staffing[offeringId];
  if (!set) return rules.roles[0] ? [{ role: rules.roles[0], count: 1 }] : [];
  const known = rules.roles.filter((r) => set[r]);
  const extra = Object.keys(set).filter((r) => !rules.roles.includes(r));
  return [...known, ...extra].map((role) => ({ role, count: set[role]! }));
}

/** The advance payment for a total, rounded to the whole currency unit below. */
export const depositFor = (totalMinor: number, percent: number): number => Math.floor((totalMinor * percent) / 100 / 100) * 100;
