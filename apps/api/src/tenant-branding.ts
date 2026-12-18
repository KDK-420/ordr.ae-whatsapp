/**
 * How a business shows itself: its own logo, or its name (or a short text) when it has no logo.
 * The chosen logo is also the shop's `theme.logoUrl`, so the dashboard, the public store and the
 * staff sign-in page all show the same mark. `logoUrl` here remembers the last upload, so switching
 * to text and back does not need a new upload.
 */
export interface Branding {
  mode: "logo" | "text";
  /** The uploaded logo; empty when none. */
  logoUrl: string;
  /** Shown instead of a logo in text mode; empty means the business name. */
  text: string;
}

export const MAX_BRAND_TEXT = 40;

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** A business's branding from its stored settings. Older shops without a choice use their store logo if they have one. */
export function brandingSettings(settings: Record<string, unknown>): Branding {
  const raw = (settings.branding && typeof settings.branding === "object" ? settings.branding : {}) as Record<string, unknown>;
  const theme = (settings.theme && typeof settings.theme === "object" ? settings.theme : {}) as Record<string, unknown>;
  const themeLogo = str(theme.logoUrl);
  const logoUrl = str(raw.logoUrl) || themeLogo;
  const mode = raw.mode === "logo" || raw.mode === "text" ? raw.mode : themeLogo ? "logo" : "text";
  return { mode, logoUrl, text: str(raw.text).slice(0, MAX_BRAND_TEXT) };
}

/** What the dashboard shows: the logo to draw (none in text mode), the text to write, and whether the owner has chosen yet. */
export function brandingView(settings: Record<string, unknown>, name: string): { mode: Branding["mode"]; logoUrl: string | null; text: string; chosen: boolean } {
  const b = brandingSettings(settings);
  return { mode: b.mode, logoUrl: b.mode === "logo" && b.logoUrl ? b.logoUrl : null, text: b.text || name, chosen: !!settings.branding };
}

/** The settings to write for a new branding choice: the branding itself and the store theme's logo kept in step. */
export function brandingPatch(settings: Record<string, unknown>, next: Branding): Record<string, unknown> {
  const theme = { ...((settings.theme && typeof settings.theme === "object" ? settings.theme : {}) as Record<string, unknown>) };
  if (next.mode === "logo" && next.logoUrl) theme.logoUrl = next.logoUrl;
  else delete theme.logoUrl;
  return { branding: { mode: next.mode, logoUrl: next.logoUrl, text: next.text.slice(0, MAX_BRAND_TEXT) }, theme };
}
