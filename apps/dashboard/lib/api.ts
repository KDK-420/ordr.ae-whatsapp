/** Thin client for the merchant API. Same origin: the session cookie travels automatically. */

export interface OrderItem {
  title: string;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
  modifiers: Array<{ title: string; priceDeltaMinor: number }>;
  notes?: string;
}

export interface OrderView {
  id: string;
  number: number;
  kind?: "order" | "booking" | "stay";
  scheduledAt?: string;
  resourceId?: string;
  durationMinutes?: number;
  /** Stays: check-out instant, guests and the resort. */
  checkOutAt?: string;
  guests?: number;
  propertyId?: string;
  propertyName?: string;
  status: string;
  fulfillmentType: string;
  source: string;
  items: OrderItem[];
  currency: string;
  subtotalMinor: number;
  deliveryFeeMinor: number;
  vatMinor: number;
  totalMinor: number;
  paymentStatus: string;
  paymentMethod?: string;
  deliveryLocation?: { latitude: number; longitude: number; name?: string; address?: string; notes?: string };
  notes?: string;
  createdAt: string;
  updatedAt: string;
  customer: { id: string; name?: string; waId?: string; language?: string } | null;
  /** Events at a customer's venue: the place, the advance payment and the team. */
  event?: import("./events").EventView;
  /** Travel agencies: what the traveller asked for and the price the team sent. */
  travel?: import("./travel").TravelView;
  allowedEvents: string[];
  isTerminal: boolean;
}

export interface StateMachine {
  initial: string;
  states: string[];
  transitions: Array<{ from: string; to: string; on: string }>;
  terminal: string[];
}

export interface OrderList {
  orders: OrderView[];
  states: StateMachine;
}

export interface Me {
  user: { id: string; email: string; name: string; role: string; tenantId: string; platformAdmin: boolean; /** An ordr.ae operator is looking at this business as its owner. */ support?: { operatorId: string; operatorName: string } };
  tenant: { id: string; name: string; slug: string; blueprintId: string; defaultLanguage: string; timezone: string; modules: string[]; suite?: string[]; /** The shop has the offers flyer add-on. */ promo?: boolean; branding?: BrandingView } | null;
}

/** How the business shows itself in the dashboard: a logo to draw (null in text mode) and the text to write. */
export interface BrandingView {
  mode: "logo" | "text";
  logoUrl: string | null;
  text: string;
  /** False until the owner picks in Settings › Branding. */
  chosen: boolean;
}

/** The stored choice: `logoUrl` remembers the last upload, so switching to text and back needs no new upload. */
export interface BrandingSettings {
  mode: "logo" | "text";
  logoUrl: string;
  text: string;
}

/** Sent after branding is saved, so the sidebar shows the new logo without a reload. */
export const BRANDING_CHANGED = "ordr:branding";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: { "content-type": "application/json", ...(init.headers ?? {}) },
    cache: "no-store",
  });
  if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/merchant/auth/") && !path.startsWith("/merchant/admin/auth/")) {
    // The admin area has its own sign-in; everything else belongs to a business's dashboard.
    if (path.startsWith("/merchant/admin/")) {
      // The cookie may outlive the session it names (a password reset, a sign-out elsewhere). It is
      // removed first, or the sign-in page would send the browser straight back here.
      await fetch("/merchant/admin/auth/sign-out", { method: "POST", credentials: "same-origin" }).catch(() => undefined);
      window.location.assign("/admin/login");
    } else window.location.assign("/login");
  }
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = (await res.json()) as { message?: string | string[] };
      if (body.message) message = Array.isArray(body.message) ? body.message.join(", ") : body.message;
    } catch {
      // keep the status text
    }
    throw new ApiError(res.status, message);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export interface MessageTemplate {
  id: string;
  name: string;
  language: string;
  category: string;
  purpose: string;
  body: string;
  parameters: string[];
  /** Answer buttons under the message, in order. */
  buttons?: string[];
  status: "draft" | "pending" | "approved" | "rejected" | "paused" | "disabled";
  metaId?: string;
  rejectedReason?: string;
  updatedAt: string;
}

