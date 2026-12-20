import { anyObject, arr, bool, dateTime, int, money, nullable, num, obj, oneOf, ref, str } from "../openapi";
import type { Endpoint, Param } from "../openapi";
import type { EndpointGroup } from "./index";
import {
  BranchSchema,
  HeldTicketSchema,
  KdsAdvanceSchema,
  KdsLineSchema,
  PosOrderSchema,
  PosPaymentSchema,
  PosQuoteSchema,
  PurchaseSchema,
  RecipeSchema,
  StockAdjustmentSchema,
  StockItemCreateSchema,
  StockItemSchema,
  SupplierSchema,
} from "../../suite/suite.controllers";

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

const MODULES = ["storefront", "pos", "kds", "inventory", "whatsapp"] as const;
const KITCHEN_STATUS = ["queued", "preparing", "ready", "served"] as const;
const MOVEMENT_TYPES = ["sale", "sale_reversal", "purchase", "adjustment", "wastage", "count"] as const;
const PAYMENT_METHODS = ["cash", "card", "online", "transfer", "other"] as const;

const branchQuery = (what = "Which branch. Leave out for the first active branch."): Param => ({ name: "branchId", description: what, example: "br_1" });
const dateQuery: Param = { name: "date", description: "A local day, YYYY-MM-DD, in the business's time zone. Leave out for today.", schema: str(undefined, { pattern: "^\\d{4}-\\d{2}-\\d{2}$" }), example: "2026-12-18" };

const moduleNote = (module: string) => `Needs the ${module} module: 403 when the business does not have it.`;
const BRANCH_404 = "404 when `branchId` names a branch that does not exist or is switched off.";

const hex = (what: string) => str(`${what}, as #RRGGBB.`);

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const SuiteStation = obj({ id: str(), name: str("Shown on the kitchen screen, e.g. Grill or Bar."), categoryIds: arr(str(), "Menu categories this station prepares. A line goes to the station that lists its category, else to the first station.") });

const SuiteBranch = obj({
  id: str(),
  tenantId: str(),
  name: str(),
  "address?": str(),
  "phone?": str(),
  stations: arr(ref("SuiteStation"), "Kitchen stations; at least one."),
  sortOrder: int(),
  isActive: bool(),
});

const SuiteTheme = obj({
  swatch: oneOf(["espresso", "olive_grove", "chili", "ocean", "midnight", "custom"], "The colour set the owner picked; custom means the colours below were chosen one by one."),
  staffColors: oneOf(["ordr", "store"], "What staff screens wear: ordr's own look, or the business's colours."),
  primary: hex("Buttons and active states; white text sits on it"),
  accent: hex("Badges and highlights; dark text sits on it"),
  ink: hex("Dark chrome: sidebars, headers"),
  background: hex("Screen background"),
  text: hex("Body text"),
  "logoUrl?": str(),
  "coverImageUrl?": str(),
  "tagline?": str(),
});

const SuiteView = obj({
  tenant: obj({ id: str(), name: str(), slug: str(), timezone: str("IANA time zone, e.g. Asia/Dubai.") }),
  modules: arr(oneOf(MODULES), "Modules this business has. Hide the screens of the others: their endpoints answer 403."),
  theme: ref("SuiteTheme"),
  branches: arr(ref("SuiteBranch"), "Active branches. A business always has at least one."),
  currency: str("ISO code, e.g. AED."),
  vatRate: num("VAT as a fraction, e.g. 0.05."),
  vatInclusive: bool("True when menu prices already include VAT."),
  deliveryFeeMinor: money("Delivery fee in fils, added to delivery orders."),
  user: obj({ name: nullable(str()), email: str(), role: oneOf(["owner", "staff", "crew", "agent"]) }, "The signed-in login."),
});

const SuiteChangeEvent = obj(
  {
    type: str("What changed, e.g. order.placed, order.status_changed, order.paid, kitchen.changed."),
    "orderId?": str(),
    "branchId?": str("Ignore events of other branches if the screen shows one branch."),
    at: dateTime(),
  },
  "The data of a `change` event. It is only a hint: refetch what the screen shows.",
);

const Modifier = obj({ groupId: str(), optionId: str(), title: str(), priceDeltaMinor: money("What the option adds to the unit price, in fils.") });

const posLineProps = {
  "id?": str("The line's id; used by the kitchen endpoints."),
  offeringId: str("The menu item."),
  "variantId?": str(),
  "variantTitle?": str(),
  title: str(),
  quantity: int(),
  unitPriceMinor: money("The item's base price in fils, before options."),
  modifiers: arr(ref("PosModifier")),
  lineTotalMinor: money("(unit price + options) x quantity, in fils."),
  "notes?": str(),
  "stationId?": str("The kitchen station that prepares it."),
  "kitchenStatus?": oneOf(KITCHEN_STATUS),
  "startedAt?": dateTime(),
  "readyAt?": dateTime(),
};
const PosLine = obj(posLineProps);

const PosPayment = obj({
  id: str(),
  tenantId: str(),
  "orderId?": str(),
  kind: oneOf(["payment", "refund"]),
  "note?": str(),
  "branchId?": str(),
  method: oneOf(PAYMENT_METHODS),
  amountMinor: money("Always positive, in fils."),
  "tenderedMinor?": money("Cash handed over, in fils."),
  "changeMinor?": money("Change given back, in fils."),
  "reference?": str("Card slip or terminal reference."),
  "createdBy?": str(),
  createdAt: dateTime(),
});

