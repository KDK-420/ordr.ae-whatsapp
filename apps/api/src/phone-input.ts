import { z } from "zod";

/**
 * A phone number as someone types or pastes it. Numbers copied from WhatsApp or Meta carry hidden
 * direction marks, odd spaces, dashes and brackets: those are tidied to single spaces, and what is
 * checked is that the rest is a number of 8 to 15 digits, as international numbers are.
 */
export const cleanPhone = (raw: string): string =>
  raw
    .replace(/\p{Cf}/gu, "")
    .replace(/[\s().\-‐-―]+/g, " ")
    .trim();

const isPhone = (clean: string): boolean => {
  if (!/^\+?[\d ]+$/.test(clean)) return false;
  const digits = clean.replace(/\D/g, "").length;
  return digits >= 8 && digits <= 15;
};

export const phoneInput = (message: string) => z.string().max(60).transform(cleanPhone).refine(isPhone, message);

/** The same, always written with its "+": "00971 50…" and "971 50…" become "+971 50…". */
export const displayPhoneInput = (message: string) => phoneInput(message).transform((s) => `+${s.replace(/^\+/, "").replace(/^00/, "")}`);