export interface TemplateList {
  templates: MessageTemplate[];
  defaults: Array<{ purpose: string; name: string; bodies: Record<string, string> }>;
  languages: string[];
}

export type ConversationStatus = "bot" | "human" | "closed";

export interface ConversationView {
  id: string;
  status: ConversationStatus;
  customer: { id: string; name?: string; waId?: string; language?: string } | null;
  lastInboundAt?: string;
  updatedAt: string;
  lastMessage?: { direction: "in" | "out"; kind: string; preview: string; createdAt: string };
  windowOpen: boolean;
  windowClosesAt?: string;
  /** The customer is waiting for a person; a reply from the inbox resolves it. */
  openRequest?: { id: string; reason?: string; preview?: string; createdAt: string; lastAlertedAt: string; alerts: number };
}

export interface MessageView {
  id: string;
  direction: "in" | "out";
  kind: string;
  preview: string;
  payload: unknown;
  status?: string;
  createdAt: string;
  /** The message this one replies to, when it was sent as a quoted reply. */
  quoted?: { id: string; direction: "in" | "out"; preview: string };
}

/** Something the assistant did for the customer (booked, held, cancelled), from its own record of the reply. */
export interface AssistantActionView {
  id: string;
  at: string;
  tool: string;
  label: string;
  /** False when the action raised an error. */
  ok: boolean;
  /** What came of it. Missing on replies from before outcomes were recorded. */
  result?: string;
}

export type LocalizedText = Record<string, string>;

export interface Category {
  id: string;
  name: LocalizedText;
  sortOrder: number;
  isActive: boolean;
}

export interface ModifierOption {
  id?: string;
  name: LocalizedText;
  priceDeltaMinor: number;
  sortOrder?: number;
  isActive: boolean;
}

export interface ModifierGroup {
  id?: string;
  name: LocalizedText;
  minSelect: number;
  maxSelect: number;
  sortOrder?: number;
  options: ModifierOption[];
}

export interface Offering {
  id: string;
  categoryId?: string | null;
  type: "product" | "service" | "stay" | "class";
  name: LocalizedText;
  description?: LocalizedText | null;
  priceMinor: number;
  currency: string;
  durationMinutes?: number | null;
  /** Public https link of the item's photo, sent to customers on request. */
  imageUrl?: string | null;
  /** Room types: the resort, guests per unit and how many identical units exist. */
  propertyId?: string | null;
  maxGuests?: number | null;
  units?: number | null;
  /** Sales price lists: unit of sale ("bag"), product code, and the lowest price a quotation may offer without approval. */
  unit?: string | null;
  code?: string | null;
  minPriceMinor?: number | null;
  sortOrder: number;
  isActive: boolean;
  modifierGroups: ModifierGroup[];
}

/** Uploads a JPEG or PNG (as a data: URL) and returns where it is served from. */
export const uploadImage = (dataUrl: string) => call<{ id: string; url: string; mimeType: string; sizeBytes: number }>("/merchant/media", { method: "POST", body: JSON.stringify({ dataUrl }) });

export type OfferingInput = Omit<Offering, "id" | "currency" | "type" | "sortOrder" | "modifierGroups"> & Partial<Pick<Offering, "currency" | "type" | "sortOrder" | "modifierGroups">>;

export const getCatalog = () => call<{ categories: Category[]; offerings: Offering[] }>("/merchant/catalog");
export const createCategory = (input: { name: LocalizedText; sortOrder?: number; isActive?: boolean }) =>
  call<Category>("/merchant/catalog/categories", { method: "POST", body: JSON.stringify(input) });
