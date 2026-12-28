import { arr, bool, dateTime, nullable, obj, oneOf, ref, str } from "../openapi";
import type { EndpointGroup } from "./index";
import { LoginSchema } from "../../auth/auth.controller";
import { PasswordSchema } from "../../merchant/users.controller";

const User = obj({
  id: str(),
  tenantId: str("The business this login works for."),
  email: str(),
  name: nullable(str()),
  role: oneOf(["owner", "staff", "crew", "agent"], "owner: everything; staff: day-to-day work; crew: event staff, roster only; agent: a sales agent, sales desk only."),
  platformAdmin: bool("Always false. Kept for apps that read it."),
});

const Session = obj({ token: str("Send as `Authorization: Bearer <token>`."), expiresAt: dateTime("When the token stops working."), user: ref("User") });

const session = { token: "v1.eyJzdWIiOiJ1c3JfMSJ9.c2lnbmF0dXJl", expiresAt: "2027-01-01T09:00:00.000Z", user: { id: "usr_1", tenantId: "ten_1", email: "owner@example.com", name: "Aisha", role: "owner", platformAdmin: false } };

export const authEndpoints: EndpointGroup = {
  schemas: { User, Session },
  endpoints: [
    {
      method: "post",
      path: "/merchant/auth/login",
      tag: "Auth",
      summary: "Sign in",
      description: "Swaps an email and password for a token. Wrong details and switched-off logins both answer 401 with the same message.",
      auth: "public",
      body: LoginSchema,
      bodyExample: { email: "owner@example.com", password: "••••••••", slug: "razat-cafe" },
      response: ref("Session"),
      responseExample: session,
      errors: [401],
    },
    {
      method: "post",
      path: "/merchant/auth/refresh",
      tag: "Auth",
      summary: "Get a fresh token",
      description: "Swaps a valid token for a new one with a full lifetime. Call it when the app opens, or a day before `expiresAt`. An expired token cannot be refreshed: sign in again.",
      auth: "staff",
      response: ref("Session"),
      responseExample: session,
    },
    {
      method: "post",
      path: "/merchant/auth/logout",
      tag: "Auth",
      summary: "Sign out",
      description: "Clears the dashboard cookie. Tokens are not stored on the server, so a mobile app signs out by deleting its token.",
      auth: "public",
      status: 204,
    },
    {
      method: "get",
      path: "/merchant/me",
      tag: "Auth",
      summary: "Who is signed in",
      description: "The login and its business: which sections it uses (`modules`), which suite modules it has (`suite`), and its logo or name for your header.",
      auth: "staff",
      response: obj({
        user: ref("User"),
        tenant: nullable(
          obj({
            id: str(),
            name: str(),
            slug: str("The business's web name: <slug>.ordr.ae."),
            blueprintId: str("The kind of business: restaurant, salon, events, academy, ..."),
            defaultLanguage: oneOf(["en", "ar"]),
            timezone: str("IANA time zone, e.g. Asia/Dubai."),
            modules: arr(str(), "Dashboard sections this kind of business uses (e.g. calendar, resources)."),
            suite: arr(oneOf(["storefront", "pos", "kds", "inventory", "whatsapp"]), "Restaurant suite modules this business has."),
            branding: obj({ mode: oneOf(["logo", "text"]), logoUrl: nullable(str("Full URL of the logo, or null in text mode.")), text: str("The name to show next to or instead of the logo."), chosen: bool("False until the owner picked a look.") }),
          }),
        ),
      }),
    },
    {
      method: "post",
      path: "/merchant/me/password",
      tag: "Auth",
      summary: "Change my password",
      auth: "staff",
      body: PasswordSchema,
      status: 204,
      errors: [403],
    },
  ],
};
