import { FULFILLMENT_LABEL, label } from "./format";

/** Words that change with the kind of business: a salon books stylists, a sports venue courts, an academy coaches. */
export interface TeamWords {
  /** Page and card title. */
  title: string;
  /** One line for the Settings card. */
  card: string;
  /** The sentence under the page title. */
  intro: string;
  /** "New team member", "New court", "New coach". */
  newOne: string;
  /** Shown when the list is empty. */
  empty: string;
  /** Calendar hint when nobody can be booked yet. */
  calendarEmpty: string;
}

const SALON: TeamWords = {
  title: "Team and hours",
  card: "Stylists, rooms and chairs that customers book, with weekly hours and the services each one offers.",
  intro: "Who (or what) customers book: stylists, rooms, chairs. Hours are in your business's timezone; skills limit which services each one offers.",
  newOne: "New team member",
  empty: "Nobody yet. Add your first team member.",
  calendarEmpty: "No team members yet. Add stylists, rooms or chairs under Settings › Team and hours so customers can book them.",
};

const WORDS: Record<string, TeamWords> = {
  sports: {
    title: "Courts and hours",
    card: "The courts customers book, with opening hours and the sessions each one hosts.",
    intro: "The courts customers book. Hours are in your venue's timezone; the list of sessions limits what each court hosts.",
    newOne: "New court",
    empty: "No courts yet. Add your first court.",
    calendarEmpty: "No courts yet. Add them under Settings › Courts and hours so customers can book them.",
  },
  academy: {
    title: "Coaches and hours",
    card: "The coaches customers book for trials and private lessons, with weekly hours and the lessons each one gives.",
    intro: "The coaches customers book for trials and private lessons. Hours are in your academy's timezone. A coach who is teaching a group class is not offered for a private lesson at that time.",
    newOne: "New coach",
    empty: "No coaches yet. Add your first coach.",
    calendarEmpty: "No coaches yet. Add them under Settings › Coaches and hours so customers can book lessons.",
  },
};

WORDS.events = {
  title: "Stations and hours",
  card: "The stations or setups you send to events, with the hours they can be out. Each one can be at one event at a time.",
  intro: "What you send to an event: a station, a cart, a setup. Each one can be at one event at a time, so the number of stations is how many events you can serve at once. Hours are in your business's timezone; an end time earlier than the start runs past midnight.",
  newOne: "New station",
  empty: "No stations yet. Add your first station.",
  calendarEmpty: "No stations yet. Add them under Settings › Stations and hours so customers can book events.",
};

export const teamWords = (blueprintId?: string | null): TeamWords => WORDS[blueprintId ?? ""] ?? SALON;

/** Where an order is fulfilled, in the business's own words: an academy's lessons are "At the academy", not "In store". */
const PLACE: Record<string, Record<string, string>> = { academy: { in_store: "At the academy" } };

/** What the business calls the things on its board: an events business has events, everyone else orders. */
export interface OrderWords {
  /** Navigation entry and page title. */
  title: string;
  /** "Order #{n}" */
  one: string;
  /** The list of what was bought. */
  items: string;
  loadError: string;
  confirmAction: string;
  ended: string;
}
const ORDER_WORDS: OrderWords = { title: "Orders", one: "Order #{n}", items: "Items", loadError: "Could not load orders", confirmAction: "{action} order #{n}?", ended: "This order is {status}." };
const EVENT_WORDS: OrderWords = { title: "Events", one: "Event #{n}", items: "Package", loadError: "Could not load events", confirmAction: "{action} event #{n}?", ended: "This event is {status}." };
const TRAVEL_WORDS: OrderWords = { title: "Travel requests", one: "Request #{n}", items: "Request", loadError: "Could not load travel requests", confirmAction: "{action} request #{n}?", ended: "This request is {status}." };
export const orderWords = (blueprintId?: string | null): OrderWords => (blueprintId === "events" ? EVENT_WORDS : blueprintId === "travel" ? TRAVEL_WORDS : ORDER_WORDS);
export const fulfillmentLabel = (blueprintId: string | null | undefined, type: string): string => PLACE[blueprintId ?? ""]?.[type] ?? label(FULFILLMENT_LABEL, type);

export type OfferingKind = "product" | "service" | "stay" | "class";
export interface KindOption {
  value: OfferingKind;
  label: string;
}

