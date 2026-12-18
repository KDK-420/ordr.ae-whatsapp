import { anyObject, arr, bool, dateTime, int, money, nullable, num, obj, oneOf, ref, str } from "../openapi";
import type { EndpointGroup } from "./index";
import { CategorySchema, OfferingSchema } from "../../merchant/catalog.controller";
import { DraftSchema, ReplySchema, StatusSchema } from "../../merchant/conversations.controller";
import { TransitionSchema } from "../../merchant/orders.controller";

/** Copy stored per language, e.g. { en: "Iced latte", ar: "لاتيه مثلج" }. */
const localized = (description = 'Text per language, e.g. { "en": "Iced latte", "ar": "لاتيه مثلج" }.') => ({ type: "object", additionalProperties: { type: "string" }, description });

const customer = nullable(obj({ id: str(), "name?": str("The name on WhatsApp, if known."), "waId?": str("WhatsApp number, digits only, e.g. 971501234567."), "language?": str("en or ar.") }));

const id = (what: string) => ({ name: "id", description: `The ${what}'s id.` });

// ---------------------------------------------------------------------------
// Shared shapes
// ---------------------------------------------------------------------------

const StaffOrderItem = obj({
  "id?": str(),
  offeringId: str("The product or service ordered."),
  "variantId?": str(),
  "variantTitle?": str("e.g. Large."),
  title: str("The product name as ordered."),
  quantity: int(),
  unitPriceMinor: money("Price of one, before options, in fils."),
  modifiers: arr(obj({ groupId: str(), optionId: str(), title: str("e.g. Oat milk."), priceDeltaMinor: money("What the option adds, in fils (can be 0).") }), "Options picked (milk, sugar, extra shot)."),
  lineTotalMinor: money("quantity × (unit price + options), in fils."),
  "notes?": str("The customer's note for this line."),
  "stationId?": str("Kitchen station that prepares it."),
  "kitchenStatus?": oneOf(["queued", "preparing", "ready", "served"]),
  "startedAt?": dateTime(),
  "readyAt?": dateTime(),
});

const StaffOrderStates = obj(
  {
    initial: str("Status of a new order, e.g. placed."),
    states: arr(str(), "Every status, in board order: lay out one column per status."),
    transitions: arr(obj({ from: str(), to: str(), on: str("The event to send to POST /merchant/orders/{id}/transition.") })),
    terminal: arr(str(), "Finished statuses (completed, cancelled, rejected)."),
  },
  "The business's status flow. A café's (event in brackets): placed [accept] accepted [start] preparing [ready] ready, then [complete] completed for pickup and dine-in, or [dispatch] out_for_delivery [deliver] delivered [complete] completed. placed can also be [reject]ed or [cancel]led; accepted can be [cancel]led.",
);

const StaffOrder = obj({
  id: str(),
  tenantId: str(),
  number: int("Short order number shown to the customer and the kitchen, e.g. 1042."),
  kind: oneOf(["order", "booking", "appointment", "stay"], "order for food and goods; the others are bookings."),
  status: str("Current status; one of `states.states`."),
  fulfillmentType: str("pickup, delivery, dine_in, at_venue, ..."),
  source: oneOf(["whatsapp", "pos", "web"], "Where the order came from."),
  customerId: str(),
  "conversationId?": str("The WhatsApp conversation, to open it in the inbox."),
  items: arr(ref("StaffOrderItem")),
  "resourceId?": str("Bookings: the staff member or room."),
  "scheduledAt?": dateTime("Bookings: start. Stays: check-in."),
  "durationMinutes?": int(),
  "checkOutAt?": dateTime("Stays only."),
  "guests?": int("Stays only."),
  "propertyId?": str("Stays only."),
  "propertyName?": str("Stays only: the resort's name."),
  "branchId?": str(),
  "tableLabel?": str("Dine-in: the table, e.g. T4."),
  "contactName?": str(),
  "contactPhone?": str(),
  "discountMinor?": money("Discount given, in fils."),
  "discountReason?": str(),
  "clientRef?": str(),
  "publicToken?": str("Id of the customer's tracking page."),
  "firedAt?": dateTime("Sent to the kitchen."),
  "readyAt?": dateTime(),
  "completedAt?": dateTime(),
  currency: str("e.g. AED."),
  subtotalMinor: money(),
  deliveryFeeMinor: money(),
  vatMinor: money(),
  totalMinor: money(),
  paymentStatus: oneOf(["unpaid", "pending", "paid", "failed", "refunded"]),
  "paymentMethod?": str("e.g. cash, card."),
  "deliveryLocation?": obj({ latitude: num(), longitude: num(), "name?": str(), "address?": str(), "notes?": str() }, "Delivery: where to go."),
  "notes?": str("The customer's note for the whole order."),
  createdAt: dateTime(),
  updatedAt: dateTime(),
  customer,
  "event?": anyObject("Event businesses only: the venue, the advance payment received and the team. Cafés never get it."),
  allowedEvents: arr(str(), 'Events that may be sent now, e.g. ["accept", "reject", "cancel"]. Show one button each.'),
  isTerminal: bool("True once the order is finished; no more buttons."),
});