export const updateCategory = (id: string, patch: Partial<{ name: LocalizedText; sortOrder: number; isActive: boolean }>) =>
  call<Category>(`/merchant/catalog/categories/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
export const createOffering = (input: OfferingInput) => call<Offering>("/merchant/catalog/offerings", { method: "POST", body: JSON.stringify(input) });
export const updateOffering = (id: string, patch: Partial<OfferingInput>) =>
  call<Offering>(`/merchant/catalog/offerings/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });

export interface StaffUser {
  id: string;
  email: string;
  name: string;
  /** crew: an event team member's roster login. agent: a sales agent's login. Both are made on their own team page. */
  role: "owner" | "staff" | "crew" | "agent";
  isActive: boolean;
}

export const listUsers = () => call<{ users: StaffUser[] }>("/merchant/users");
export const createUser = (input: { email: string; name: string; role: "owner" | "staff" }) =>
  call<{ user: StaffUser; temporaryPassword: string }>("/merchant/users", { method: "POST", body: JSON.stringify(input) });
export const updateUser = (id: string, patch: Partial<Pick<StaffUser, "name" | "role" | "isActive">>) =>
  call<StaffUser>(`/merchant/users/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
export const resetUserPassword = (id: string) => call<{ temporaryPassword: string }>(`/merchant/users/${encodeURIComponent(id)}/reset-password`, { method: "POST" });
export const changePassword = (currentPassword: string, newPassword: string) =>
  call<void>("/merchant/me/password", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) });

/**
 * Gives the session cookie a full lifetime again. A till is signed in once and used every day,
 * so its session must be renewed while it is in use rather than expiring on a fixed date.
 */
export const refreshSession = () => call<{ expiresAt: string }>("/merchant/auth/refresh", { method: "POST" });

export const listTemplates = () => call<TemplateList>("/merchant/templates");
export const submitTemplates = () => call<{ templates: MessageTemplate[] }>("/merchant/templates/submit", { method: "POST" });
export const syncTemplates = () => call<{ templates: MessageTemplate[] }>("/merchant/templates/sync", { method: "POST" });

export const listConversations = (status?: ConversationStatus) =>
  call<{ conversations: ConversationView[] }>(`/merchant/conversations${status ? `?status=${status}` : ""}`);
export const getThread = (id: string) => call<{ conversation: ConversationView; messages: MessageView[]; actions?: AssistantActionView[] }>(`/merchant/conversations/${encodeURIComponent(id)}`);
export const replyToConversation = (id: string, text: string, replyToMessageId?: string) =>
  call<MessageView>(`/merchant/conversations/${encodeURIComponent(id)}/messages`, { method: "POST", body: JSON.stringify({ text, replyToMessageId }) });
/** Heartbeat while the composer is in use: the bot holds its replies on this thread for a few seconds. */
export const typingInConversation = (id: string) => call<void>(`/merchant/conversations/${encodeURIComponent(id)}/typing`, { method: "POST" });
export const resolveConversationRequest = (id: string) => call<ConversationView>(`/merchant/conversations/${encodeURIComponent(id)}/requests/resolve`, { method: "POST" });
export const draftReply = (id: string, instruction?: string) =>
  call<{ text: string }>(`/merchant/conversations/${encodeURIComponent(id)}/draft`, { method: "POST", body: JSON.stringify({ instruction }) });
export const setConversationStatus = (id: string, status: ConversationStatus) =>
  call<ConversationView>(`/merchant/conversations/${encodeURIComponent(id)}/status`, { method: "POST", body: JSON.stringify({ status }) });

export type Weekday = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";
export const WEEKDAYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export type WeeklyHours = Partial<Record<Weekday, Array<{ start: string; end: string }>>>;
export interface Resource {
  id: string;
  type: "staff" | "room" | "asset";
  name: LocalizedText;
  hours: WeeklyHours;
  skills: string[];
  sortOrder: number;
  isActive: boolean;
}
export type ResourceInput = Partial<Omit<Resource, "id" | "name">> & { name: LocalizedText };
export const listResources = () => call<{ resources: Resource[] }>("/merchant/resources");
export const createResource = (input: ResourceInput) => call<Resource>("/merchant/resources", { method: "POST", body: JSON.stringify(input) });
export const updateResource = (id: string, patch: Partial<ResourceInput>) =>
  call<Resource>(`/merchant/resources/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });

export interface Property {
  id: string;
  name: LocalizedText;
  description?: LocalizedText | null;
  address?: string | null;
  mapsUrl?: string | null;
  phone?: string | null;
  checkInTime: string;
  checkOutTime: string;
  amenities: string[];
  imageUrls: string[];
  sortOrder: number;
  isActive: boolean;
}
export type PropertyInput = Partial<Omit<Property, "id" | "name">> & { name: LocalizedText };
export const listProperties = () => call<{ properties: Property[] }>("/merchant/properties");
export const createProperty = (input: PropertyInput) => call<Property>("/merchant/properties", { method: "POST", body: JSON.stringify(input) });
export const updateProperty = (id: string, patch: Partial<PropertyInput>) =>
  call<Property>(`/merchant/properties/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });

export interface BookingList {
  bookings: OrderView[];
  resources: Resource[];
  states: StateMachine;
  timezone: string;
}
export const listBookings = (from: string, to: string) => call<BookingList>(`/merchant/bookings?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);

export interface BusinessProfile {
  address?: string;
  mapsUrl?: string;
  phone?: string;
  hours?: string;
}
export interface SiteSettings {
  published: boolean;
  headline?: string;
  about?: string;
  heroImageUrl?: string;
}
export interface ConversationSettings {
  branding: BrandingSettings;
  conversationStyle: "guided" | "natural";
  defaultStyle: "guided" | "natural";
  facts: string[];
  profile: BusinessProfile;
  /** The public page: what the merchant set, and where it lives. */
  site: SiteSettings;
  siteUrl: string;
  /** Staff WhatsApp numbers (digits only) alerted when the bot hands a thread over; at most 5. */
  handoffNumbers: string[];
  /** Also alert those numbers about new orders and new chats. */
  staffAlerts: StaffAlerts;
  /** The assistant answers in any language the customer writes, not only Arabic or English. */
  replyInAnyLanguage: boolean;
  /** The day's sales sent to the owner on WhatsApp: on or off, the local time "HH:MM", and up to 3 numbers. */
  dailySummary: DailySummarySettings;
  assistantAvailable: boolean;
}
export interface StaffAlerts {
  newOrders: boolean;
  newChats: boolean;
}
export interface DailySummarySettings {
  enabled: boolean;
  time: string;
  numbers: string[];
}
export const getConversationSettings = () => call<ConversationSettings>("/merchant/settings");
export const updateConversationSettings = (patch: { conversationStyle?: "guided" | "natural"; facts?: string[]; profile?: BusinessProfile; handoffNumbers?: string[]; staffAlerts?: StaffAlerts; replyInAnyLanguage?: boolean; site?: SiteSettings; dailySummary?: DailySummarySettings; branding?: Partial<BrandingSettings> & Pick<BrandingSettings, "mode"> }) =>
  call<ConversationSettings>("/merchant/settings", { method: "PATCH", body: JSON.stringify(patch) });

export interface PooledNumber {
  id: string;
  phoneNumberId: string;
  wabaId: string;
  displayPhone: string;
  label?: string;
  tenantId: string | null;
  createdAt: string;
}
/** ordr's two product groups: ready-made tools for small businesses, and services set up for larger companies. */
export type ProductGroup = "small_business" | "enterprise";
export const PRODUCT_GROUPS: ProductGroup[] = ["small_business", "enterprise"];
export const PRODUCT_GROUP_LABELS: Record<ProductGroup, string> = { small_business: "Small business", enterprise: "Enterprise services" };