const PosOrder = obj(
  {
    id: str(),
    tenantId: str(),
    number: int("Per-business order number, shown to customers and the kitchen."),
    kind: oneOf(["order", "booking", "appointment", "stay"], "Always order here."),
    status: str("Order state, e.g. placed, accepted, preparing, ready, out_for_delivery, delivered, completed, cancelled, rejected."),
    fulfillmentType: oneOf(["dine_in", "pickup", "delivery"]),
    source: oneOf(["whatsapp", "pos", "web"], "Where it was placed: WhatsApp, this till, or the online store."),
    customerId: str(),
    "conversationId?": str(),
    items: arr(ref("PosLine")),
    "branchId?": str(),
    "tableLabel?": str(),
    "contactName?": str(),
    "contactPhone?": str("Digits in international form, e.g. 971501234567."),
    "discountMinor?": money(),
    "discountReason?": str(),
    "clientRef?": str(),
    "publicToken?": str("Token of the customer's tracking page."),
    "firedAt?": dateTime("When it was sent to the kitchen."),
    "readyAt?": dateTime(),
    "completedAt?": dateTime(),
    currency: str(),
    subtotalMinor: money(),
    deliveryFeeMinor: money(),
    vatMinor: money(),
    totalMinor: money(),
    paymentStatus: oneOf(["unpaid", "pending", "paid", "failed", "refunded"], "pending means part-paid."),
    "paymentMethod?": str(),
    "deliveryLocation?": anyObject("Delivery address: address, and latitude/longitude when known."),
    "notes?": str(),
    createdAt: dateTime(),
    updatedAt: dateTime(),
    payments: arr(ref("PosPayment"), "Money taken for this order, oldest first."),
    paidMinor: money("Paid so far, in fils."),
    dueMinor: money("Still to pay, in fils."),
    "customerName?": str(),
  },
  "An order as the till sees it, with its payments.",
);

const PosQuote = obj({
  currency: str(),
  lines: arr(obj({ ...posLineProps, "categoryId?": str(), "imageUrl?": str() }), "Priced lines: the PosLine fields without kitchen ones, plus categoryId and imageUrl."),
  subtotalMinor: money(),
  discountMinor: money(),
  deliveryFeeMinor: money(),
  vatMinor: money(),
  vatRate: num(),
  vatInclusive: bool(),
  totalMinor: money(),
});

const PosDayReport = obj({
  date: str("YYYY-MM-DD."),
  branch: obj({ id: str(), name: str() }),
  orders: int("Orders sold (cancelled and rejected left out)."),
  cancelled: int(),
  grossMinor: money(),
  vatMinor: money(),
  discountMinor: money(),
  averageMinor: money("Average order value."),
  collectedMinor: money(),
  unpaidMinor: money(),
  byMethod: arr(obj({ method: str(), amountMinor: money(), count: int() })),
  bySource: arr(obj({ source: str(), orders: int(), grossMinor: money() })),
  byType: arr(obj({ type: str("Fulfilment type."), orders: int(), grossMinor: money() })),
  topItems: arr(obj({ title: str(), quantity: int(), grossMinor: money() }), "Best sellers by quantity, at most 10."),
  currency: str(),
});

const PosHeldTicket = obj({ id: str(), tenantId: str(), branchId: str(), "label?": str(), payload: anyObject("The ticket exactly as the till sent it."), "createdBy?": str(), createdAt: dateTime() });

const KdsTicket = obj({
  orderId: str(),
  number: int(),
  column: oneOf(["new", "preparing", "ready", "completed"], "Where the ticket sits on the board."),
  source: str(),
  fulfillmentType: str(),
  "tableLabel?": str(),
  "contactName?": str(),
  "notes?": str(),
  firedAt: dateTime("When the kitchen clock started."),
  "startedAt?": dateTime(),
  "readyAt?": dateTime(),
  "completedAt?": dateTime(),
  lines: arr(
    obj({ id: str("Line id, for POST /merchant/kds/orders/{id}/items/{itemId}."), title: str(), quantity: int(), modifiers: arr(str(), "Option names."), "notes?": str(), status: oneOf(KITCHEN_STATUS), "stationId?": str() }),
    "The lines this view sees: a station sees only its own lines.",
  ),
});

const KdsBoard = obj({
  branch: obj({ id: str(), name: str() }),
  stations: arr(ref("SuiteStation")),
  stationId: nullable(str("The station shown, or null for all stations (the pass).")),
  tickets: arr(ref("KdsTicket"), "Open tickets oldest first, then up to 12 finished ones, newest first."),
  stats: obj({ todayOrders: int(), avgPrepSeconds: nullable(int()), pending: int(), completed: int() }),
  serverTime: dateTime("Use it to run ticket timers without trusting the device clock."),
});