const InboxConversation = obj({
  id: str(),
  status: oneOf(["bot", "human", "closed"], "bot: the assistant answers; human: a person took over and the assistant stays quiet; closed: done."),
  customer,
  "lastInboundAt?": dateTime("When the customer last wrote."),
  updatedAt: dateTime(),
  "lastMessage?": obj({ direction: oneOf(["in", "out"], "in: from the customer; out: from the business."), kind: str(), preview: str("One line of text for the list."), createdAt: dateTime() }),
  windowOpen: bool("WhatsApp allows a free-form reply only within 24 hours of the customer's last message. When false, disable the composer."),
  "windowClosesAt?": dateTime("When the 24-hour reply window ends."),
  "openRequest?": obj(
    { id: str(), "reason?": str(), "preview?": str("What the customer asked."), createdAt: dateTime(), lastAlertedAt: dateTime(), alerts: int("How many times the team was alerted.") },
    "Present while the customer is waiting for a person. Show it prominently; replying resolves it.",
  ),
});

const InboxMessage = obj({
  id: str(),
  direction: oneOf(["in", "out"], "in: from the customer; out: from the business (assistant or staff)."),
  kind: str("text, media, location, interactive, ..."),
  preview: str("The message as one line of text: show this when you do not draw the kind yourself."),
  payload: anyObject("The full WhatsApp message. Inbound media has { kind: \"media\", mediaId, mimeType }: load it from GET /merchant/conversations/{id}/media/{messageId}."),
  "status?": str("Outbound only: sent, delivered, read or failed."),
  createdAt: dateTime(),
  "quoted?": obj({ id: str(), direction: oneOf(["in", "out"]), preview: str() }, "The message this one replies to."),
});

const AssistantAction = obj({
  id: str(),
  at: dateTime(),
  tool: str("e.g. checkout, confirm_booking, hand_over_to_human."),
  label: str("In words, e.g. Place an order."),
  ok: bool("False when the action failed."),
  "result?": str("What came of it, in a sentence."),
});

const StaffCategory = obj({ id: str(), tenantId: str(), name: localized(), sortOrder: int("Lower comes first."), isActive: bool("False hides it from customers.") });

const option = obj({ id: str(), name: localized(), priceDeltaMinor: money("What the option adds, in fils."), sortOrder: int(), isActive: bool() });

const StaffOffering = obj({
  id: str(),
  tenantId: str(),
  "categoryId?": str(),
  type: oneOf(["product", "service", "stay", "class"], "A café only uses product."),
  name: localized(),
  "description?": localized(),
  priceMinor: money(),
  currency: str("e.g. AED."),
  "durationMinutes?": int("Services only."),
  "imageUrl?": str(),
  "stock?": int("Units on hand; missing means not tracked."),
  "propertyId?": str("Stays only."),
  "maxGuests?": int("Stays only."),
  "units?": int("Stays only."),
  sortOrder: int(),
  isActive: bool("False hides it from customers (sold out, off the menu)."),
  modifierGroups: arr(obj({ id: str(), name: localized(), minSelect: int("0 means optional."), maxSelect: int(), sortOrder: int(), options: arr(option) }), "Option groups, e.g. Milk (pick 1) or Extras (pick up to 3)."),
  "variants?": arr(obj({ id: str(), name: localized(), "sku?": str(), "priceMinor?": money("Replaces the product price when set."), "stock?": int(), sortOrder: int(), isActive: bool() }), "Sizes or weights; missing or empty means one plain product."),
});

