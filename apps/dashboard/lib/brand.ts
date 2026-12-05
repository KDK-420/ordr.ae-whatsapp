/** A business's own logo, shown in the dashboard header next to its name. Keyed by tenant slug; files live in public/tenants. */
const LOGOS: Record<string, string> = {
  "dubai-fencing-academy": "/tenants/dubai-fencing-academy.webp",
};

export const tenantLogo = (slug?: string | null): string | null => (slug ? LOGOS[slug] ?? null : null);