const stockItemProps = {
  id: str(),
  tenantId: str(),
  name: str(),
  "category?": str(),
  kind: oneOf(["ingredient", "packaging", "prepared", "resale", "supply"]),
  baseUnit: oneOf(["g", "ml", "each"], "The unit recipes and movements count in."),
  unitLabel: str("How it is bought and shown, e.g. 1kg, 1L, sleeve of 50."),
  unitSize: num("Base units in one stock unit, e.g. 1000 for a 1kg bag counted in g."),
  reorderLevel: num("In stock units; at or below it the item shows as low."),
  costMinor: money("Last cost of one stock unit, in fils."),
  isActive: bool(),
};
const InventoryItem = obj(stockItemProps);
const InventoryStockRow = obj({ ...stockItemProps, onHand: num("In stock units, rounded."), status: oneOf(["in_stock", "low", "out"]), valueMinor: money("onHand x cost, in fils.") }, "A stock item with its level at one branch.");

const InventoryMovement = obj({
  id: str(),
  tenantId: str(),
  branchId: str(),
  stockItemId: str(),
  type: oneOf(MOVEMENT_TYPES),
  quantity: num("Signed, in base units."),
  "unitCostMinor?": money(),
  "refType?": str("order or purchase."),
  "refId?": str(),
  "note?": str(),
  "createdBy?": str(),
  createdAt: dateTime(),
  itemName: str(),
  unitLabel: str(),
  units: num("Signed, in stock units."),
});

const InventoryRecipeLine = obj({
  id: str(),
  tenantId: str(),
  offeringId: str("The menu item."),
  "modifierOptionId?": str("Only used when this option was chosen (a size, an extra)."),
  stockItemId: str(),
  quantity: num("Base units used per one sold."),
  appliesTo: oneOf(["all", "takeaway", "dine_in"]),
});

const InventorySupplier = obj({ id: str(), tenantId: str(), name: str(), "phone?": str(), "email?": str(), "notes?": str(), "leadDays?": int(), isActive: bool() });

const purchaseProps = {
  id: str(),
  tenantId: str(),
  branchId: str(),
  "supplierId?": str(),
  number: int("Shown as PO-<number>."),
  status: oneOf(["draft", "ordered", "received", "cancelled"]),
  lines: arr(obj({ stockItemId: str(), quantity: num("In stock units."), unitCostMinor: money() })),
  "notes?": str(),
  totalMinor: money(),
  "orderedAt?": dateTime(),
  "receivedAt?": dateTime(),
  "createdBy?": str(),
  createdAt: dateTime(),
};
const InventoryPurchase = obj(purchaseProps);

// ---------------------------------------------------------------------------
// Examples (RAZAT Cafe, Dubai)
// ---------------------------------------------------------------------------

const exBranch = { id: "br_1", tenantId: "ten_1", name: "RAZAT Cafe, Jumeirah", address: "Jumeirah Beach Rd, Dubai", phone: "+971 4 000 0000", stations: [{ id: "st_kitchen", name: "Kitchen", categoryIds: [] }, { id: "st_bar", name: "Coffee bar", categoryIds: ["cat_coffee"] }], sortOrder: 0, isActive: true };

const exLine = { id: "itm_1", offeringId: "off_latte", title: "Spanish Latte", quantity: 2, unitPriceMinor: 2200, modifiers: [{ groupId: "grp_milk", optionId: "opt_oat", title: "Oat milk", priceDeltaMinor: 300 }], lineTotalMinor: 5000, stationId: "st_bar", kitchenStatus: "queued" };

const exPosOrder = {
  id: "ord_1",
  tenantId: "ten_1",
  number: 142,
  kind: "order",
  status: "placed",
  fulfillmentType: "dine_in",
  source: "pos",
  customerId: "cus_walkin",
  items: [exLine],
  branchId: "br_1",
  tableLabel: "T4",
  clientRef: "pos-7f3a9c2e-0001",
  publicToken: "Yk2vQ0b9h3x1T8mRzL4pWg",
  firedAt: "2026-12-18T08:15:02.000Z",
  currency: "AED",
  subtotalMinor: 5000,
  deliveryFeeMinor: 0,
  vatMinor: 238,
  totalMinor: 5000,
  paymentStatus: "paid",
  paymentMethod: "cash",
  discountMinor: 0,
  createdAt: "2026-12-18T08:15:02.000Z",
  updatedAt: "2026-12-18T08:15:03.000Z",
  payments: [{ id: "pay_1", tenantId: "ten_1", orderId: "ord_1", kind: "payment", branchId: "br_1", method: "cash", amountMinor: 5000, tenderedMinor: 10000, changeMinor: 5000, createdBy: "user:cashier@razat.ae", createdAt: "2026-12-18T08:15:03.000Z" }],
  paidMinor: 5000,
  dueMinor: 0,
  customerName: "Walk-in",
};

const exTicket = { orderId: "ord_1", number: 142, column: "preparing", source: "pos", fulfillmentType: "dine_in", tableLabel: "T4", firedAt: "2026-12-18T08:15:02.000Z", startedAt: "2026-12-18T08:16:10.000Z", lines: [{ id: "itm_1", title: "Spanish Latte", quantity: 2, modifiers: ["Oat milk"], status: "preparing", stationId: "st_bar" }] };

const exStockRow = { id: "stk_beans", tenantId: "ten_1", name: "Espresso beans", category: "Coffee", kind: "ingredient", baseUnit: "g", unitLabel: "1kg bag", unitSize: 1000, reorderLevel: 3, costMinor: 9500, isActive: true, onHand: 2.4, status: "low", valueMinor: 22800 };

