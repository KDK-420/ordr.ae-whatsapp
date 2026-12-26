import { arr, bool, dateTime, int, money, num, obj, oneOf, ref, str } from "../openapi";
import type { EndpointGroup } from "./index";
import { UploadSchema } from "../../media/media.controller";
import { RequestSchema as EventRequestSchema } from "../../suite/store-events.controller";
import { StoreOrderSchema, StoreQuoteSchema } from "../../suite/suite.controllers";
import { SendSchema as ChatSendSchema, StartSchema as ChatStartSchema } from "../../webchat/webchat.controller";

const LANG = { name: "lang", description: "en or ar. Names and labels come back in this language; anything else falls back to the business's default.", schema: oneOf(["en", "ar"]) };
const SLUG = { name: "slug", description: "The business's web name, built into the app.", example: "razat-cafe" };
const color = (what: string) => str(`${what}, as #RRGGBB.`, { pattern: "^#[0-9a-fA-F]{6}$" });
const formatted = (what: string) => str(`${what}, formatted for display, e.g. "AED 18.00".`);
const date = (description: string) => str(description, { format: "date", pattern: "^\\d{4}-\\d{2}-\\d{2}$" });

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

const StoreItem = obj({
  id: str("Send as `offeringId` in an order line."),
  "categoryId?": str(),
  name: str(),
  "description?": str(),
  priceMinor: money("Base price in fils (1800 is AED 18.00), before any options."),
  price: formatted("Base price"),
  "imageUrl?": str("Full URL of the photo."),
  modifierGroups: arr(
    obj({
      id: str(),
      name: str("e.g. Milk, Size, Extra shot."),
      minSelect: int("Options the guest must pick from this group (0 means optional)."),
      maxSelect: int("Most options the guest may pick from this group."),
      options: arr(obj({ id: str("Send in an order line's `optionIds`."), name: str(), priceDeltaMinor: money("Added to the item price, in fils (may be 0).") })),
    }),
    "Choices for the item, in display order. Each group's min/max is checked when you quote or order.",
  ),
});

const PublicBusinessProfile = obj(
  { "address?": str(), "mapsUrl?": str("A map link the customer can tap."), "phone?": str("International format."), "hours?": str("Opening hours, as the owner wrote them.") },
  "Contact details; each is missing until the owner fills it in.",
);

const StoreTheme = obj({
  swatch: oneOf(["espresso", "olive_grove", "chili", "ocean", "midnight", "custom"], "The colour set the owner picked."),
  staffColors: oneOf(["ordr", "store"], "What the staff apps wear; customer apps can ignore it."),
  primary: color("Buttons and active states; white text sits on it"),
  accent: color("Highlights such as badges; dark text sits on it"),
  ink: color("Dark surfaces: header, footer"),
  background: color("Screen background"),
  text: color("Body text"),
  "logoUrl?": str(),
  "coverImageUrl?": str("A wide photo for the home screen."),
  "tagline?": str(),
});

const StoreLayout = obj(
  {
    template: oneOf(["classic", "cafe", "editorial"], "The website template. An app can use it as a hint for its home screen."),
    "design?": obj({
      font: oneOf(["serif", "modern"]),
      tone: oneOf(["light", "dark"]),
      palette: oneOf(["store", "plum"]),
      emphasis: str(),
      subtitle: str(),
      mobileImage: str("A banner URL for phones, or empty."),
      stationImage: str("A banner URL, or empty."),
      stationTitle: str(),
      featuredTitle: str("Heading over the featured row; empty for the default."),
    }),
    sections: arr(oneOf(["steps", "categories", "featured", "events", "about"]), "Home page sections, in order."),
    featuredIds: arr(str(), "Items the owner picked for the featured row (may be empty)."),
    menuLabel: str("Custom name for the menu tab; empty for the default."),
    eventLabel: str("Custom name for the events tab; empty for the default."),
  },
  "How the owner laid out the home page in the dashboard.",
);