// ---------------------------------------------------------------------------
// Examples (RAZAT Cafe, Dubai)
// ---------------------------------------------------------------------------

const cafeStates = {
  initial: "placed",
  states: ["placed", "accepted", "preparing", "ready", "out_for_delivery", "delivered", "completed", "cancelled", "rejected"],
  transitions: [
    { from: "placed", to: "accepted", on: "accept" },
    { from: "placed", to: "rejected", on: "reject" },
    { from: "placed", to: "cancelled", on: "cancel" },
    { from: "accepted", to: "preparing", on: "start" },
    { from: "accepted", to: "cancelled", on: "cancel" },
    { from: "preparing", to: "ready", on: "ready" },
    { from: "ready", to: "out_for_delivery", on: "dispatch" },
    { from: "ready", to: "completed", on: "complete" },
    { from: "out_for_delivery", to: "delivered", on: "deliver" },
    { from: "delivered", to: "completed", on: "complete" },
  ],
  terminal: ["completed", "cancelled", "rejected"],
};

const exampleOrder = {
  id: "ord_7f3a",
  tenantId: "ten_1",
  number: 1042,
  kind: "order",
  status: "placed",
  fulfillmentType: "delivery",
  source: "whatsapp",
  customerId: "cus_51",
  conversationId: "conv_88",
  items: [
    { offeringId: "off_latte", title: "Spanish Latte", quantity: 2, unitPriceMinor: 2200, modifiers: [{ groupId: "grp_milk", optionId: "opt_oat", title: "Oat milk", priceDeltaMinor: 300 }], lineTotalMinor: 5000 },
    { offeringId: "off_croissant", title: "Pistachio Croissant", quantity: 1, unitPriceMinor: 1800, modifiers: [], lineTotalMinor: 1800 },
  ],
  currency: "AED",
  subtotalMinor: 6800,
  deliveryFeeMinor: 1000,
  vatMinor: 340,
  totalMinor: 7800,
  paymentStatus: "unpaid",
  paymentMethod: "cash",
  deliveryLocation: { latitude: 25.2048, longitude: 55.2708, address: "Al Wasl Rd, Jumeirah 1, Villa 12" },
  createdAt: "2026-12-18T07:41:00.000Z",
  updatedAt: "2026-12-18T07:41:00.000Z",
  customer: { id: "cus_51", name: "Omar", waId: "971501234567", language: "en" },
  allowedEvents: ["accept", "reject", "cancel"],
  isTerminal: false,
};

const exampleConversation = {
  id: "conv_88",
  status: "bot",
  customer: { id: "cus_51", name: "Omar", waId: "971501234567", language: "en" },
  lastInboundAt: "2026-12-18T07:43:00.000Z",
  updatedAt: "2026-12-18T07:43:10.000Z",
  lastMessage: { direction: "in", kind: "text", preview: "Can I get it without sugar?", createdAt: "2026-12-18T07:43:00.000Z" },
  windowOpen: true,
  windowClosesAt: "2026-12-19T07:43:00.000Z",
  openRequest: { id: "req_3", reason: "customer asked for a person", preview: "Can I get it without sugar?", createdAt: "2026-12-18T07:43:05.000Z", lastAlertedAt: "2026-12-18T07:43:05.000Z", alerts: 1 },
};

const exampleCategory = { id: "cat_coffee", tenantId: "ten_1", name: { en: "Coffee", ar: "قهوة" }, sortOrder: 0, isActive: true };
const exampleOffering = {
  id: "off_latte",
  tenantId: "ten_1",
  categoryId: "cat_coffee",
  type: "product",
  name: { en: "Spanish Latte", ar: "سبانش لاتيه" },
  description: { en: "Double shot with condensed milk." },
  priceMinor: 2200,
  currency: "AED",
  imageUrl: "https://app.ordr.ae/v1/media/med_456",
  sortOrder: 0,
  isActive: true,
  modifierGroups: [
    {
      id: "grp_milk",
      name: { en: "Milk", ar: "الحليب" },
      minSelect: 0,
      maxSelect: 1,
      sortOrder: 0,
      options: [
        { id: "opt_full", name: { en: "Full cream" }, priceDeltaMinor: 0, sortOrder: 0, isActive: true },
        { id: "opt_oat", name: { en: "Oat milk" }, priceDeltaMinor: 300, sortOrder: 1, isActive: true },
      ],
    },
  ],
};