const exPurchase = { id: "po_1", tenantId: "ten_1", branchId: "br_1", supplierId: "sup_1", number: 12, status: "ordered", lines: [{ stockItemId: "stk_beans", quantity: 10, unitCostMinor: 9500 }], totalMinor: 95000, orderedAt: "2026-12-18T07:00:00.000Z", createdBy: "user:owner@razat.ae", createdAt: "2026-12-18T07:00:00.000Z" };

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

const suite: Endpoint[] = [
  {
    method: "get",
    path: "/merchant/suite",
    tag: "Suite",
    summary: "The business, its modules and branches",
    description: "Call after sign-in. Says which modules the business has (show only those screens), its branches and kitchen stations, colours, currency and VAT, and who is signed in. Any role may call it.",
    auth: "staff",
    response: ref("SuiteView"),
    responseExample: {
      tenant: { id: "ten_1", name: "RAZAT Cafe", slug: "razat-cafe", timezone: "Asia/Dubai" },
      modules: ["storefront", "pos", "kds", "inventory", "whatsapp"],
      theme: { swatch: "espresso", staffColors: "store", primary: "#B4531F", accent: "#E9B87A", ink: "#2B1D14", background: "#FAF6F1", text: "#2B1D14", logoUrl: "https://app.ordr.ae/v1/media/med_123", tagline: "Specialty coffee" },
      branches: [exBranch],
      currency: "AED",
      vatRate: 0.05,
      vatInclusive: true,
      deliveryFeeMinor: 1000,
      user: { name: "Aisha", email: "owner@razat.ae", role: "owner" },
    },
  },
  {
    method: "post",
    path: "/merchant/suite/branches",
    tag: "Suite",
    summary: "Add a branch",
    description: "Owner only (403 for other roles). Without `stations` the branch gets one station, Kitchen, that takes everything.",
    auth: "staff",
    status: 201,
    body: BranchSchema,
    bodyExample: { name: "RAZAT Cafe, Marina", address: "Dubai Marina Walk", stations: [{ id: "st_kitchen", name: "Kitchen", categoryIds: [] }, { id: "st_bar", name: "Coffee bar", categoryIds: ["cat_coffee"] }] },
    response: ref("SuiteBranch"),
    errors: [403],
  },
  {
    method: "patch",
    path: "/merchant/suite/branches/{id}",
    tag: "Suite",
    summary: "Change a branch",
    description: "Owner only (403 for other roles). Send only the fields to change; `stations` replaces the whole list. `isActive: false` hides the branch everywhere.",
    auth: "staff",
    params: [{ name: "id", description: "Branch id.", example: "br_1" }],
    body: BranchSchema.partial(),
    bodyExample: { phone: "+971 4 000 0001" },
    response: ref("SuiteBranch"),
    errors: [403, 404],
  },
  {
    method: "get",
    path: "/merchant/suite/stream",
    tag: "Suite",
    summary: "Live updates (server-sent events)",
    description: [
      "Keeps the connection open and signals when an order or kitchen ticket of this business changes, so open screens can refetch. Needs at least one of the storefront, POS, KDS or inventory modules (403 otherwise). Send the token as `Authorization: Bearer`.",
      "",
      "The stream sends:",
      "- `event: hello` once on connect, `data: {\"at\": \"<ISO time>\"}`.",
      "- `event: change` for every change, `data` is a SuiteChangeEvent: `{\"type\": \"order.placed\", \"orderId\": \"ord_1\", \"branchId\": \"br_1\", \"at\": \"<ISO time>\"}`. Types include order.placed, order.status_changed, order.rescheduled, order.paid and kitchen.changed.",
      "- a comment line `: keep-alive` every 25 seconds.",
      "",
      "Events carry no order data and can be missed: refetch what the screen shows on each `change`, and again after every reconnect. Reconnect with a short back-off when the connection drops.",
    ].join("\n"),
    auth: "staff",
    responseContentType: "text/event-stream",
    response: str("A text/event-stream. Example:\n\nevent: hello\ndata: {\"at\":\"2026-12-18T08:00:00.000Z\"}\n\nevent: change\ndata: {\"type\":\"order.placed\",\"orderId\":\"ord_1\",\"branchId\":\"br_1\",\"at\":\"2026-12-18T08:15:02.000Z\"}\n\n: keep-alive"),
    responseDescription: "An endless event stream.",
    errors: [403],
  },
];

const POS = moduleNote("POS");