const PublicStore = obj({
  homepage: ref("StoreLayout"),
  slug: str(),
  name: str("The business's name."),
  events: bool("True for a business that takes event requests: show an Events tab (see the Events endpoints)."),
  language: oneOf(["en", "ar"], "The language of this answer."),
  languages: arr(oneOf(["en", "ar"])),
  theme: ref("StoreTheme"),
  indexable: bool("False for demo and unfinished shops. Web only; apps can ignore it."),
  "headline?": str(),
  "about?": str(),
  "heroImageUrl?": str("A wide photo for the top of the home screen."),
  profile: ref("PublicBusinessProfile"),
  currency: str("ISO code, e.g. AED."),
  vatRate: num("e.g. 0.05 for 5%."),
  vatInclusive: bool("True when menu prices already include VAT."),
  deliveryFeeMinor: money("Added to delivery orders, in fils."),
  dineIn: bool("Guests can order from a table by scanning its QR code (fulfillmentType dine_in)."),
  fulfillmentTypes: arr(oneOf(["pickup", "delivery"]), "What an app may offer when the guest is not at a table."),
  branches: arr(obj({ id: str("Send as `branchId` to order from this branch."), name: str(), "address?": str(), "phone?": str() })),
  categories: arr(obj({ id: str(), name: str(), items: arr(ref("StoreItem")) }), "The menu: categories in order, empty ones left out."),
  featured: arr(ref("StoreItem"), "Up to five items for a featured row: the owner's picks, else one with a photo from each category."),
});

const StoreQuote = obj({
  currency: str(),
  lines: arr(
    obj({
      offeringId: str(),
      title: str("The item's name in the requested language."),
      quantity: int(),
      unitPriceMinor: money("The item's base price in fils, before options."),
      modifiers: arr(obj({ groupId: str(), optionId: str(), title: str(), priceDeltaMinor: money("In fils.") })),
      lineTotalMinor: money("(base + options) × quantity, in fils."),
      "notes?": str(),
      "categoryId?": str(),
      "imageUrl?": str(),
    }),
  ),
  subtotalMinor: money("Sum of the lines, in fils."),
  discountMinor: money("Always 0 for customer orders."),
  deliveryFeeMinor: money("In fils; 0 unless fulfillmentType is delivery."),
  vatMinor: money("VAT in fils: included in the total when vatInclusive, added on top otherwise."),
  vatRate: num("e.g. 0.05 for 5%."),
  vatInclusive: bool(),
  totalMinor: money("What the guest pays, in fils."),
});

const TrackedOrder = obj({
  number: int("The order number to show the guest and the counter."),
  status: str("Where the order is: placed, accepted, preparing, ready, out_for_delivery, delivered, completed, cancelled or rejected."),
  statusLabel: str("The status in words, in the requested language."),
  step: int("Position on the progress bar, 0 to steps.length - 1; -1 when the order was cancelled or rejected."),
  steps: arr(str(), "The progress bar: placed, preparing, ready, out_for_delivery, delivered for delivery; placed, preparing, ready, completed otherwise."),
  fulfillmentType: oneOf(["pickup", "delivery", "dine_in"]),
  "table?": str("The table of a dine-in order."),
  "branch?": obj({ name: str(), "address?": str(), "phone?": str() }, "Where the order is made."),
  placedAt: dateTime(),
  "readyAt?": dateTime("When the kitchen marked it ready."),
  items: arr(obj({ title: str(), quantity: int(), modifiers: arr(str(), "Chosen option names."), "notes?": str("The customer's request for this line, when there is one."), lineTotal: formatted("Line total") })),
  subtotal: formatted("Subtotal"),
  "deliveryFee?": formatted("Delivery fee (missing when there is none)"),
  "discount?": formatted("Discount (missing when there is none)"),
  vat: formatted("VAT"),
  vatInclusive: bool("True when the total already includes the VAT."),
  total: formatted("Total"),
  paymentStatus: oneOf(["unpaid", "pending", "paid", "failed", "refunded"], "Online orders are paid in cash on collection or delivery, so they start unpaid."),
  "paymentMethod?": str("e.g. cash."),
});

