import { arr, bool, nullable, obj, oneOf, str } from "../openapi";
import type { EndpointGroup } from "./index";

const color = (what: string) => str(`${what}, as #RRGGBB.`, { pattern: "^#[0-9a-fA-F]{6}$" });

export const appEndpoints: EndpointGroup = {
  schemas: {
    AppConfig: obj({
      slug: str(),
      name: str("The business's name."),
      language: oneOf(["en", "ar"], "The language of this answer (from ?lang, else the business's default)."),
      defaultLanguage: oneOf(["en", "ar"]),
      languages: arr(oneOf(["en", "ar"])),
      timezone: str("IANA time zone, e.g. Asia/Dubai."),
      branding: obj({ mode: oneOf(["logo", "text"], "Show the logo, or write the name instead."), logoUrl: nullable(str()), text: str(), chosen: bool() }),
      theme: obj({
        primary: color("Buttons and highlights"),
        accent: color("Second colour: badges, prices"),
        ink: color("Dark surfaces: header, footer"),
        background: color("Screen background"),
        text: color("Body text"),
        logoUrl: nullable(str()),
        coverImageUrl: nullable(str("A wide photo for the home screen.")),
        tagline: nullable(str()),
      }),
      profile: obj({ "address?": str(), "mapsUrl?": str(), "phone?": str(), "hours?": str("Opening hours, as the owner wrote them.") }, "Contact details; each is missing until the owner fills it in."),
      features: obj(
        {
          ordering: bool("Online ordering: use the Store endpoints."),
          pickup: bool(),
          delivery: bool(),
          dineIn: bool("Table orders from a QR code on the table."),
          events: bool("Event packages and quote requests: use the Events endpoints."),
          bookings: bool("A booking page (services, classes, rooms): use the Sites endpoints."),
          chat: bool("Chat with the business: use the Chat endpoints."),
        },
        "Which screens to show.",
      ),
      api: obj({ store: nullable(str()), site: nullable(str()) }, "Where to load the menu or the booking page."),
      webUrl: str("The business's website, for sharing."),
    }),
  },
  endpoints: [
    {
      method: "get",
      path: "/v1/apps/{slug}",
      tag: "App",
      summary: "Launch settings for a business's app",
      description: "Call on every launch. Name, logo, colours, contact details and which features to show. Cache it; the owner can change any of it in the dashboard. 404 means the business has no online store or published page.",
      auth: "public",
      params: [{ name: "slug", description: "The business's web name, built into the app.", example: "razat-cafe" }],
      query: [{ name: "lang", description: "en or ar.", schema: oneOf(["en", "ar"]) }],
      response: { $ref: "#/components/schemas/AppConfig" },
      responseExample: {
        slug: "razat-cafe",
        name: "RAZAT Cafe",
        language: "en",
        defaultLanguage: "en",
        languages: ["en", "ar"],
        timezone: "Asia/Dubai",
        branding: { mode: "logo", logoUrl: "https://app.ordr.ae/v1/media/med_123", text: "RAZAT Cafe", chosen: true },
        theme: { primary: "#6B3F24", accent: "#E9B87A", ink: "#2B1D14", background: "#FAF6F1", text: "#2B1D14", logoUrl: "https://app.ordr.ae/v1/media/med_123", coverImageUrl: null, tagline: "Specialty coffee" },
        profile: { address: "Dubai", phone: "+971 50 000 0000" },
        features: { ordering: true, pickup: true, delivery: true, dineIn: true, events: true, bookings: false, chat: true },
        api: { store: "/v1/store/razat-cafe", site: null },
        webUrl: "https://razat-cafe.ordr.ae",
      },
      errors: [404],
    },
  ],
};