const pos: Endpoint[] = [
  {
    method: "post",
    path: "/merchant/pos/quote",
    tag: "POS",
    summary: "Price a ticket",
    description: `Prices lines against the live menu without creating anything: line totals, discount, delivery fee, VAT and total. Send ids only; prices always come from the server. 400 names the line that is wrong (off the menu, a required option missing). ${POS}`,
    auth: "staff",
    body: PosQuoteSchema,
    bodyExample: { fulfillmentType: "dine_in", lines: [{ offeringId: "off_latte", quantity: 2, optionIds: ["opt_oat"] }], discount: { type: "percent", value: 10, reason: "Staff" } },
    response: ref("PosQuote"),
    responseExample: { currency: "AED", lines: [{ offeringId: "off_latte", title: "Spanish Latte", quantity: 2, unitPriceMinor: 2200, modifiers: exLine.modifiers, lineTotalMinor: 5000, categoryId: "cat_coffee" }], subtotalMinor: 5000, discountMinor: 500, deliveryFeeMinor: 0, vatMinor: 214, vatRate: 0.05, vatInclusive: true, totalMinor: 4500 },
    errors: [403],
  },
  {
    method: "post",
    path: "/merchant/pos/orders",
    tag: "POS",
    summary: "Ring up a sale",
    description: [
      "Creates the order, sends it to the kitchen and, when `payment` is given, takes that payment for the full amount.",
      "",
      "Set `clientRef` (8 to 80 characters, unique per sale, e.g. a UUID made when the ticket was opened) so a retry after a timeout returns the first order instead of making a second one; a retry never charges twice.",
      "",
      "Payment methods here are `cash` and `card`. For cash, `tenderedMinor` is what the customer handed over and the change is worked out. Leave `payment` out to charge later with POST /merchant/pos/orders/{id}/payments. `contactPhone`, when given, must be a real number (400 otherwise); without it the order goes to the Walk-in customer.",
      "",
      `${POS} ${BRANCH_404}`,
    ].join("\n"),
    auth: "staff",
    status: 201,
    body: PosOrderSchema,
    bodyExample: { clientRef: "pos-7f3a9c2e-0001", branchId: "br_1", fulfillmentType: "dine_in", tableLabel: "T4", lines: [{ offeringId: "off_latte", quantity: 2, optionIds: ["opt_oat"] }], payment: { method: "cash", tenderedMinor: 10000 } },
    response: ref("PosOrder"),
    responseExample: exPosOrder,
    errors: [403, 404],
  },
  {
    method: "post",
    path: "/merchant/pos/orders/{id}/payments",
    tag: "POS",
    summary: "Take a payment",
    description: `Records cash or card against an order. Leave out \`amountMinor\` to pay what is due; send less to split the bill. The order is paid once payments cover the total (\`paymentStatus\` pending until then). 400 when the order is already paid, the amount is more than what is due, or the cash handed over is less than the amount. Works for any order of the business, including WhatsApp and online ones. ${POS}`,
    auth: "staff",
    status: 201,
    params: [{ name: "id", description: "Order id.", example: "ord_1" }],
    body: PosPaymentSchema,
    bodyExample: { method: "card", amountMinor: 2500, reference: "AUTH 004211" },
    response: ref("PosOrder"),
    errors: [403, 404],
  },
  {
    method: "get",
    path: "/merchant/pos/orders",
    tag: "POS",
    summary: "A day's orders",
    description: `Orders of one branch for one local day, newest first, from every channel (till, WhatsApp, online), each with its payments. ${POS} ${BRANCH_404}`,
    auth: "staff",
    query: [branchQuery(), dateQuery],
    response: obj({ orders: arr(ref("PosOrder")) }),
    responseExample: { orders: [exPosOrder] },
    errors: [403, 404],
  },
  {
    method: "get",
    path: "/merchant/pos/report",
    tag: "POS",
    summary: "Day report (Z report)",
    description: `Totals of one branch for one local day: sales, VAT, discounts, money collected per payment method, and best sellers. Cancelled and rejected orders are counted apart. ${POS} ${BRANCH_404}`,
    auth: "staff",
    query: [branchQuery(), dateQuery],
    response: ref("PosDayReport"),
    responseExample: {
      date: "2026-12-18",
      branch: { id: "br_1", name: "RAZAT Cafe, Jumeirah" },
      orders: 86,
      cancelled: 2,
      grossMinor: 412500,
      vatMinor: 19643,
      discountMinor: 3500,
      averageMinor: 4797,
      collectedMinor: 405000,
      unpaidMinor: 7500,
      byMethod: [{ method: "card", amountMinor: 298000, count: 61 }, { method: "cash", amountMinor: 107000, count: 24 }],
      bySource: [{ source: "pos", orders: 70, grossMinor: 331000 }, { source: "web", orders: 16, grossMinor: 81500 }],
      byType: [{ type: "dine_in", orders: 52, grossMinor: 249000 }, { type: "pickup", orders: 34, grossMinor: 163500 }],
      topItems: [{ title: "Spanish Latte", quantity: 64, grossMinor: 150800 }],
      currency: "AED",
    },
    errors: [403, 404],
  },
  {
    method: "get",
    path: "/merchant/pos/customers",
    tag: "POS",
    summary: "Recent customers",
    description: `People who ordered lately (from the last 500 orders), most recent first, with how often and how much. Walk-ins without a phone number are left out. ${POS}`,
    auth: "staff",
    response: obj({ customers: arr(obj({ id: str(), "name?": str(), "phone?": str("Digits in international form."), orders: int(), spentMinor: money(), lastOrderAt: dateTime() })) }),
    responseExample: { customers: [{ id: "cus_1", name: "Omar", phone: "971501234567", orders: 7, spentMinor: 31500, lastOrderAt: "2026-12-18T07:40:00.000Z" }] },
    errors: [403],
  },
  {
    method: "get",
    path: "/merchant/pos/held",
    tag: "POS",
    summary: "Held tickets",
    description: `Tickets parked at a branch's till to finish later. ${POS} ${BRANCH_404}`,
    auth: "staff",
    query: [branchQuery()],
    response: obj({ tickets: arr(ref("PosHeldTicket")) }),
    responseExample: { tickets: [{ id: "hld_1", tenantId: "ten_1", branchId: "br_1", label: "Table 6", payload: { lines: [{ offeringId: "off_latte", quantity: 1 }] }, createdBy: "user:cashier@razat.ae", createdAt: "2026-12-18T08:20:00.000Z" }] },
    errors: [403, 404],
  },
  {
    method: "post",
    path: "/merchant/pos/held",
    tag: "POS",
    summary: "Hold a ticket",
    description: `Parks an unfinished ticket so another till of the branch can resume it. \`payload\` is any JSON object your app needs to rebuild the ticket (up to about 20 KB); the server stores it as is and does not price it. ${POS} ${BRANCH_404}`,
    auth: "staff",
    status: 201,
    body: HeldTicketSchema,
    bodyExample: { branchId: "br_1", label: "Table 6", payload: { fulfillmentType: "dine_in", lines: [{ offeringId: "off_latte", quantity: 1 }] } },
    response: ref("PosHeldTicket"),
    errors: [403, 404],
  },
  {
    method: "delete",
    path: "/merchant/pos/held/{id}",
    tag: "POS",
    summary: "Release a held ticket",
    description: `Removes a held ticket once it is resumed or thrown away. 404 when it is already gone. ${POS}`,
    auth: "staff",
    status: 204,
    params: [{ name: "id", description: "Held ticket id.", example: "hld_1" }],
    errors: [403, 404],
  },
];