const ALL_KINDS: KindOption[] = [
  { value: "product", label: "Product" },
  { value: "service", label: "Service" },
  { value: "stay", label: "Room type (per night)" },
  { value: "class", label: "Group class (per session)" },
];

/** What each kind of business sells. The first one is what a new catalog item starts as. */
const KINDS: Record<string, KindOption[]> = {
  restaurant: [{ value: "product", label: "Product" }],
  retail: [{ value: "product", label: "Product" }],
  grocery: [{ value: "product", label: "Product" }],
  salon: [{ value: "service", label: "Service" }],
  sports: [{ value: "service", label: "Session (booked by the hour)" }],
  resort: [{ value: "stay", label: "Room type (per night)" }],
  events: [{ value: "service", label: "Package (per event)" }],
  travel: [{ value: "service", label: "Holiday package (from, per person)" }],
  sales: [{ value: "product", label: "Product" }],
  academy: [
    { value: "service", label: "Lesson with a coach (by appointment)" },
    { value: "class", label: "Group class (per session)" },
  ],
};

/**
 * The kinds of catalog item to offer in the Catalog form: only what this business type sells, so
 * an academy is not asked whether a lesson is a product or a hotel room. An item that already has
 * another kind keeps it in the list, so opening it never changes what it is.
 */
export function offeringKinds(blueprintId: string | undefined, current?: OfferingKind): KindOption[] {
  const kinds = (blueprintId && KINDS[blueprintId]) || ALL_KINDS;
  if (!current || kinds.some((k) => k.value === current)) return kinds;
  return [...kinds, ALL_KINDS.find((k) => k.value === current)!];
}

/** Example things a customer might type to the bot, shown on the Demo page: they follow the kind of business. */
export interface DemoExamples {
  en: string;
  /** Arabic examples (Modern Standard Arabic), shown on their own right-to-left line; absent for most businesses. */
  ar?: string;
}
const SALON_EXAMPLES: DemoExamples = { en: "“can I get a haircut tomorrow afternoon?”, “what do you charge for colour?”, “cancel my booking”" };
const DEMO_EXAMPLES: Record<string, DemoExamples> = {
  events: {
    en: "“I need a coffee station for a wedding in Dubai on 20 December at 6 PM, around 100 cups”, “how much is the 50 cup package?”, “is my booking confirmed?”",
    ar: "«أحتاج ركن قهوة لحفل زفاف في دبي يوم 20 ديسمبر الساعة 6 مساءً، حوالي 100 كوب»، «كم سعر باقة 50 كوباً؟»، «هل تم تأكيد حجزي؟»",
  },
  academy: {
    en: "“can I book a trial session this Saturday morning?”, “how much is a 60-minute private lesson?”, “cancel my booking for Monday”",
    ar: "«هل يمكنني حجز حصة تجريبية صباح يوم السبت؟»، «كم تبلغ تكلفة الدرس الخاص لمدة ستين دقيقة؟»، «أود إلغاء حجزي ليوم الاثنين»",
  },
};

DEMO_EXAMPLES.sales = {
  en: "“new lead: Al Reem Contracting, Khalid 050 123 4567, needs 300 bags of tile adhesive for a villa project”, “do we have Gulf Horizon Interiors?”, “quote Al Noor 400 bags TA-200 at 8% off”, “what is due today?”",
};

DEMO_EXAMPLES.grocery = {
  en: "“2 kg tomatoes, 1 kg onions, a tray of 30 eggs, 2 litres of fresh milk and a pack of water”, “do you have basmati rice 5 kg?”, “add a jar of peanut butter”, “where is my order?”",
  ar: "«أريد ٢ كيلو طماطم وكيلو بصل وطبق بيض ٣٠ حبة ولترين حليب طازج»، «هل لديكم أرز بسمتي؟»، «أين طلبي؟»",
};

DEMO_EXAMPLES.travel = {
  en: "“2 adults and a child, Dubai to London, 12 to 20 March”, “show me holiday packages”, “I need to change the date on my booking”, “my flight was cancelled and I am at the airport”",
  ar: "«أريد رحلة من دبي إلى القاهرة لشخصين يوم 15 مارس»، «ما هي باقات العطلات لديكم؟»، «أريد إلغاء حجزي»",
};

export const demoExamples = (blueprintId?: string | null): DemoExamples => DEMO_EXAMPLES[blueprintId ?? ""] ?? SALON_EXAMPLES;
