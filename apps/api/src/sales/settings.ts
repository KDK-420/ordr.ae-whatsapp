import { z } from "zod";

/**
 * How one company runs its Sales Desk. The business type ships the defaults; a company's own
 * choices are kept under `settings.sales` on the tenant and laid over them.
 */

const Label = z.string().trim().min(1).max(40);

export const ApprovalSettingsSchema = z.object({
  /** Off: every quotation can be sent without a manager. */
  enabled: z.boolean().default(true),
  /** A manager is asked when any line is discounted by more than this. Null: discounts never need approval. */
  discountAbovePercent: z.number().min(0).max(100).nullable().default(5),
  /** A manager is asked when the quotation total (with VAT) is above this. Null: no limit. */
  totalAboveMinor: z.number().int().min(0).max(100_000_000_000).nullable().default(null),
  /** A manager is asked when a line is priced below the product's minimum price. */
  belowMinimumPrice: z.boolean().default(true),
  /** A manager is asked when the payment or delivery terms differ from the standard ones. */
  changedTerms: z.boolean().default(true),
  /** Who may approve: the sales managers, or the managers and the company owner. */
  approvers: z.enum(["managers", "managers_and_owner"]).default("managers"),
  /** Whether a manager may approve a quotation they prepared themselves. */
  allowSelfApproval: z.boolean().default(false),
  /** Working hours without an answer before the approvers are reminded. */
  reminderHours: z.number().int().min(1).max(72).default(2),
  /** Working hours without an answer before the stand-in and the other managers are asked. */
  escalateHours: z.number().int().min(1).max(240).default(8),
});
export type ApprovalSettings = z.infer<typeof ApprovalSettingsSchema>;

export const SalesSettingsSchema = z.object({
  /** The columns of the board for open enquiries, in order. Won and Lost are always there. */
  stages: z.array(Label).min(1).max(8).default(["New", "Qualified", "Quoted", "Negotiation"]),
  lostReasons: z.array(Label).max(12).default(["Price", "Chose a competitor", "Project cancelled", "No response", "Other"]),
  sources: z.array(Label).max(12).default(["Site visit", "Visiting card", "Referral", "Exhibition", "Phone call", "Website"]),
  /**
   * When a second person brings a customer that is already in the book:
   * first_owner keeps it with whoever registered it first; shared lets anyone add enquiries to it.
   */
  leadRule: z.enum(["first_owner", "shared"]).default("first_owner"),
  /** With first_owner: days without any activity after which someone else may take the customer. 0: never. */
  leadProtectionDays: z.number().int().min(0).max(730).default(90),
  approvals: ApprovalSettingsSchema.default(() => ApprovalSettingsSchema.parse({})),
  quotation: z
    .object({
      prefix: z.string().trim().regex(/^[A-Za-z0-9]{1,6}$/, "letters and digits, up to 6").default("QT"),
      validityDays: z.number().int().min(1).max(365).default(15),
      paymentTerms: z.string().trim().max(300).default("100% advance before delivery"),
      deliveryTerms: z.string().trim().max(300).default("Delivery within 3 working days of the confirmed order"),
      /** Printed at the foot of every quotation. */
      notes: z.string().trim().max(1000).default(""),
      /** The company's own details for the top of the quotation; address and phone come from the business profile. */
      trn: z.string().trim().max(30).default(""),
      email: z.string().trim().max(120).default(""),
      website: z.string().trim().max(120).default(""),
    })
    .default(() => ({ prefix: "QT", validityDays: 15, paymentTerms: "100% advance before delivery", deliveryTerms: "Delivery within 3 working days of the confirmed order", notes: "", trn: "", email: "", website: "" })),
  /** Days after which a new enquiry is due for a follow-up when nobody set a date. */
  followUpDays: z.number().int().min(1).max(60).default(3),
  /** Local hour the team gets its list for the day. */
  digestHour: z.number().int().min(0).max(23).default(8),
  /** Local hour the managers get the day's summary. */
  summaryHour: z.number().int().min(0).max(23).default(18),
  /** 0 is Sunday. Reminders and the morning list go out on these days only. */
  workingDays: z.array(z.number().int().min(0).max(6)).min(1).max(7).default([1, 2, 3, 4, 5, 6]),
  workingHours: z
    .object({ start: z.number().int().min(0).max(23), end: z.number().int().min(1).max(24) })
    .refine((h) => h.end > h.start, "the day must end after it starts")
    .default({ start: 8, end: 18 }),
});
export type SalesSettings = z.infer<typeof SalesSettingsSchema>;

/** What the dashboard may send: any part, each checked like the whole. */
export const SalesSettingsPatchSchema = SalesSettingsSchema.partial().extend({
  approvals: ApprovalSettingsSchema.partial().optional(),
  quotation: z
    .object({
      prefix: z.string().trim().regex(/^[A-Za-z0-9]{1,6}$/, "letters and digits, up to 6"),
      validityDays: z.number().int().min(1).max(365),
      paymentTerms: z.string().trim().max(300),
      deliveryTerms: z.string().trim().max(300),
      notes: z.string().trim().max(1000),
      trn: z.string().trim().max(30),
      email: z.string().trim().max(120),
      website: z.string().trim().max(120),
    })
    .partial()
    .optional(),
});
export type SalesSettingsPatch = z.infer<typeof SalesSettingsPatchSchema>;

const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** One level deep: a company that changed only its approval limit keeps the other approval defaults. */
function layered(base: Record<string, unknown>, over: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base, ...over };
  for (const key of ["approvals", "quotation", "workingHours"]) {
    const both = { ...record(base[key]), ...record(over[key]) };
    if (Object.keys(both).length) out[key] = both;
    else delete out[key];
  }
  return out;
}

/** The company's settings: its own choices over the business type's, over the built-in defaults. A broken value falls back, it never stops the desk. */
export function salesSettings(blueprintSettings: unknown, tenantSettings: unknown): SalesSettings {
  const merged = layered(record(record(blueprintSettings).sales), record(record(tenantSettings).sales));
  const parsed = SalesSettingsSchema.safeParse(merged);
  if (parsed.success) return parsed.data;
  const fromBlueprint = SalesSettingsSchema.safeParse(record(record(blueprintSettings).sales));
  return fromBlueprint.success ? fromBlueprint.data : SalesSettingsSchema.parse({});
}

/** The company's own `sales` settings after a change, ready to store. Throws ZodError on a bad value. */
export function applySettingsPatch(current: SalesSettings, patch: SalesSettingsPatch): SalesSettings {
  return SalesSettingsSchema.parse(layered(current as unknown as Record<string, unknown>, patch as Record<string, unknown>));
}

/** Money and tax, read from the same settings every business type uses. */
export function moneySettings(blueprintSettings: unknown, tenantSettings: unknown): { currency: string; vatRate: number } {
  const b = record(blueprintSettings);
  const t = record(tenantSettings);
  const currency = typeof t.currency === "string" ? t.currency : typeof b.currency === "string" ? b.currency : "AED";
  const rate = typeof t.vatRate === "number" ? t.vatRate : typeof b.vatRate === "number" ? b.vatRate : 0.05;
  return { currency, vatRate: rate >= 0 && rate < 1 ? rate : 0.05 };
}