const KDS = moduleNote("KDS");

const kds: Endpoint[] = [
  {
    method: "get",
    path: "/merchant/kds/board",
    tag: "KDS",
    summary: "The kitchen board",
    description: `Today's tickets of one branch in four columns: new, preparing, ready, completed. With \`stationId\` a station sees only the lines routed to it; without it you get the pass view with whole orders. Refetch on every \`change\` from the live stream. ${KDS} 404 for an unknown branch or station.`,
    auth: "staff",
    query: [branchQuery(), { name: "stationId", description: "Show one station's lines only. Leave out for all stations.", example: "st_bar" }],
    response: ref("KdsBoard"),
    responseExample: { branch: { id: "br_1", name: "RAZAT Cafe, Jumeirah" }, stations: exBranch.stations, stationId: null, tickets: [exTicket], stats: { todayOrders: 41, avgPrepSeconds: 312, pending: 3, completed: 36 }, serverTime: "2026-12-18T08:18:00.000Z" },
    errors: [403, 404],
  },
  {
    method: "post",
    path: "/merchant/kds/orders/{id}/advance",
    tag: "KDS",
    summary: "Move a ticket on",
    description: [
      "Moves a ticket one column on:",
      "- `start`: queued lines become preparing.",
      "- `ready`: queued and preparing lines become ready.",
      "- `complete`: hands the whole order over (all lines served), whoever presses it. The order then moves to completed, or to out_for_delivery for deliveries.",
      "",
      "With `stationId`, `start` and `ready` touch only that station's lines (400 if the station has none on this order). The order's own status follows its lines (any line started: preparing; all ready: ready), so WhatsApp customers still get their updates. Answers the updated ticket.",
      "",
      `${KDS} 404 for an unknown order. 409 when the order was cancelled or rejected, or cannot move that way.`,
    ].join("\n"),
    auth: "staff",
    params: [{ name: "id", description: "Order id.", example: "ord_1" }],
    body: KdsAdvanceSchema,
    bodyExample: { action: "ready", stationId: "st_bar" },
    response: ref("KdsTicket"),
    responseExample: { ...exTicket, column: "ready", lines: [{ ...exTicket.lines[0], status: "ready" }] },
    errors: [403, 404, 409],
  },
  {
    method: "post",
    path: "/merchant/kds/orders/{id}/items/{itemId}",
    tag: "KDS",
    summary: "Set one line",
    description: `Sets one line to queued, preparing or ready (a tap on a line), then lets the order's status follow its lines. Answers the whole ticket (pass view). ${KDS} 404 for an unknown order or line; 409 when the order was cancelled or rejected.`,
    auth: "staff",
    params: [
      { name: "id", description: "Order id.", example: "ord_1" },
      { name: "itemId", description: "Line id, from the ticket's `lines[].id`.", example: "itm_1" },
    ],
    body: KdsLineSchema,
    bodyExample: { status: "preparing" },
    response: ref("KdsTicket"),
    responseExample: exTicket,
    errors: [403, 404, 409],
  },
];

const INV = moduleNote("inventory");