export interface AdminOverview {
  tenants: Array<{
    tenant: { id: string; name: string; slug: string; blueprintId: string; defaultLanguage: string; timezone: string; settings?: Record<string, unknown> };
    channel: { id: string; phoneNumberId: string; displayPhone: string } | null;
    owners: Array<{ id: string; email: string; name: string }>;
    /** Where the WhatsApp templates stand with Meta. */
    templates?: { approved: number; waiting: number; refused: number };
  }>;
  numbers: PooledNumber[];
  /** `label` is the business type as people read it; `group` is which of the two product groups it is sold under. */
  verticals: Array<{ id: string; name: string; label: string; group: ProductGroup; languages: string[] }>;
}
export interface CreateTenantResult {
  tenant: { id: string; name: string; slug: string; blueprintId: string };
  owner: { id: string; email: string; temporaryPassword: string };
  channel: { id: string; displayPhone: string } | null;
}
export const getAdminOverview = () => call<AdminOverview>("/merchant/admin/overview");
export const createTenant = (input: { name: string; blueprintId: string; ownerEmail: string; ownerName: string; defaultLanguage?: string; numberId?: string; seedDemo?: boolean; modules?: string[]; swatch?: string; demoSet?: "coffee" | "asas" | "easemytrip"; sampleBookings?: boolean }) =>
  call<CreateTenantResult>("/merchant/admin/tenants", { method: "POST", body: JSON.stringify(input) });
export const resetTenantOwnerPassword = (tenantId: string, userId: string) =>
  call<{ email: string; temporaryPassword: string }>(`/merchant/admin/tenants/${encodeURIComponent(tenantId)}/owners/${encodeURIComponent(userId)}/reset-password`, { method: "POST" });
export const addPooledNumber = (input: { phoneNumberId: string; wabaId: string; displayPhone: string; accessToken: string; label?: string }) =>
  call<PooledNumber>("/merchant/admin/numbers", { method: "POST", body: JSON.stringify(input) });
export const assignPooledNumber = (id: string, tenantId: string) => call<PooledNumber>(`/merchant/admin/numbers/${encodeURIComponent(id)}/assign`, { method: "POST", body: JSON.stringify({ tenantId }) });
export const releasePooledNumber = (id: string) => call<PooledNumber>(`/merchant/admin/numbers/${encodeURIComponent(id)}/release`, { method: "POST" });

/** A merchant's WhatsApp templates and where each stands with Meta. */
export interface TenantTemplates {
  connected: boolean;
  templates: Array<{ name: string; language: string; purpose: string; body: string; buttons?: string[]; status: string; rejectedReason?: string; updatedAt: string }>;
  /** Why nothing could be sent, when that is the case. */
  error?: string;
}
export const getTenantTemplates = (tenantId: string) => call<TenantTemplates>(`/merchant/admin/tenants/${encodeURIComponent(tenantId)}/templates`);
export const sendTenantTemplates = (tenantId: string) => call<TenantTemplates>(`/merchant/admin/tenants/${encodeURIComponent(tenantId)}/templates`, { method: "POST" });