const PublicSite = obj({
  slug: str(),
  name: str(),
  vertical: str("The kind of business: salon, academy, clinic, stays, ..."),
  language: oneOf(["en", "ar"], "The language of this answer."),
  languages: arr(oneOf(["en", "ar"])),
  "headline?": str(),
  "about?": str(),
  "heroImageUrl?": str(),
  profile: ref("PublicBusinessProfile"),
  facts: arr(str(), "Short facts the owner listed, e.g. \"Free parking\"."),
  "whatsapp?": str("Digits for a https://wa.me/<digits> link; missing until the business has a real number."),
  categories: arr(ref("SiteCategory"), "What the business offers, by category. Items without a category come last under id \"other\" with an empty name."),
  properties: arr(ref("SiteProperty"), "Stays only: the properties; empty for other businesses."),
});

const SiteCategory = obj({
  id: str(),
  name: str(),
  items: arr(
    obj({
      id: str("Pass as `service` to GET /v1/sites/{slug}/availability."),
      name: str(),
      "description?": str(),
      price: str('Formatted, e.g. "AED 150.00", or "Free".'),
      "durationMinutes?": int(),
      "schedule?": str('Group classes: weekly days and times, e.g. "Mon 17:00 · Wed 17:00 · ages 7-11".'),
      "imageUrl?": str(),
      "propertyId?": str("Stays: the property this room type belongs to."),
      "maxGuests?": int("Stays: how many the room sleeps."),
    }),
  ),
});

const SiteProperty = obj({
  id: str(),
  name: str(),
  "description?": str(),
  "address?": str(),
  "mapsUrl?": str(),
  "phone?": str(),
  checkInTime: str("HH:mm."),
  checkOutTime: str("HH:mm."),
  amenities: arr(str()),
  imageUrls: arr(str()),
});

const SiteAvailability = obj({
  slug: str(),
  name: str(),
  vertical: str(),
  language: oneOf(["en", "ar"]),
  timezone: str("IANA time zone; dates and times below are local to it."),
  from: date("First day covered."),
  to: date("Last day covered."),
  generatedAt: dateTime(),
  "whatsapp?": str("Digits for a wa.me link."),
  classes: arr(
    obj({
      id: str("Session id: <class time id>@<date>."),
      classId: str(),
      name: str(),
      "description?": str(),
      date: date("Local date."),
      time: str("Local start time, for display."),
      startAt: dateTime(),
      endAt: dateTime(),
      durationMinutes: int(),
      "coach?": str(),
      price: str('Formatted, or "Free".'),
      priceMinor: money(),
      currency: str(),
      seatsLeft: int(),
      status: oneOf(["available", "full"]),
      waitlist: bool("A full session still takes names for the waiting list."),
      "minAge?": int(),
      "maxAge?": int(),
      "level?": str(),
      "bookUrl?": str("Opens WhatsApp with the booking request typed in; missing until the business has a real number."),
    }),
    "Group class sessions with places (or a waiting list); empty when the business has no classes.",
  ),
  services: arr(
    obj({
      id: str(),
      name: str(),
      "description?": str(),
      "durationMinutes?": int(),
      price: str('Formatted, or "Free".'),
      priceMinor: money(),
      currency: str(),
      "bookUrl?": str("Opens WhatsApp with the request typed in."),
      days: arr(obj({ date: date("Local date."), slots: arr(obj({ time: str("Local time, for display."), startAt: dateTime() })) }), "Only days with free times."),
    }),
    "Appointment services and their free start times; empty when the business does not book appointments.",
  ),
});

const ChatMessage = obj({
  id: str(),
  role: oneOf(["customer", "assistant"], "assistant covers both the automatic assistant and staff replying by hand."),
  text: str("The message, or a photo's caption."),
  "imageUrl?": str("A photo the business sent."),
  "quoted?": obj({ id: str(), role: oneOf(["customer", "assistant"]), text: str() }, "The earlier message this one replies to."),
  createdAt: dateTime(),
});