const inventory: Endpoint[] = [
  {
    method: "get",
    path: "/merchant/inventory/overview",
    tag: "Inventory",
    summary: "Stock levels",
    description: `Every stock item (switched-off ones included) with its level at one branch, low and out flags, and the stock value. Totals count active items only. ${INV} ${BRANCH_404}`,
    auth: "staff",
    query: [branchQuery()],
    response: obj({ branch: obj({ id: str(), name: str() }), items: arr(ref("InventoryStockRow")), categories: arr(str()), totals: obj({ items: int(), valueMinor: money(), low: int(), out: int() }), currency: str() }),
    responseExample: { branch: { id: "br_1", name: "RAZAT Cafe, Jumeirah" }, items: [exStockRow], categories: ["Coffee", "Dairy", "Packaging"], totals: { items: 38, valueMinor: 1248000, low: 4, out: 1 }, currency: "AED" },
    errors: [403, 404],
  },
  {
    method: "post",
    path: "/merchant/inventory/items",
    tag: "Inventory",
    summary: "Add a stock item",
    description: `Adds something the business can run out of (beans, milk, cups). \`openingStock\`, in stock units, is booked as a count at \`branchId\` (or the first branch). Answers the item with its level. ${INV}`,
    auth: "staff",
    status: 201,
    body: StockItemCreateSchema,
    bodyExample: { name: "Espresso beans", category: "Coffee", kind: "ingredient", baseUnit: "g", unitLabel: "1kg bag", unitSize: 1000, reorderLevel: 3, costMinor: 9500, openingStock: 5 },
    response: ref("InventoryStockRow"),
    responseExample: { ...exStockRow, onHand: 5, status: "in_stock", valueMinor: 47500 },
    errors: [403, 404],
  },
  {
    method: "patch",
    path: "/merchant/inventory/items/{id}",
    tag: "Inventory",
    summary: "Change a stock item",
    description: `Send only the fields to change. To change the level use POST /merchant/inventory/adjustments. ${INV}`,
    auth: "staff",
    params: [{ name: "id", description: "Stock item id.", example: "stk_beans" }],
    body: StockItemSchema.partial(),
    bodyExample: { reorderLevel: 4 },
    response: ref("InventoryItem"),
    errors: [403, 404],
  },
  {
    method: "get",
    path: "/merchant/inventory/movements",
    tag: "Inventory",
    summary: "Stock ledger",
    description: `The latest 200 stock changes at one branch: sales (deducted by recipe when an order is placed), reversals (a cancelled order gives stock back), purchases, adjustments, wastage and counts. ${INV} ${BRANCH_404}`,
    auth: "staff",
    query: [branchQuery(), { name: "stockItemId", description: "One item only.", example: "stk_beans" }, { name: "types", description: `Comma-separated movement types: ${MOVEMENT_TYPES.join(", ")}.`, example: "wastage,count" }],
    response: obj({ movements: arr(ref("InventoryMovement")) }),
    responseExample: { movements: [{ id: "mov_1", tenantId: "ten_1", branchId: "br_1", stockItemId: "stk_beans", type: "sale", quantity: -36, refType: "order", refId: "ord_1", note: "Order #142", createdAt: "2026-12-18T08:15:02.000Z", itemName: "Espresso beans", unitLabel: "1kg bag", units: -0.036 }] },
    errors: [403, 404],
  },
  {
    method: "post",
    path: "/merchant/inventory/adjustments",
    tag: "Inventory",
    summary: "Adjust, waste or count stock",
    description: `A manual change, \`quantity\` in stock units: \`adjustment\` adds (or removes, if negative; not zero), \`wastage\` removes (more than zero), \`count\` sets the level to what was counted (zero or more). Answers the item with its new level. ${INV} 404 for an unknown item or branch.`,
    auth: "staff",
    status: 201,
    body: StockAdjustmentSchema,
    bodyExample: { stockItemId: "stk_beans", type: "wastage", quantity: 0.25, note: "Spilled" },
    response: ref("InventoryStockRow"),
    responseExample: { ...exStockRow, onHand: 2.15, valueMinor: 20425 },
    errors: [403, 404],
  },
  {
    method: "get",
    path: "/merchant/inventory/recipes",
    tag: "Inventory",
    summary: "All recipes",
    description: `Every recipe line of the business: what one sold menu item uses up. ${INV}`,
    auth: "staff",
    response: obj({ lines: arr(ref("InventoryRecipeLine")) }),
    responseExample: { lines: [{ id: "rcp_1", tenantId: "ten_1", offeringId: "off_latte", stockItemId: "stk_beans", quantity: 18, appliesTo: "all" }, { id: "rcp_2", tenantId: "ten_1", offeringId: "off_latte", stockItemId: "stk_cup", quantity: 1, appliesTo: "takeaway" }] },
    errors: [403],
  },
  {
    method: "put",
    path: "/merchant/inventory/recipes/{offeringId}",
    tag: "Inventory",
    summary: "Set a menu item's recipe",
    description: `Replaces the recipe of one menu item; an empty list clears it. \`quantity\` is in base units per one sold. \`modifierOptionId\` makes a line count only when that option is chosen; \`appliesTo\` limits it to takeaway (pickup and delivery) or dine-in orders. 400 when a line names an unknown stock item. ${INV}`,
    auth: "staff",
    params: [{ name: "offeringId", description: "Menu item id.", example: "off_latte" }],
    body: RecipeSchema,
    bodyExample: { lines: [{ stockItemId: "stk_beans", quantity: 18 }, { stockItemId: "stk_oat", quantity: 200, modifierOptionId: "opt_oat" }, { stockItemId: "stk_cup", quantity: 1, appliesTo: "takeaway" }] },
    response: obj({ lines: arr(ref("InventoryRecipeLine")) }),
    errors: [403],
  },
  {
    method: "get",
    path: "/merchant/inventory/suppliers",
    tag: "Inventory",
    summary: "Suppliers",
    description: INV,
    auth: "staff",
    response: obj({ suppliers: arr(ref("InventorySupplier")) }),
    responseExample: { suppliers: [{ id: "sup_1", tenantId: "ten_1", name: "Gulf Coffee Roasters", phone: "+971 4 000 0002", leadDays: 2, isActive: true }] },
    errors: [403],
  },
  {
    method: "post",
    path: "/merchant/inventory/suppliers",
    tag: "Inventory",
    summary: "Add a supplier",
    description: INV,
    auth: "staff",
    status: 201,
    body: SupplierSchema,
    bodyExample: { name: "Gulf Coffee Roasters", phone: "+971 4 000 0002", leadDays: 2 },
    response: ref("InventorySupplier"),
    errors: [403],
  },
  {
    method: "patch",
    path: "/merchant/inventory/suppliers/{id}",
    tag: "Inventory",
    summary: "Change a supplier",
    description: `Send only the fields to change. ${INV}`,
    auth: "staff",
    params: [{ name: "id", description: "Supplier id.", example: "sup_1" }],
    body: SupplierSchema.partial(),
    bodyExample: { leadDays: 3 },
    response: ref("InventorySupplier"),
    errors: [403, 404],
  },
  {
    method: "get",
    path: "/merchant/inventory/purchases",
    tag: "Inventory",
    summary: "Purchase orders",
    description: `Purchase orders of one branch, with supplier and item names. ${INV} ${BRANCH_404}`,
    auth: "staff",
    query: [branchQuery()],
    response: obj({ purchases: arr(obj({ ...purchaseProps, "supplierName?": str(), lineNames: arr(str(), "Item name of each line, in order.") })) }),
    responseExample: { purchases: [{ ...exPurchase, supplierName: "Gulf Coffee Roasters", lineNames: ["Espresso beans"] }] },
    errors: [403, 404],
  },
  {
    method: "post",
    path: "/merchant/inventory/purchases",
    tag: "Inventory",
    summary: "Create a purchase order",
    description: `Line quantities are in stock units, costs in fils per stock unit. \`status\` is ordered unless you send draft. Stock does not change until it is received. 400 for an unknown stock item or supplier. ${INV} ${BRANCH_404}`,
    auth: "staff",
    status: 201,
    body: PurchaseSchema,
    bodyExample: { supplierId: "sup_1", lines: [{ stockItemId: "stk_beans", quantity: 10, unitCostMinor: 9500 }], notes: "Deliver before 9am" },
    response: ref("InventoryPurchase"),
    responseExample: exPurchase,
    errors: [403, 404],
  },
  {
    method: "post",
    path: "/merchant/inventory/purchases/{id}/receive",
    tag: "Inventory",
    summary: "Receive a purchase order",
    description: `Books the delivery into stock (one purchase movement per line) and sets each item's cost to the price paid. 400 when it was already received or was cancelled. No body. ${INV}`,
    auth: "staff",
    params: [{ name: "id", description: "Purchase order id.", example: "po_1" }],
    response: ref("InventoryPurchase"),
    responseExample: { ...exPurchase, status: "received", receivedAt: "2026-12-19T06:30:00.000Z" },
    errors: [400, 403, 404],
  },
  {
    method: "post",
    path: "/merchant/inventory/purchases/{id}/cancel",
    tag: "Inventory",
    summary: "Cancel a purchase order",
    description: `400 when it was already received. No body. ${INV}`,
    auth: "staff",
    params: [{ name: "id", description: "Purchase order id.", example: "po_1" }],
    response: ref("InventoryPurchase"),
    errors: [400, 403, 404],
  },
  {
    method: "get",
    path: "/merchant/inventory/report",
    tag: "Inventory",
    summary: "Usage report",
    description: `Per item over a period at one branch: used (sales less reversals), wasted and purchased, in stock units, with values in fils. Default period: the last 30 days. 400 when \`from\`/\`to\` are not dates or \`to\` is not after \`from\`. ${INV} ${BRANCH_404}`,
    auth: "staff",
    query: [branchQuery(), { name: "from", description: "Start, an ISO date or date-time. Default: 30 days before `to`.", example: "2026-12-01" }, { name: "to", description: "End, an ISO date or date-time. Default: now.", example: "2026-12-18" }],
    response: obj({
      rows: arr(obj({ stockItemId: str(), name: str(), unitLabel: str(), used: num(), wasted: num(), purchased: num(), usedValueMinor: money(), wastedValueMinor: money() }), "Items that moved, highest usage value first."),
      totals: obj({ usedValueMinor: money(), wastedValueMinor: money(), purchasedValueMinor: money() }),
    }),
    responseExample: { rows: [{ stockItemId: "stk_beans", name: "Espresso beans", unitLabel: "1kg bag", used: 21.6, wasted: 0.5, purchased: 20, usedValueMinor: 205200, wastedValueMinor: 4750 }], totals: { usedValueMinor: 612000, wastedValueMinor: 18300, purchasedValueMinor: 590000 } },
    errors: [400, 403, 404],
  },
];

export const suiteEndpoints: EndpointGroup = {
  schemas: {
    SuiteStation,
    SuiteBranch,
    SuiteTheme,
    SuiteView,
    SuiteChangeEvent,
    PosModifier: Modifier,
    PosLine,
    PosPayment,
    PosOrder,
    PosQuote,
    PosDayReport,
    PosHeldTicket,
    KdsTicket,
    KdsBoard,
    InventoryItem,
    InventoryStockRow,
    InventoryMovement,
    InventoryRecipeLine,
    InventorySupplier,
    InventoryPurchase,
  },
  endpoints: [...suite, ...pos, ...kds, ...inventory],
};
