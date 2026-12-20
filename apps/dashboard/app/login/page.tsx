import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { CompanyLogin } from "@/components/auth/company-login";
import { PlatformLogin } from "@/components/auth/platform-login";
import { homeFor, type Me } from "@/lib/api";
import { LIGHT_ONLY_SCRIPT } from "@/lib/boot";
import { customerSlug } from "@/lib/hosts";
import { ORDR_STAFF_THEME, themeStyle } from "@/lib/suite";

export const dynamic = "force-dynamic";

const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? "http://localhost:3000";
const SESSION_COOKIE = "ordr_session";

/** What a company's sign-in page may show before anyone signs in (GET /merchant/auth/company/:slug). */
interface Company {
  slug: string;
  name: string;
  brand: { logoUrl: string | null; text: string };
  theme: { staffColors: "ordr" | "store"; primary: string; accent: string; ink: string; background: string; text: string };
}

/** Asked once per request: the page and its title both need it. */
const companyFor = cache((slug: string) =>
  fetch(`${API_INTERNAL_URL}/merchant/auth/company/${encodeURIComponent(slug)}`, { cache: "no-store" })
    .then((res) => (res.ok ? (res.json() as Promise<Company>) : null))
    .catch(() => null),
);

/** A link to this page shared in a chat shows this title and line, so a company's link carries its own name. */
export async function generateMetadata(): Promise<Metadata> {
  const slug = customerSlug((await headers()).get("host") ?? "");
  const company = slug ? await companyFor(slug) : null;
  if (!company) return { title: "Sign in", description: "Sign in to your ordr.ae account.", robots: { index: false } };
  return { title: { absolute: `Sign in | ${company.name}` }, description: `Team sign-in for ${company.name}.`, robots: { index: false } };
}

/**
 * Sign-in. On our own host (app.ordr.ae) it is one neutral page for every kind of business. On a
 * company's host (<slug>.ordr.ae) it is that company's page: its name, logo and colours, and only
 * its own people can sign in.
 */
export default async function LoginPage() {
  const slug = customerSlug((await headers()).get("host") ?? "");
  if (!slug) return <PlatformLogin />;

  const company = await companyFor(slug);
  if (!company) notFound();

  // Someone already signed in here goes straight to their first page; an expired session falls through to the form.
  const session = (await cookies()).get(SESSION_COOKIE)?.value;
  if (session) {
    const who = await fetch(`${API_INTERNAL_URL}/merchant/me`, { cache: "no-store", headers: { cookie: `${SESSION_COOKIE}=${session}` } })
      .then((res) => (res.ok ? (res.json() as Promise<Me>) : null))
      .catch(() => null);
    if (who?.tenant?.slug === company.slug) redirect(homeFor(who));
  }

  // The company's colours when it chose to keep them on staff screens (Settings, store theme), else ordr's own look.
  const colours = company.theme.staffColors === "store" ? company.theme : ORDR_STAFF_THEME;
  return (
    <>
      {/* This page has one light look; see useLightOnly. */}
      <script dangerouslySetInnerHTML={{ __html: LIGHT_ONLY_SCRIPT }} />
      <CompanyLogin slug={company.slug} name={company.name} label={company.brand.text || company.name} logoUrl={company.brand.logoUrl} style={themeStyle(colours)} />
    </>
  );
}