/** A pool number as Meta sees it. Values are Meta's own, in capitals ("CONNECTED", "APPROVED"). */
export interface NumberSetup {
  number: { status?: string; displayPhone?: string; verifiedName?: string; nameStatus?: string; newDisplayName?: string; newNameStatus?: string; codeVerificationStatus?: string; qualityRating?: string };
  /** Null when Meta would not show it, which is usual before the number is registered. */
  profile: { about?: string; address?: string; description?: string; email?: string; websites?: string[]; vertical?: string; pictureUrl?: string } | null;
}
export type NumberProfileInput = { about?: string; description?: string; address?: string; email?: string; websites?: string[] };
const numberSetup = <T>(id: string, path = "", body?: unknown) => call<T>(`/merchant/admin/numbers/${encodeURIComponent(id)}/whatsapp${path}`, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) });
export const getNumberSetup = (id: string) => numberSetup<NumberSetup>(id);
export const requestNumberCode = (id: string, method: "SMS" | "VOICE") => numberSetup<void>(id, "/request-code", { method });
export const verifyNumberCode = (id: string, code: string) => numberSetup<NumberSetup>(id, "/verify-code", { code });
export const registerNumber = (id: string, pin: string) => numberSetup<NumberSetup>(id, "/register", { pin });
export const setNumberDisplayName = (id: string, name: string) => numberSetup<NumberSetup>(id, "/display-name", { name });
export const updateNumberProfile = (id: string, input: NumberProfileInput) => numberSetup<NumberSetup>(id, "/profile", input);
export const setNumberPicture = (id: string, dataUrl: string) => numberSetup<NumberSetup>(id, "/picture", { dataUrl });

export interface DemoCustomer {
  waId: string;
  name: string;
  conversationId: string;
  language?: string;
  updatedAt: string;
  /** A sales company's example team member: their role. */
  role?: "agent" | "manager" | "coordinator";
}
export interface DemoThread {
  customer: DemoCustomer;
  conversation: ConversationView;
  messages: MessageView[];
}
export type DemoInput =
  | { kind: "text"; text: string }
  | { kind: "button"; id: string; title: string }
  | { kind: "list"; id: string; title: string; description?: string }
  | { kind: "location"; latitude: number; longitude: number; name?: string; address?: string };

export const listDemoCustomers = () => call<{ customers: DemoCustomer[] }>("/merchant/simulator/customers");
export const createDemoCustomer = (name: string) => call<DemoCustomer>("/merchant/simulator/customers", { method: "POST", body: JSON.stringify({ name }) });
export const getDemoThread = (waId: string) => call<DemoThread>(`/merchant/simulator/customers/${encodeURIComponent(waId)}`);
export const sendDemoMessage = (waId: string, input: DemoInput) =>
  call<DemoThread>(`/merchant/simulator/customers/${encodeURIComponent(waId)}/messages`, { method: "POST", body: JSON.stringify(input) });
export const resetDemoCustomer = (waId: string) => call<DemoThread>(`/merchant/simulator/customers/${encodeURIComponent(waId)}/reset`, { method: "POST" });

/** With `slug`, only that company's people can sign in: its own sign-in page sends it. */
export const login = (email: string, password: string, slug?: string) =>
  call<{ token: string; expiresAt: string }>("/merchant/auth/login", { method: "POST", body: JSON.stringify(slug ? { email, password, slug } : { email, password }) });
/** The first page for someone who has just signed in: crew see their roster, a sales desk its enquiries, a distributor its order desk, an academy its Home page, everyone else their orders. */
export const homeFor = (who: Pick<Me, "user" | "tenant"> | null): string =>
  who?.user.role === "crew" ? "/roster" : who?.tenant?.modules.includes("sales") ? "/sales" : who?.tenant?.modules.includes("orderdesk") ? "/desk" : who?.tenant?.modules.includes("classes") ? "/home" : "/orders";
export const logout = () => call<void>("/merchant/auth/logout", { method: "POST" });
export const me = () => call<Me>("/merchant/me");
/** `kind` splits an events business that also runs a shop: "events" are the bookings, "shop" the counter and web orders. */
export const listOrders = (scope: "board" | "active" | "all" = "board", kind?: "events" | "shop") => call<OrderList>(`/merchant/orders?scope=${scope}${kind ? `&kind=${kind}` : ""}`);
export const getOrder = (id: string) => call<OrderView>(`/merchant/orders/${encodeURIComponent(id)}`);
export const transitionOrder = (id: string, event: string) =>
  call<OrderView>(`/merchant/orders/${encodeURIComponent(id)}/transition`, { method: "POST", body: JSON.stringify({ event }) });