const conversationId = { name: "id", description: "The conversation's id." };

export const staffEndpoints: EndpointGroup = {
  schemas: { StaffOrder, StaffOrderItem, StaffOrderStates, InboxConversation, InboxMessage, AssistantAction, StaffCategory, StaffOffering },
  endpoints: [
    // ------------------------------------------------------------------ Orders
    {
      method: "get",
      path: "/merchant/orders",
      tag: "Orders",
      summary: "List orders for the board",
      description:
        "The orders screen. Returns the orders plus the business's status flow (`states`), so you can draw one column per status and label the buttons. Each order lists the events you may send now in `allowedEvents`. Poll it, or refresh when a live update arrives. A crew login gets 403.",
      auth: "staff",
      query: [
        { name: "scope", description: "board (default): open orders plus those finished in the last 24 hours. active: open orders only. all: the most recent, any status.", schema: oneOf(["board", "active", "all"]) },
        { name: "limit", description: "Most orders per list, 1 to 500 (default 100).", schema: int(undefined, { minimum: 1, maximum: 500, default: 100 }) },
        { name: "kind", description: "Only for businesses that sell goods and take bookings: shop for goods orders (with the shop flow in `states`), events for bookings. Leave it out otherwise.", schema: oneOf(["shop", "events"]) },
      ],
      response: obj({ orders: arr(ref("StaffOrder"), "Open orders first."), states: ref("StaffOrderStates") }),
      responseExample: { orders: [exampleOrder], states: cafeStates },
      errors: [403],
    },
    {
      method: "get",
      path: "/merchant/orders/{id}",
      tag: "Orders",
      summary: "One order",
      description: "The order detail screen: items, options, totals, customer, delivery address and the buttons to show (`allowedEvents`).",
      auth: "staff",
      params: [id("order")],
      response: ref("StaffOrder"),
      responseExample: exampleOrder,
      errors: [403, 404],
    },
    {
      method: "post",
      path: "/merchant/orders/{id}/transition",
      tag: "Orders",
      summary: "Move an order along",
      description:
        "Sends one event from the order's `allowedEvents`. A café's flow (status, then the event that moves it on): placed: accept, reject or cancel; accepted: start or cancel; preparing: ready; ready: complete (pickup, dine-in) or dispatch (delivery); out_for_delivery: deliver; delivered: complete. completed, cancelled and rejected are final. The customer is told on WhatsApp. Answers the updated order. 409 when the event is not allowed from the current status (someone else moved it first: reload). 404 when the order does not exist.",
      auth: "staff",
      params: [id("order")],
      body: TransitionSchema,
      bodyExample: { event: "accept" },
      response: ref("StaffOrder"),
      errors: [403, 404, 409],
    },

    // ------------------------------------------------------------------ Inbox
    {
      method: "get",
      path: "/merchant/conversations",
      tag: "Inbox",
      summary: "List conversations",
      description: "The inbox list, most recently active first (up to 200). Conversations with `openRequest` have a customer waiting for a person: show them on top or with a badge.",
      auth: "staff",
      query: [{ name: "status", description: "Only conversations with this status. Leave it out for all.", schema: oneOf(["bot", "human", "closed"]) }],
      response: obj({ conversations: arr(ref("InboxConversation")) }),
      responseExample: { conversations: [exampleConversation] },
      errors: [403],
    },
    {
      method: "get",
      path: "/merchant/conversations/{id}",
      tag: "Inbox",
      summary: "One conversation with its messages",
      description:
        "The chat screen: the conversation, its last 200 messages (oldest first), and what the assistant actually did in that time (placed an order, booked, asked for a person), so staff can check what it promised.",
      auth: "staff",
      params: [conversationId],
      response: obj({ conversation: ref("InboxConversation"), messages: arr(ref("InboxMessage"), "Oldest first."), actions: arr(ref("AssistantAction"), "Oldest first.") }),
      responseExample: {
        conversation: exampleConversation,
        messages: [
          { id: "wamid.HBgM1", direction: "in", kind: "text", preview: "Hi, 2 Spanish lattes with oat milk please", payload: { kind: "text", text: "Hi, 2 Spanish lattes with oat milk please" }, createdAt: "2026-12-18T07:40:00.000Z" },
          { id: "wamid.HBgM2", direction: "out", kind: "text", preview: "Done! Order #1042, AED 78.00 with delivery.", payload: { kind: "text", text: "Done! Order #1042, AED 78.00 with delivery." }, status: "read", createdAt: "2026-12-18T07:41:02.000Z" },
        ],
        actions: [{ id: "run_9:0", at: "2026-12-18T07:41:00.000Z", tool: "checkout", label: "Place an order", ok: true, result: "Order #1042 placed, AED 78.00." }],
      },
      errors: [403, 404],
    },
    {
      method: "get",
      path: "/merchant/conversations/{id}/media/{messageId}",
      tag: "Inbox",
      summary: "A picture, voice note or file the customer sent",
      description:
        "The raw bytes of an inbound media message, with its real content type (image/jpeg, audio/ogg, application/pdf, ...). Fetched from WhatsApp on demand, so it can take a moment; WhatsApp keeps media for about 30 days. Send the Bearer token (load it yourself rather than handing the URL to an image view). 404 when the message has no media. Up to 16 MB; may cache for an hour.",
      auth: "staff",
      params: [conversationId, { name: "messageId", description: "The message's `id`." }],
      responseContentType: "application/octet-stream",
      responseDescription: "The file. The Content-Type header says what it is.",
      errors: [403, 404],
    },
    {
      method: "post",
      path: "/merchant/conversations/{id}/messages",
      tag: "Inbox",
      summary: "Reply to the customer",
      description:
        "Sends a text on WhatsApp and answers the sent message. Set `replyToMessageId` to quote one of the thread's messages. Replying also resolves the customer's open request for a person; the assistant keeps working on the thread unless you set the status to human. 409 when the 24-hour window is closed (`windowOpen` is false): WhatsApp then allows only template messages. 404 when the conversation, or the quoted message, is not found.",
      auth: "staff",
      params: [conversationId],
      body: ReplySchema,
      bodyExample: { text: "Sure Omar, no sugar. It's on its way!" },
      status: 201,
      response: ref("InboxMessage"),
      errors: [403, 404, 409],
    },
    {
      method: "post",
      path: "/merchant/conversations/{id}/typing",
      tag: "Inbox",
      summary: "Staff is typing",
      description: "Call every few seconds while the reply box has text. The assistant holds its replies on this conversation for about 8 seconds after each call, so it does not talk over staff. No body.",
      auth: "staff",
      params: [conversationId],
      status: 204,
      errors: [403, 404],
    },
    {
      method: "post",
      path: "/merchant/conversations/{id}/requests/resolve",
      tag: "Inbox",
      summary: "Mark the customer's request handled",
      description: "Clears the open request for a person when it was handled another way (a phone call, at the counter). No body. Answers the conversation without `openRequest`.",
      auth: "staff",
      params: [conversationId],
      response: ref("InboxConversation"),
      errors: [403, 404],
    },
    {
      method: "post",
      path: "/merchant/conversations/{id}/draft",
      tag: "Inbox",
      summary: "Draft a reply with the assistant",
      description:
        "The assistant writes a reply for staff to edit and send with POST .../messages; nothing is sent. `instruction` steers it (e.g. \"apologise, the croissants are sold out\"). Answers 503 when the assistant is not set up for this business; hide the button then.",
      auth: "staff",
      params: [conversationId],
      body: DraftSchema,
      bodyExample: { instruction: "Apologise, pistachio croissants are sold out; offer the almond one." },
      response: obj({ text: str("The suggested reply.") }),
      errors: [403, 404],
    },
    {
      method: "post",
      path: "/merchant/conversations/{id}/status",
      tag: "Inbox",
      summary: "Take over, hand back or close",
      description: "human: a person takes over and the assistant stops replying. bot: hand back to the assistant. closed: done. Answers the updated conversation.",
      auth: "staff",
      params: [conversationId],
      body: StatusSchema,
      bodyExample: { status: "human" },
      response: ref("InboxConversation"),
      errors: [403, 404],
    },

    // ------------------------------------------------------------------ Catalog
    {
      method: "get",
      path: "/merchant/catalog",
      tag: "Catalog",
      summary: "Every category and product",
      description: "The menu editor: all categories and products, hidden ones included (`isActive` false). Group products by `categoryId` and sort by `sortOrder`.",
      auth: "staff",
      response: obj({ categories: arr(ref("StaffCategory")), offerings: arr(ref("StaffOffering")) }),
      responseExample: { categories: [exampleCategory], offerings: [exampleOffering] },
      errors: [403],
    },
    {
      method: "post",
      path: "/merchant/catalog/categories",
      tag: "Catalog",
      summary: "Add a category",
      description: "`name` needs text in at least one language. Answers the new category.",
      auth: "staff",
      body: CategorySchema,
      bodyExample: { name: { en: "Cold drinks", ar: "مشروبات باردة" }, sortOrder: 2 },
      status: 201,
      response: ref("StaffCategory"),
      errors: [403],
    },
    {
      method: "patch",
      path: "/merchant/catalog/categories/{id}",
      tag: "Catalog",
      summary: "Change a category",
      description: "Send only the fields to change, e.g. { \"isActive\": false } to hide it. Answers the updated category.",
      auth: "staff",
      params: [id("category")],
      body: CategorySchema.partial(),
      bodyExample: { isActive: false },
      response: ref("StaffCategory"),
      errors: [403, 404],
    },
    {
      method: "post",
      path: "/merchant/catalog/offerings",
      tag: "Catalog",
      summary: "Add a product",
      description:
        "Prices are in fils. `modifierGroups` replaces the option groups (milk, extras); each group needs at least one option and `minSelect` cannot exceed `maxSelect`. Upload a picture first (Media) and pass its URL as `imageUrl`. 400 when `categoryId` is not one of this business's categories. Answers the new product.",
      auth: "staff",
      body: OfferingSchema,
      bodyExample: {
        categoryId: "cat_coffee",
        name: { en: "Spanish Latte", ar: "سبانش لاتيه" },
        description: { en: "Double shot with condensed milk." },
        priceMinor: 2200,
        modifierGroups: [{ name: { en: "Milk" }, minSelect: 0, maxSelect: 1, options: [{ name: { en: "Full cream" } }, { name: { en: "Oat milk" }, priceDeltaMinor: 300 }] }],
      },
      status: 201,
      response: ref("StaffOffering"),
      errors: [403],
    },
    {
      method: "patch",
      path: "/merchant/catalog/offerings/{id}",
      tag: "Catalog",
      summary: "Change a product",
      description: "Send only the fields to change: { \"isActive\": false } marks it sold out, { \"priceMinor\": 2400 } changes the price. Sending `modifierGroups` replaces all option groups. Answers the updated product.",
      auth: "staff",
      params: [id("product")],
      body: OfferingSchema.partial(),
      bodyExample: { isActive: false },
      response: ref("StaffOffering"),
      errors: [403, 404],
    },

    // ------------------------------------------------------------------ Bookings
    {
      method: "get",
      path: "/merchant/bookings",
      tag: "Bookings",
      summary: "Bookings in a date range",
      description:
        "The calendar: every booking scheduled in the window, any status, plus the staff and rooms (`resources`) to lay them out by. Bookings use the same shape and status buttons as orders; move them along with POST /merchant/orders/{id}/transition. The window is at most two months.",
      auth: "staff",
      query: [
        { name: "from", description: "Start, ISO date or date-time. Default: 24 hours ago.", schema: dateTime(), example: "2026-12-18T00:00:00+04:00" },
        { name: "to", description: "End, after `from`, at most two months later. Default: 7 days after `from`.", schema: dateTime(), example: "2026-12-25T00:00:00+04:00" },
      ],
      response: obj({
        bookings: arr(ref("StaffOrder"), "Each has `scheduledAt` and `durationMinutes`; `resourceId` says whose column it goes in."),
        resources: arr(
          obj({
            id: str(),
            tenantId: str(),
            type: oneOf(["staff", "room", "asset"]),
            name: localized(),
            hours: anyObject('Working hours per weekday, e.g. { "mon": [{ "start": "09:00", "end": "17:00" }] }; a missing day is closed.'),
            skills: arr(str(), "Product ids this resource can serve; empty means all."),
            sortOrder: int(),
            isActive: bool(),
          }),
          "Staff, rooms and equipment, inactive ones included.",
        ),
        states: ref("StaffOrderStates"),
        timezone: str("IANA time zone for showing times, e.g. Asia/Dubai."),
      }),
      errors: [403],
    },

    // ------------------------------------------------------------------ Home
    {
      method: "get",
      path: "/merchant/home",
      tag: "Home",
      summary: "Today's summary",
      description:
        "The first screen after sign-in: money in and out, what is coming up and how many customers are waiting for a person (`chatsWaiting`). `money` is only sent to owners; other staff do not get it. Do not cache.",
      auth: "staff",
      query: [{ name: "period", description: "The stretch the money block covers (default month).", schema: oneOf(["day", "week", "month"]) }],
      response: obj({
        timezone: str("e.g. Asia/Dubai."),
        currency: str("e.g. AED."),
        today: str("Today's local date, YYYY-MM-DD."),
        "money?": obj(
          {
            period: oneOf(["day", "week", "month"]),
            from: str("YYYY-MM-DD."),
            to: str("YYYY-MM-DD (today)."),
            now: obj({ inMinor: money("Taken in, less refunds."), outMinor: money("Paid for expenses, VAT included."), leftMinor: money("In minus out; can be negative.") }),
            before: obj({ inMinor: money(), outMinor: money(), leftMinor: money() }, "The same number of days just before, to compare."),
            months: arr(obj({ month: str("YYYY-MM."), inMinor: money(), outMinor: money() }), "The last six months, oldest first."),
            owed: obj({
              totalMinor: money("Still owed by customers."),
              count: int(),
              items: arr(obj({ key: str("Unique key, e.g. o:<order id>."), ref: str("What to show, e.g. #1042."), "customerName?": str(), dueMinor: money(), at: dateTime() }), "The five oldest."),
            }),
          },
          "Owners only.",
        ),
        classes: obj({ sessions: arr(anyObject("A class in the next 7 days (academies only)."), "Empty for a café."), waiting: arr(anyObject("A class with a waiting list."), "Empty for a café.") }),
        passes: arr(anyObject("A class pass that runs out soon (academies only)."), "Empty for a café."),
        lessons: arr(obj({ id: str(), number: int(), title: str(), scheduledAt: dateTime(), status: str("requested ones still need confirming."), "customerName?": str() }), "Bookings in the next 7 days, soonest first."),
        chatsWaiting: int("Customers waiting for a person to answer: badge the Inbox with it."),
        week: obj({ from: str("Monday, YYYY-MM-DD."), attended: int(), noShows: int(), activePasses: int(), lessonsAhead: int() }, "This week's numbers (mostly for academies)."),
      }),
      responseExample: {
        timezone: "Asia/Dubai",
        currency: "AED",
        today: "2026-12-18",
        money: {
          period: "day",
          from: "2026-12-18",
          to: "2026-12-18",
          now: { inMinor: 482500, outMinor: 96000, leftMinor: 386500 },
          before: { inMinor: 451000, outMinor: 120000, leftMinor: 331000 },
          months: [{ month: "2026-12", inMinor: 7650000, outMinor: 2140000 }],
          owed: { totalMinor: 7800, count: 1, items: [{ key: "o:ord_7f3a", ref: "#1042", customerName: "Omar", dueMinor: 7800, at: "2026-12-18T07:41:00.000Z" }] },
        },
        classes: { sessions: [], waiting: [] },
        passes: [],
        lessons: [],
        chatsWaiting: 1,
        week: { from: "2026-12-14", attended: 0, noShows: 0, activePasses: 0, lessonsAhead: 0 },
      },
      errors: [403],
    },
  ],
};