const ChatSession = obj({
  sessionId: str("Use in the path of the other Chat calls."),
  tenant: obj({ name: str(), slug: str(), blueprintId: str("The kind of business."), language: oneOf(["en", "ar"], "The business's default language.") }),
  conversationId: str(),
  status: oneOf(["bot", "human"], "bot: the assistant answers at once. human: a staff member took over; their replies arrive later, so poll GET /v1/chat/sessions/{id}."),
  messages: arr(ref("ChatMessage"), "The latest 100 messages, oldest first."),
});

// ---------------------------------------------------------------------------
// Examples
// ---------------------------------------------------------------------------

const latte = {
  id: "off_flat_white",
  categoryId: "cat_coffee",
  name: "Flat White",
  description: "Double ristretto, silky milk.",
  priceMinor: 1800,
  price: "AED 18.00",
  imageUrl: "https://app.ordr.ae/v1/media/med_flatwhite",
  modifierGroups: [
    {
      id: "grp_milk",
      name: "Milk",
      minSelect: 1,
      maxSelect: 1,
      options: [
        { id: "opt_full", name: "Full fat", priceDeltaMinor: 0 },
        { id: "opt_oat", name: "Oat", priceDeltaMinor: 300 },
      ],
    },
  ],
};

const tracked = {
  number: 1042,
  status: "preparing",
  statusLabel: "being prepared",
  step: 1,
  steps: ["placed", "preparing", "ready", "completed"],
  fulfillmentType: "pickup",
  branch: { name: "RAZAT Cafe Jumeirah", address: "Jumeirah Beach Rd, Dubai", phone: "+971 4 000 0000" },
  placedAt: "2026-12-18T08:14:03.000Z",
  items: [
    { title: "Flat White", quantity: 2, modifiers: ["Oat"], lineTotal: "AED 42.00" },
    { title: "Pistachio Croissant", quantity: 1, modifiers: [], lineTotal: "AED 22.00" },
  ],
  subtotal: "AED 64.00",
  vat: "AED 3.05",
  vatInclusive: true,
  total: "AED 64.00",
  paymentStatus: "unpaid",
  paymentMethod: "cash",
};

const chatSession = {
  sessionId: "wss_9f2c1a",
  tenant: { name: "RAZAT Cafe", slug: "razat-cafe", blueprintId: "restaurant", language: "en" },
  conversationId: "cnv_51b0",
  status: "bot",
  messages: [
    { id: "msg_1", role: "customer", text: "Are you open on Friday morning?", createdAt: "2026-12-18T08:20:00.000Z" },
    { id: "msg_2", role: "assistant", text: "Yes, we open at 8:00 on Fridays. Would you like to order ahead?", createdAt: "2026-12-18T08:20:02.000Z" },
  ],
};

const CHAT_AUTH = "Send the session `token` from POST /v1/chat/sessions as `Authorization: Bearer <token>` (not a staff token). The token only works for its own session id.";

