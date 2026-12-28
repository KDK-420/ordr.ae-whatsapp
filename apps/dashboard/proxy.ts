import { type NextRequest, NextResponse } from "next/server";
import { customerSlug, SITE_BASE_DOMAINS } from "./lib/hosts";

const SESSION_COOKIE = "ordr_session";
/** ordr.ae's own operators, in the admin area on our own host. A business's session never opens it. */
const OPERATOR_COOKIE = "ordr_admin";
const APP_PREFIXES = ["/roster", "/home", "/orders", "/shop-orders", "/calendar", "/classes", "/team", "/properties", "/inbox", "/catalog", "/flyers", "/reports", "/financials", "/settings", "/sales", "/demo", "/r"];

/** Ordering-site pages a restaurant's host serves besides its front page. */
const STORE_PREFIXES = ["/menu", "/checkout", "/o", "/events"];

/** The old marketing pages on the app host moved to the product website. */
const MOVED_PAGES: Record<string, string> = {
  "/for/resorts": "https://booking.ordr.ae/hotels/",
  "/for/salons": "https://booking.ordr.ae/salons/",
  "/for/restaurants": "https://pos.ordr.ae/restaurants/",
};

/** The product website for a request on one of our own hosts, such as app.ordr.ae. Local hosts keep the old pages. */
function websiteFor(host: string): string | null {
  const name = host.split(":")[0]!.toLowerCase();
  const base = SITE_BASE_DOMAINS[0]!;
  return name.endsWith(`.${base}`) ? `https://${base}` : null;
}

/**
 * Serves a company's pages on its subdomain (its public site, its staff apps under /admin, its own sign-in page at /login and the
 * dashboard behind it), keeps signed-out visitors away from the app pages and signed-in ones away from the login form.
 */
export function proxy(request: NextRequest) {
  const signedIn = request.cookies.has(SESSION_COOKIE);
  const { pathname } = request.nextUrl;
  const isApp = APP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  const slug = customerSlug(request.headers.get("host") ?? "");
  if (slug) {
    const url = request.nextUrl.clone();
    if (pathname === "/") {
      url.pathname = `/site/${slug}`;
      return NextResponse.rewrite(url);
    }
    if (pathname === "/chat") {
      url.pathname = `/chat/${slug}`;
      return NextResponse.rewrite(url);
    }
    if (STORE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
      url.pathname = `/site/${slug}${pathname}`;
      return NextResponse.rewrite(url);
    }
    // Staff apps: <host>/admin, /admin/pos, /admin/kds, /admin/inventory. Served by the /r pages.
    if (pathname === "/admin" || pathname.startsWith("/admin/")) {
      const rest = pathname.slice("/admin".length);
      if (!signedIn && rest !== "/login") {
        url.pathname = "/admin/login";
        return NextResponse.redirect(url);
      }
      if (signedIn && rest === "/login") {
        url.pathname = "/admin";
        return NextResponse.redirect(url);
      }
      url.pathname = `/r${rest}`;
      return NextResponse.rewrite(url);
    }
    if (pathname === "/r" || pathname.startsWith("/r/")) {
      url.pathname = `/admin${pathname.slice(2)}`;
      return NextResponse.redirect(url);
    }
    // The company's own sign-in page; app/login/page.tsx sends someone already signed in to their first page.
    if (pathname === "/login") return NextResponse.next();
    // The dashboard works on the company's host too, for whoever signed in there.
    if (isApp && !signedIn) {
      url.pathname = "/login";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  // Our own host: /admin is the operators' area, with its own sign-in. (On a company's host /admin is its staff apps, handled above.)
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    const operator = request.cookies.has(OPERATOR_COOKIE);
    const atLogin = pathname === "/admin/login";
    if (operator === atLogin) {
      const url = request.nextUrl.clone();
      url.pathname = operator ? "/admin" : "/admin/login";
      url.search = "";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  const website = websiteFor(request.headers.get("host") ?? "");
  if (website && pathname === "/" && signedIn) {
    const url = request.nextUrl.clone();
    url.pathname = "/orders";
    return NextResponse.redirect(url);
  }
  if (website && (pathname === "/" || pathname === "/for" || pathname.startsWith("/for/"))) {
    return NextResponse.redirect(MOVED_PAGES[pathname] ?? `${website}/`, 301);
  }

  if (isApp && !signedIn) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }
  if (pathname === "/login" && signedIn) {
    const url = request.nextUrl.clone();
    url.pathname = "/orders";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/", "/chat", "/for/:path*", "/roster/:path*", "/home/:path*", "/orders/:path*", "/shop-orders/:path*", "/calendar/:path*", "/classes/:path*", "/team/:path*", "/properties/:path*", "/inbox/:path*", "/catalog/:path*", "/flyers/:path*", "/reports/:path*", "/financials/:path*", "/settings/:path*", "/sales/:path*", "/demo/:path*", "/admin/:path*", "/r/:path*", "/menu/:path*", "/events/:path*", "/checkout/:path*", "/o/:path*", "/login"] };