export const customerEndpoints: EndpointGroup = {
  schemas: { StoreItem, PublicBusinessProfile, StoreTheme, StoreLayout, PublicStore, StoreQuote, TrackedOrder, PublicSite, SiteCategory, SiteProperty, SiteAvailability, ChatMessage, ChatSession },
  endpoints: [
    // ----------------------------------------------------------------- Store
    {
      method: "get",
      path: "/v1/store/{slug}",
      tag: "Store",
      summary: "The menu and store settings",
      description:
        "Everything the ordering screens need: menu by category with options and prices, branches, theme, VAT and delivery fee, and which ways of ordering are on (`fulfillmentTypes`, `dineIn`). 404 when the business has no online store.",
      auth: "public",
      params: [SLUG],
      query: [LANG],
      response: ref("PublicStore"),
      responseExample: {
        homepage: { template: "cafe", sections: ["featured", "categories", "events", "about"], featuredIds: [], menuLabel: "", eventLabel: "" },
        slug: "razat-cafe",
        name: "RAZAT Cafe",
        events: false,
        language: "en",
        languages: ["en", "ar"],
        theme: { swatch: "espresso", staffColors: "ordr", primary: "#B4531F", accent: "#E9B87A", ink: "#2B1D14", background: "#FAF6F1", text: "#2B1D14", logoUrl: "https://app.ordr.ae/v1/media/med_logo", tagline: "Specialty coffee in Jumeirah" },
        indexable: true,
        headline: "Coffee worth the walk",
        profile: { address: "Jumeirah Beach Rd, Dubai", phone: "+971 4 000 0000", hours: "Daily 07:00–23:00" },
        currency: "AED",
        vatRate: 0.05,
        vatInclusive: true,
        deliveryFeeMinor: 1000,
        dineIn: true,
        fulfillmentTypes: ["pickup", "delivery"],
        branches: [{ id: "br_jumeirah", name: "RAZAT Cafe Jumeirah", address: "Jumeirah Beach Rd, Dubai", phone: "+971 4 000 0000" }],
        categories: [{ id: "cat_coffee", name: "Coffee", items: [latte] }],
        featured: [latte],
      },
      errors: [404],
    },
    {
      method: "post",
      path: "/v1/store/{slug}/quote",
      tag: "Store",
      summary: "Price a cart",
      description:
        "Send item and option ids only; every price, the delivery fee and VAT are worked out on the server from the live menu. Call it whenever the cart changes and show `totalMinor`. 400 explains what is wrong (an item no longer on the menu, a required option missing). Limited to 120 calls a minute per device (429).",
      auth: "public",
      params: [SLUG],
      body: StoreQuoteSchema,
      bodyExample: { lines: [{ offeringId: "off_flat_white", quantity: 2, optionIds: ["opt_oat"] }, { offeringId: "off_pistachio_croissant", quantity: 1 }], fulfillmentType: "pickup", language: "en" },
      status: 200,
      response: ref("StoreQuote"),
      responseExample: {
        currency: "AED",
        lines: [
          { offeringId: "off_flat_white", title: "Flat White", quantity: 2, unitPriceMinor: 1800, modifiers: [{ groupId: "grp_milk", optionId: "opt_oat", title: "Oat", priceDeltaMinor: 300 }], lineTotalMinor: 4200, categoryId: "cat_coffee", imageUrl: "https://app.ordr.ae/v1/media/med_flatwhite" },
          { offeringId: "off_pistachio_croissant", title: "Pistachio Croissant", quantity: 1, unitPriceMinor: 2200, modifiers: [], lineTotalMinor: 2200, categoryId: "cat_bakery" },
        ],
        subtotalMinor: 6400,
        discountMinor: 0,
        deliveryFeeMinor: 0,
        vatMinor: 305,
        vatRate: 0.05,
        vatInclusive: true,
        totalMinor: 6400,
      },
      errors: [404, 429],
    },
    {
      method: "post",
      path: "/v1/store/{slug}/orders",
      tag: "Store",
      summary: "Place an order",
      description:
        "Places an order, paid in cash on collection or delivery. Prices are worked out on the server as in the quote. " +
        "`clientRef` (8–80 characters) makes the call safe to retry: create one per checkout (a UUID is fine) and reuse it on retries; a repeat with the same `clientRef` returns the first order instead of a second one. " +
        "`delivery` needs `address`; `dine_in` needs `tableLabel` (from the table's QR code) and a business that takes table orders (`dineIn` in the store). `branchId` is optional (the first branch otherwise). " +
        "Keep the returned `token`: it is the only way to track the order. Limited to 12 orders per 10 minutes per device and store (429).",
      auth: "public",
      params: [SLUG],
      body: StoreOrderSchema,
      bodyExample: {
        clientRef: "6f1c2e7a-3b0d-4c55-9a7e-0d2b8f4e1a90",
        branchId: "br_jumeirah",
        fulfillmentType: "pickup",
        lines: [{ offeringId: "off_flat_white", quantity: 2, optionIds: ["opt_oat"] }, { offeringId: "off_pistachio_croissant", quantity: 1, notes: "Warmed, please" }],
        name: "Omar",
        phone: "+971 50 123 4567",
        language: "en",
      },
      status: 201,
      response: obj({ token: str("The order's tracking token. Store it; pass it to GET /v1/store/{slug}/orders/{token}."), order: ref("TrackedOrder") }),
      responseExample: { token: "q3V1b2tKc0pYb0ZqTnZkZw", order: { ...tracked, status: "placed", statusLabel: "received and waiting for confirmation", step: 0 } },
      errors: [404, 429],
    },
    {
      method: "get",
      path: "/v1/store/{slug}/orders/{token}",
      tag: "Store",
      summary: "Track an order",
      description: "The order's progress, items and totals, as the guest sees them. Poll every 15–30 seconds while the screen is open. 404 when the token is unknown or belongs to another store.",
      auth: "public",
      params: [SLUG, { name: "token", description: "The `token` returned when the order was placed.", example: "q3V1b2tKc0pYb0ZqTnZkZw" }],
      query: [LANG],
      response: ref("TrackedOrder"),
      responseExample: tracked,
      errors: [404],
    },

    // ---------------------------------------------------------------- Events
    {
      method: "get",
      path: "/v1/store/{slug}/events",
      tag: "Events",
      summary: "Event packages",
      description: "The packages a business offers for events, with price and the advance payment needed to confirm. Only for event businesses (`events: true` in the store); others answer 404.",
      auth: "public",
      params: [SLUG],
      query: [LANG],
      response: obj({
        depositPercent: num("Share of the total paid in advance to confirm, e.g. 30."),
        emirates: arr(str(), "Allowed values for `emirate` in a request."),
        packages: arr(
          obj({
            id: str("Pass as `package` and `packageId`."),
            name: str(),
            "description?": str(),
            "imageUrl?": str(),
            durationMinutes: int(),
            totalMinor: money(),
            total: formatted("Total"),
            depositMinor: money("Advance payment in fils."),
            deposit: formatted("Advance payment"),
          }),
        ),
      }),
      responseExample: {
        depositPercent: 30,
        emirates: ["Abu Dhabi", "Dubai", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"],
        packages: [{ id: "off_coffee_cart", name: "Coffee cart, 3 hours", description: "Barista and cart for up to 80 guests.", durationMinutes: 180, totalMinor: 250000, total: "AED 2,500.00", depositMinor: 75000, deposit: "AED 750.00" }],
      },
      errors: [404],
    },
    {
      method: "get",
      path: "/v1/store/{slug}/events/dates",
      tag: "Events",
      summary: "Free days for a package",
      description: "Days, starting today in the business's time zone, on which the package can still be booked. Limited to 60 calls a minute per device (429).",
      auth: "public",
      params: [SLUG],
      query: [
        { name: "package", description: "The package id.", required: true, example: "off_coffee_cart" },
        { name: "days", description: "How many days ahead to look, 1 to 45 (default 30).", schema: int(undefined, { minimum: 1, maximum: 45 }) },
      ],
      response: obj({ dates: arr(date("A free day, YYYY-MM-DD.")) }),
      responseExample: { dates: ["2026-12-21", "2026-12-22", "2026-12-27"] },
      errors: [400, 404, 429],
    },
    {
      method: "get",
      path: "/v1/store/{slug}/events/times",
      tag: "Events",
      summary: "Free start times on a day",
      description: "Start times on one day at which the package can begin. Send the chosen `startAt` in the request. Limited to 60 calls a minute per device (429).",
      auth: "public",
      params: [SLUG],
      query: [
        { name: "package", description: "The package id.", required: true, example: "off_coffee_cart" },
        { name: "date", description: "The day, YYYY-MM-DD.", required: true, schema: date("YYYY-MM-DD."), example: "2026-12-21" },
      ],
      response: obj({ date: date("The day asked for."), times: arr(obj({ startAt: dateTime("Send as `startAt` in the request."), label: str("Local time, 24-hour HH:mm.") })) }),
      responseExample: { date: "2026-12-21", times: [{ startAt: "2026-12-21T12:00:00.000Z", label: "16:00" }, { startAt: "2026-12-21T14:00:00.000Z", label: "18:00" }] },
      errors: [400, 404, 429],
    },
    {
      method: "post",
      path: "/v1/store/{slug}/events/requests",
      tag: "Events",
      summary: "Request an event",
      description:
        "Asks for a package at a start time. This is a request, not a booking: nothing is charged here, and the office confirms once the advance payment is in. 409 means the time was just taken: load the times again. Limited to 5 requests an hour per device and business (429).",
      auth: "public",
      params: [SLUG],
      body: EventRequestSchema,
      bodyExample: { packageId: "off_coffee_cart", startAt: "2026-12-21T12:00:00.000Z", eventType: "Office party", emirate: "Dubai", venue: "Business Bay, Bay Square 7", guests: 60, name: "Layla", phone: "+971 50 765 4321", language: "en" },
      status: 201,
      response: obj({
        number: int("The request's number, to quote to the office."),
        status: str("e.g. requested."),
        startAt: dateTime(),
        total: formatted("Total"),
        deposit: formatted("Advance payment"),
        depositMinor: money("Advance payment in fils."),
      }),
      responseExample: { number: 318, status: "requested", startAt: "2026-12-21T12:00:00.000Z", total: "AED 2,500.00", deposit: "AED 750.00", depositMinor: 75000 },
      errors: [404, 409, 429],
    },

    // ----------------------------------------------------------------- Sites
    {
      method: "get",
      path: "/v1/sites/{slug}",
      tag: "Sites",
      summary: "A booking business's public page",
      description: "What a salon, academy, clinic or holiday home shows customers: services, classes or rooms with prices, contact details and a WhatsApp number. 404 until the owner publishes the page.",
      auth: "public",
      params: [SLUG],
      query: [LANG],
      response: ref("PublicSite"),
      responseExample: {
        slug: "razat-cafe",
        name: "RAZAT Cafe",
        vertical: "academy",
        language: "en",
        languages: ["en", "ar"],
        headline: "Latte art and barista classes",
        profile: { address: "Jumeirah Beach Rd, Dubai", phone: "+971 4 000 0000" },
        facts: ["Free parking", "All equipment provided"],
        whatsapp: "97140000000",
        categories: [{ id: "cat_classes", name: "Classes", items: [{ id: "off_latte_art", name: "Latte art basics", price: "AED 250.00", durationMinutes: 90, schedule: "Sat 10:00 · Tue 18:00" }] }],
        properties: [],
      },
      errors: [404],
    },
    {
      method: "get",
      path: "/v1/sites/{slug}/availability",
      tag: "Sites",
      summary: "What can be booked in the coming days",
      description:
        "Class sessions with places left, and free start times for appointment services, in the business's time zone. Booking itself happens over WhatsApp (`bookUrl`). Answers may be up to 30 seconds old. Limited to 120 calls a minute per device (429).",
      auth: "public",
      params: [SLUG],
      query: [
        { name: "from", description: "First day, YYYY-MM-DD (default today; past days become today, and at most 90 days ahead).", schema: date("YYYY-MM-DD.") },
        { name: "days", description: "How many days, 1 to 14 (default 7).", schema: int(undefined, { minimum: 1, maximum: 14 }) },
        LANG,
        { name: "service", description: "Only this service's free times (class sessions are always included)." },
      ],
      response: ref("SiteAvailability"),
      responseExample: {
        slug: "razat-cafe",
        name: "RAZAT Cafe",
        vertical: "academy",
        language: "en",
        timezone: "Asia/Dubai",
        from: "2026-12-19",
        to: "2026-12-25",
        generatedAt: "2026-12-18T08:30:00.000Z",
        whatsapp: "97140000000",
        classes: [
          {
            id: "cls_sat10@2026-12-19",
            classId: "off_latte_art",
            name: "Latte art basics",
            date: "2026-12-19",
            time: "10:00 AM",
            startAt: "2026-12-19T06:00:00.000Z",
            endAt: "2026-12-19T07:30:00.000Z",
            durationMinutes: 90,
            coach: "Sara",
            price: "AED 250.00",
            priceMinor: 25000,
            currency: "AED",
            seatsLeft: 3,
            status: "available",
            waitlist: false,
            bookUrl: "https://wa.me/97140000000?text=Hi%2C%20I%20would%20like%20to%20book%20Latte%20art%20basics",
          },
        ],
        services: [],
      },
      errors: [400, 404, 429],
    },

    // ------------------------------------------------------------------ Chat
    {
      method: "post",
      path: "/v1/chat/sessions",
      tag: "Chat",
      summary: "Start a chat",
      description:
        "Starts an anonymous chat with the business's assistant (the same one that answers on WhatsApp). The answer carries a session `token`, returned only this once: store it with `sessionId` and send it as `Authorization: Bearer <token>` on the other Chat calls. It is not a staff token. 404 for an unknown business.",
      auth: "public",
      body: ChatStartSchema,
      bodyExample: { slug: "razat-cafe", name: "Omar", language: "en" },
      status: 201,
      response: { allOf: [obj({ token: str("The session token. Shown only here; keep it for the session's lifetime.") }), ref("ChatSession")] },
      responseExample: { token: "4mJ0b3V3Y2hhdC1zZXNzaW9uLXRva2VuLWV4YW1wbGU", ...chatSession, messages: [] },
      errors: [404],
    },
    {
      method: "get",
      path: "/v1/chat/sessions/{id}",
      tag: "Chat",
      summary: "Load a chat",
      description: `The chat's latest messages. Poll it while \`status\` is human, when staff answer by hand. ${CHAT_AUTH} 401 when the token is missing or does not match.`,
      auth: "public",
      params: [{ name: "id", description: "The `sessionId` from starting the chat.", example: "wss_9f2c1a" }],
      response: ref("ChatSession"),
      responseExample: chatSession,
      errors: [401],
    },
    {
      method: "post",
      path: "/v1/chat/sessions/{id}/messages",
      tag: "Chat",
      summary: "Send a message",
      description: `Sends the customer's message and waits for the assistant's reply (this can take a few seconds), then returns the whole chat. Set \`clientMessageId\` (up to 64 characters) per message so a retried send is not delivered twice. ${CHAT_AUTH}`,
      auth: "public",
      params: [{ name: "id", description: "The `sessionId` from starting the chat.", example: "wss_9f2c1a" }],
      body: ChatSendSchema,
      bodyExample: { text: "Are you open on Friday morning?", clientMessageId: "m-1734510000-01" },
      status: 200,
      response: ref("ChatSession"),
      responseExample: chatSession,
      errors: [401],
    },

    // ----------------------------------------------------------------- Media
    {
      method: "get",
      path: "/v1/media/{id}",
      tag: "Media",
      summary: "Load a picture",
      description: "The picture itself (JPEG or PNG; the Content-Type says which). The URLs in other answers already point here. Cache it forever: an id never changes its picture.",
      auth: "public",
      params: [{ name: "id", description: "The picture's id.", example: "med_flatwhite" }],
      responseContentType: "image/jpeg",
      responseDescription: "The picture's bytes.",
      errors: [404],
    },
    {
      method: "post",
      path: "/merchant/media",
      tag: "Media",
      summary: "Upload a picture",
      description: "Uploads a JPEG or PNG of up to 5 MB as a base64 `data:` URL. Use the returned `url` as a product's or the logo's image.",
      auth: "staff",
      body: UploadSchema,
      bodyExample: { dataUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD..." },
      status: 201,
      response: obj({ id: str(), url: str("Full public URL of the picture."), mimeType: oneOf(["image/jpeg", "image/png"]), sizeBytes: int() }),
      responseExample: { id: "med_7c41d2", url: "https://app.ordr.ae/v1/media/med_7c41d2", mimeType: "image/jpeg", sizeBytes: 184213 },
      errors: [413],
    },
  ],
};
