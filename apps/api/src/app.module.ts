import { type DynamicModule, Logger, Module, type Provider } from "@nestjs/common";
import { getBlueprint } from "@ordr/blueprints";
import type { ActionRegistry } from "@ordr/flow-schema";
import { CloudApiClient, LoggingSender, type MessageSender } from "@ordr/whatsapp";
import { demoDataFor } from "./actions/demo";
import { createActionRegistry } from "./actions";
import { AdminController } from "./admin/admin.controller";
import { AdminService } from "./admin/admin.service";
import { NumberSetupService } from "./admin/number-setup.service";
import { type ConversationAgent, NoopAgent } from "./ai/agent";
import { AnthropicAgent } from "./ai/anthropic.agent";
import { AnthropicAssistant } from "./ai/anthropic.assistant";
import { type Assistant, NoopAssistant } from "./ai/assistant";
import { AssistantService } from "./ai/assistant.service";
import { createTranscriber, type Transcriber } from "./ai/transcriber";
import { InMemoryConversationRepository, InMemoryDedupeStore, InMemoryHandoffRequestRepository, InMemoryNumberPoolRepository, InMemorySessionStore, InMemoryTenantRepository, InMemoryUserRepository } from "./adapters/memory";
import { InMemoryCatalogRepository, InMemoryEventBus, InMemoryOrderRepository, InMemoryOutboxStore, InMemoryResourceRepository } from "./adapters/memory-catalog";
import {
  InMemoryAgentRunRepository,
  InMemoryBookingHoldRepository,
  InMemoryCartRepository,
  InMemoryMemoryRepository,
  InMemoryPaymentIntentRepository,
  InMemoryPushSubscriptionRepository,
  InMemoryDeviceTokenRepository,
  InMemoryWebhookReceiptRepository,
  InMemoryWebSessionRepository,
} from "./adapters/memory-commerce";
import {
  PrismaAgentRunRepository,
  PrismaBookingHoldRepository,
  PrismaCartRepository,
  PrismaMemoryRepository,
  PrismaPaymentIntentRepository,
  PrismaPushSubscriptionRepository,
  PrismaDeviceTokenRepository,
  PrismaWebhookReceiptRepository,
  PrismaWebSessionRepository,
} from "./adapters/prisma-commerce";
import { CommerceService } from "./commerce/commerce.service";
import { MaintenanceService } from "./maintenance.service";
import { MediaController } from "./media/media.controller";
import { MemoryService } from "./memory/memory.service";
import { MockPaymentProvider, type PaymentProvider } from "./payments/payment-provider";
import { PaymentsController } from "./payments/payments.controller";
import { MerchantDevicesController } from "./push/devices.controller";
import { type ExpoPushSender, HttpExpoPushSender } from "./push/expo-push";
import { HandoffPushNotifier } from "./push/handoff-push-notifier";
import { StaffPushNotifier } from "./push/staff-push-notifier";
import { MerchantPushController } from "./push/push.controller";
import { VapidWebPushSender, type WebPushSender } from "./push/web-push";
import { SiteController } from "./site/site.controller";
import { SiteService } from "./site/site.service";
import { AvailabilityService } from "./site/availability.service";
import { WebChatController } from "./webchat/webchat.controller";
import { WebChatService } from "./webchat/webchat.service";
import { AnthropicListReader, type ListReader, PlainListReader } from "./shop/list-reader";
import { ShopController } from "./shop/shop.controller";
import { ShopService } from "./shop/shop.service";
import { InMemoryMediaRepository, InMemoryPropertyRepository, InMemoryStayRepository } from "./adapters/memory-stays";
import { PrismaMediaRepository, PrismaPropertyRepository, PrismaStayRepository } from "./adapters/prisma-stays";
import { OutboxEventBus, PrismaOutboxStore } from "./adapters/outbox";
import { FakeNumberSetupApi } from "./adapters/number-setup";
import { FakeTemplateApi, InMemoryTemplateRepository, PrismaTemplateRepository } from "./adapters/templates";
import { PrismaCatalogRepository, PrismaOrderRepository, PrismaResourceRepository } from "./adapters/prisma-catalog";
import {
  PrismaConversationRepository,
  PrismaDedupeStore,
  PrismaHandoffRequestRepository,
  PrismaService,
  PrismaSessionStore,
  PrismaTenantRepository,
  PrismaUserRepository,
  PrismaNumberPoolRepository,
} from "./adapters/prisma";
import { createRedis, RedisDedupeStore, RedisSessionStore } from "./adapters/redis";
import { AuthController } from "./auth/auth.controller";
import { AuthGuard } from "./auth/auth.guard";
import { AuthService } from "./auth/auth.service";
import { hashPassword } from "./auth/password";
import type { AppConfig } from "./config";
import { ConversationService } from "./conversation/conversation.service";
import { HandoffNotifier } from "./conversation/handoff-notifier";
import { StaffAlertNotifier } from "./conversation/staff-alerts";
import { InboundMediaService } from "./conversation/inbound-media.service";
import { InboundQueue } from "./conversation/inbound-queue";
import { OutboxRelay } from "./events/outbox-relay";
import { HealthController } from "./health.controller";
import { InboxService } from "./inbox/inbox.service";
import { MerchantBookingsController } from "./merchant/bookings.controller";
import { MerchantCatalogController } from "./merchant/catalog.controller";
import { MerchantPropertiesController } from "./merchant/properties.controller";
import { MerchantResourcesController } from "./merchant/resources.controller";
import { MerchantSettingsController } from "./merchant/settings.controller";
import { MerchantConversationsController } from "./merchant/conversations.controller";
import { MerchantUsersController } from "./merchant/users.controller";
import { MerchantOrdersService } from "./merchant/merchant-orders.service";
import { MoneyController } from "./money/money.controller";
import { MoneyService } from "./money/money.service";
import { DailySummaryService } from "./reports/daily-summary.service";
import { HomeController } from "./home/home.controller";
import { HomeService } from "./home/home.service";
import { ReportsAdminController, ReportsController } from "./reports/reports.controller";
import { ReportsService } from "./reports/reports.service";
import { MerchantOrdersController } from "./merchant/orders.controller";
import { MerchantTemplatesController } from "./merchant/templates.controller";
import { InMemoryClassRepository } from "./adapters/memory-classes";
import { PrismaClassRepository } from "./adapters/prisma-classes";
import { ClassNotifier } from "./classes/class-notifier";
import { ClassController } from "./classes/class.controller";
import { ClassService } from "./classes/class.service";
import type { ClassRepository } from "./classes/types";
import { InMemoryStaffingRepository } from "./adapters/memory-staffing";
import { PrismaStaffingRepository } from "./adapters/prisma-staffing";
import { EventService } from "./staffing/event.service";
import { StaffingController } from "./staffing/staffing.controller";
import { StaffingService } from "./staffing/staffing.service";
import type { StaffingRepository } from "./staffing/types";
import { InMemoryTravelRepository } from "./adapters/memory-travel";
import { PrismaTravelRepository } from "./adapters/prisma-travel";
import { TravelController } from "./travel/travel.controller";
import { TravelDeskService } from "./travel/travel.service";
import type { TravelRepository } from "./travel/types";
import { InMemorySalesRepository } from "./adapters/memory-sales";
import { PrismaSalesRepository } from "./adapters/prisma-sales";
import { AnthropicBackOffice } from "./sales/anthropic.backoffice";
import { type BackOfficeAgent, BasicBackOffice } from "./sales/backoffice";
import { SalesImportService } from "./sales/import.service";
import { SalesInboundService } from "./sales/inbound.service";
import { SalesNotifier } from "./sales/notifier";
import { QuotationService } from "./sales/quotation.service";
import { SalesRemindersService } from "./sales/reminders.service";
import { SalesController, SalesFileLinkController } from "./sales/sales.controller";
import { SalesService } from "./sales/sales.service";
import type { SalesRepository } from "./sales/types";
import { InMemoryLoyaltyRepository } from "./adapters/memory-loyalty";
import { PrismaLoyaltyRepository } from "./adapters/prisma-loyalty";
import { InMemoryPromoRepository } from "./adapters/memory-promo";
import { InMemoryDeskRepository } from "./adapters/memory-desk";
import { PrismaDeskRepository } from "./adapters/prisma-desk";
import { DeskController } from "./orderdesk/desk.controller";
import { DeskService } from "./orderdesk/desk.service";
import { AnthropicOrderReader, BasicOrderReader, type OrderReader } from "./orderdesk/reader";
import { SAMPLE_PRODUCTS } from "./orderdesk/sample";
import type { DeskRepository } from "./orderdesk/types";
import { InMemoryAuditRepository, InMemoryOperatorRepository, InMemoryTenantNoteRepository } from "./adapters/memory-operators";
import { PrismaAuditRepository, PrismaOperatorRepository, PrismaTenantNoteRepository } from "./adapters/prisma-operators";
import { AuditService } from "./operators/audit.service";
import { MerchantController } from "./operators/merchant.controller";
import { MerchantService } from "./operators/merchant.service";
import { OperatorAuthController, OperatorController } from "./operators/operator.controller";
import { AuditInterceptor, OperatorGuard } from "./operators/operator.guard";
import { OperatorService } from "./operators/operator.service";
import type { AuditRepository, OperatorRepository, TenantNoteRepository } from "./operators/types";
import { PrismaPromoRepository } from "./adapters/prisma-promo";
import { PromoAdminController, PromoController } from "./promo/promo.controller";
import { PromoService } from "./promo/promo.service";
import type { PromoRepository } from "./promo/types";
import { WebsiteEnquiryController } from "./enquiries/enquiry.controller";
import { type EnquiryMailer, NoEnquiryMailer, SmtpEnquiryMailer } from "./enquiries/mailer";
import { LoyaltyController } from "./loyalty/loyalty.controller";
import { LoyaltyService } from "./loyalty/loyalty.service";
import type { LoyaltyRepository } from "./loyalty/types";
import { BookingReminderNotifier } from "./orders/booking-reminder";
import { OrderNotifier } from "./orders/order-notifier";
import { OrderService } from "./orders/order.service";
import { SchedulingService } from "./scheduling/scheduling.service";
import { StayService } from "./stays/stay.service";
import { InMemoryInventoryRepository, InMemorySuiteRepository } from "./adapters/memory-suite";
import { PrismaInventoryRepository, PrismaSuiteRepository } from "./adapters/prisma-suite";
import { InventoryService } from "./suite/inventory.service";
import { KdsService } from "./suite/kds.service";
import { PosService } from "./suite/pos.service";
import { RateLimiter } from "./suite/rate-limit";
import { RealtimeHub } from "./suite/realtime";
import { SuiteRouting } from "./suite/routing";
import { StoreEventsController } from "./suite/store-events.controller";
import { StoreService } from "./suite/store.service";
import { SuiteOrderService } from "./suite/suite-order.service";
import { InventoryController, KdsController, PosController, StoreController, SuiteAdminController, SuiteController } from "./suite/suite.controllers";
import { SuiteService } from "./suite/suite.service";
import type { InventoryRepository, SuiteRepository } from "./suite/types";
import { MerchantSimulatorController } from "./simulator/simulator.controller";
import { DemoAwareSender, SimulatorService } from "./simulator/simulator.service";
import { TemplateService } from "./templates/template.service";
import type {
  BlueprintRegistry,
  CatalogRepository,
  ConversationRepository,
  DedupeStore,
  EventBus,
  OrderRepository,
  OutboxStore,
  ResourceRepository,
  SessionStore,
  TemplateApi,
  NumberSetupApi,
  TemplateRepository,
  TenantContext,
  TenantRepository,
  UserRepository,
  NumberPoolRepository,
  PropertyRepository,
  MediaRepository,
  HandoffRequestRepository,
} from "./ports";
import { RootController } from "./root.controller";
import { DeveloperController } from "./developer/developer.controller";
import { AppConfigController } from "./developer/app-config.controller";
import { TOKENS } from "./tokens";
import { WebhookController } from "./webhook/webhook.controller";

export interface AppOptions {
  config: AppConfig;
  /**
   * api: HTTP controllers; on Postgres, events only go to the outbox.
   * worker: no controllers; events are dispatched from the outbox to handlers in this process.
   */
  role?: "api" | "worker";
  /** Pre-built adapters, mainly for tests and the simulator. Anything omitted is created from config. */
  overrides?: Partial<{
    tenants: TenantRepository;
    conversations: ConversationRepository;
    sessions: SessionStore;
    dedupe: DedupeStore;
    sender: MessageSender;
    actions: ActionRegistry;
    blueprints: BlueprintRegistry;
    catalog: CatalogRepository;
    orders: OrderRepository;
    eventBus: EventBus;
    users: UserRepository;
    outbox: OutboxStore;
    templates: TemplateRepository;
    templateApi: TemplateApi;
    numberSetupApi: NumberSetupApi;
    resources: ResourceRepository;
    assistant: Assistant;
    agent: ConversationAgent;
    listReader: ListReader;
    orderReader: OrderReader;
    desk: DeskRepository;
    transcriber: Transcriber;
    numbers: NumberPoolRepository;
    paymentProvider: PaymentProvider;
    pushSender: WebPushSender;
    expoPush: ExpoPushSender;
    properties: PropertyRepository;
    media: MediaRepository;
    handoffRequests: HandoffRequestRepository;
    suite: SuiteRepository;
    inventory: InventoryRepository;
    classes: ClassRepository;
    staffing: StaffingRepository;
    travel: TravelRepository;
    sales: SalesRepository;
    loyalty: LoyaltyRepository;
    promo: PromoRepository;
    operators: OperatorRepository;
    audit: AuditRepository;
    tenantNotes: TenantNoteRepository;
    enquiryMailer: EnquiryMailer;
    backOffice: BackOfficeAgent;
  }>;
}

/** Dashboard owner for the seed tenant when SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are set. */
function seedUsersFromConfig(config: AppConfig, tenantId: string): InMemoryUserRepository {
  if (!config.SEED_ADMIN_EMAIL || !config.SEED_ADMIN_PASSWORD) return new InMemoryUserRepository();
  return new InMemoryUserRepository([
    { tenantId, email: config.SEED_ADMIN_EMAIL, name: config.SEED_ADMIN_NAME, role: "owner", passwordHash: hashPassword(config.SEED_ADMIN_PASSWORD) },
  ]);
}

/** Tenant used when running on in-memory storage, built from SEED_* settings. */
export function seedTenantFromConfig(config: AppConfig): TenantContext {
  return {
    tenant: {
      id: "tenant_seed",
      name: config.SEED_TENANT_NAME,
      slug: config.SEED_TENANT_SLUG,
      blueprintId: config.SEED_BLUEPRINT_ID,
      defaultLanguage: "en",
      timezone: "Asia/Dubai",
      settings: ((demo) => demo.suite?.settings ?? demo.academy?.settings ?? demo.events?.settings ?? demo.sales?.settings ?? demo.grocery?.settings ?? {})(demoDataFor(config.SEED_BLUEPRINT_ID, "tenant_seed", config.SEED_DEMO)),
    },
    channel: {
      id: "channel_seed",
      tenantId: "tenant_seed",
      provider: "meta_cloud",
      phoneNumberId: config.SEED_PHONE_NUMBER_ID,
      wabaId: config.SEED_WABA_ID,
      displayPhone: config.SEED_DISPLAY_PHONE,
      accessToken: config.SEED_ACCESS_TOKEN,
      status: "active",
    },
  };
}

@Module({})
export class AppModule {
  static register({ config, role = "api", overrides = {} }: AppOptions): DynamicModule {
    const logger = new Logger("AppModule");
    // The transport talks to Meta (or logs); the sender in front of it keeps demo customers from the simulator page off the wire.
    const transport: MessageSender = overrides.sender ?? (config.WHATSAPP_SENDER === "log" ? new LoggingSender() : new CloudApiClient({ graphVersion: config.META_GRAPH_VERSION }));
    const sender: MessageSender = overrides.sender ?? new DemoAwareSender(transport);
    const providers: Provider[] = [
      { provide: TOKENS.Config, useValue: config },
      { provide: TOKENS.BlueprintRegistry, useValue: overrides.blueprints ?? { get: getBlueprint } },
      OrderService,
      RealtimeHub,
      RateLimiter,
      {
        provide: TOKENS.EnquiryMailer,
        useValue: overrides.enquiryMailer ?? (config.SMTP_HOST && config.SMTP_USER && config.SMTP_PASSWORD && config.ENQUIRY_EMAIL_TO ? new SmtpEnquiryMailer({ host: config.SMTP_HOST, port: config.SMTP_PORT, user: config.SMTP_USER, password: config.SMTP_PASSWORD }, config.ENQUIRY_EMAIL_TO, config.ENQUIRY_EMAIL_FROM) : new NoEnquiryMailer()),
      },
      SuiteRouting,
      SuiteService,
      SuiteOrderService,
      KdsService,
      PosService,
      InventoryService,
      StoreService,
      SchedulingService,
      ClassService,
      StaffingService,
      EventService,
      TravelDeskService,
      SalesService,
      SalesNotifier,
      QuotationService,
      SalesImportService,
      SalesInboundService,
      SalesRemindersService,
      LoyaltyService,
      PromoService,
      {
        provide: TOKENS.BackOfficeAgent,
        useFactory: (): BackOfficeAgent => {
          if (overrides.backOffice) return overrides.backOffice;
          if (!config.ANTHROPIC_API_KEY) return new BasicBackOffice();
          return new AnthropicBackOffice({ apiKey: config.ANTHROPIC_API_KEY, model: config.ANTHROPIC_MODEL });
        },
      },
      {
        provide: TOKENS.ListReader,
        useFactory: (): ListReader => {
          if (overrides.listReader) return overrides.listReader;
          if (!config.ANTHROPIC_API_KEY) return new PlainListReader();
          return new AnthropicListReader({ apiKey: config.ANTHROPIC_API_KEY, model: config.ANTHROPIC_MODEL });
        },
      },
      {
        provide: TOKENS.OrderReader,
        useFactory: (): OrderReader => {
          if (overrides.orderReader) return overrides.orderReader;
          if (!config.ANTHROPIC_API_KEY) return new BasicOrderReader();
          return new AnthropicOrderReader({ apiKey: config.ANTHROPIC_API_KEY, model: config.ANTHROPIC_MODEL });
        },
      },
      DeskService,
      StayService,
      CommerceService,
      MemoryService,
      WebChatService,
      ShopService,
      SiteService,
      AvailabilityService,
      MaintenanceService,
      OutboxRelay,
      {
        provide: TOKENS.PaymentProvider,
        useFactory: (): PaymentProvider => {
          if (overrides.paymentProvider) return overrides.paymentProvider;
          const secret = config.PAYMENT_WEBHOOK_SECRET ?? config.AUTH_SECRET ?? config.META_APP_SECRET;
          logger.log(`payments: ${config.PAYMENT_PROVIDER} provider, checkout pages at ${config.PUBLIC_BASE_URL}/pay/<intent>`);
          return new MockPaymentProvider(secret, config.PUBLIC_BASE_URL);
        },
      },
      overrides.actions
        ? { provide: TOKENS.ActionRegistry, useValue: overrides.actions }
        : {
            provide: TOKENS.ActionRegistry,
            useFactory: (catalog: CatalogRepository, orders: OrderService, scheduling: SchedulingService, classes: ClassService, events: EventService) => createActionRegistry({ catalog, orders, scheduling, classes, events }),
            inject: [TOKENS.CatalogRepository, OrderService, SchedulingService, ClassService, EventService],
          },
      { provide: TOKENS.MessageSender, useValue: sender },
      InboundQueue,
      ConversationService,
      AuthService,
      AuthGuard,
      MerchantOrdersService,
      MoneyService,
      ReportsService,
      HomeService,
      DailySummaryService,
      TemplateService,
      InboxService,
      AdminService,
      NumberSetupService,
      OperatorService,
      AuditService,
      OperatorGuard,
      AuditInterceptor,
      MerchantService,
      SimulatorService,
      AssistantService,
      {
        provide: TOKENS.Assistant,
        useFactory: (): Assistant => {
          if (overrides.assistant) return overrides.assistant;
          if (!config.ANTHROPIC_API_KEY) {
            logger.log("ANTHROPIC_API_KEY not set: AI assistant off, flows run deterministically");
            return new NoopAssistant();
          }
          logger.log(`AI assistant on (${config.ANTHROPIC_MODEL})`);
          return new AnthropicAssistant({ apiKey: config.ANTHROPIC_API_KEY, model: config.ANTHROPIC_MODEL });
        },
      },
      {
        provide: TOKENS.Agent,
        useFactory: (scheduling: SchedulingService, commerce: CommerceService, memory: MemoryService, catalog: CatalogRepository, properties: PropertyRepository, stays: StayService, classes: ClassService, events: EventService, travel: TravelDeskService): ConversationAgent => {
          if (overrides.agent) return overrides.agent;
          if (!config.ANTHROPIC_API_KEY) return new NoopAgent();
          return new AnthropicAgent({ scheduling, commerce, memory, catalog, properties, stays, classes, events, travel }, { apiKey: config.ANTHROPIC_API_KEY, model: config.ANTHROPIC_MODEL });
        },
        inject: [SchedulingService, CommerceService, MemoryService, TOKENS.CatalogRepository, TOKENS.PropertyRepository, StayService, ClassService, EventService, TravelDeskService],
      },
      {
        provide: TOKENS.Transcriber,
        useFactory: (): Transcriber => {
          if (overrides.transcriber) return overrides.transcriber;
          const transcriber = createTranscriber(config);
          if (!transcriber.enabled) logger.log("TRANSCRIPTION_PROVIDER=none: voice notes are described to the agent, not transcribed");
          else logger.log(`voice notes transcribed with ${config.TRANSCRIPTION_PROVIDER} (${config.TRANSCRIPTION_MODEL})`);
          return transcriber;
        },
      },
      InboundMediaService,
      OrderNotifier,
      BookingReminderNotifier,
      ClassNotifier,
      HandoffNotifier,
      StaffAlertNotifier,
      HandoffPushNotifier,
      StaffPushNotifier,
      { provide: TOKENS.ExpoPushSender, useFactory: (): ExpoPushSender => overrides.expoPush ?? new HttpExpoPushSender(config) },
      {
        provide: TOKENS.WebPushSender,
        useFactory: (): WebPushSender => {
          if (overrides.pushSender) return overrides.pushSender;
          const sender = new VapidWebPushSender(config);
          logger.log(sender.enabled ? "web push on: dashboard devices can subscribe to handoff alerts" : "WEB_PUSH_PUBLIC_KEY/WEB_PUSH_PRIVATE_KEY not set: push notifications off");
          return sender;
        },
      },
      {
        provide: TOKENS.NumberSetupApi,
        useFactory: () => overrides.numberSetupApi ?? (config.WHATSAPP_SENDER === "meta" && transport instanceof CloudApiClient ? transport : new FakeNumberSetupApi()),
      },
      {
        provide: TOKENS.TemplateApi,
        useFactory: () =>
          overrides.templateApi ?? (config.WHATSAPP_SENDER === "meta" && transport instanceof CloudApiClient ? transport : new FakeTemplateApi()),
      },
    ];

    if (config.storage === "memory") {
      logger.log("storage=memory: tenants, catalog, orders, conversations, sessions and dedupe live in process; events are handled in process");
      const seed = seedTenantFromConfig(config);
      const demo = demoDataFor(config.SEED_BLUEPRINT_ID, seed.tenant.id, config.SEED_DEMO);
      const inventory = new InMemoryInventoryRepository(demo.suite?.stockItems ?? [], demo.suite?.recipeLines ?? []);
      if (demo.suite) {
        inventory.suppliers.push(...demo.suite.suppliers);
        const sizes = new Map(demo.suite.stockItems.map((i) => [i.id, i]));
        void inventory.move(demo.suite.opening.filter((o) => o.units > 0).map((o) => ({ tenantId: seed.tenant.id, branchId: demo.suite!.branches[0]!.id, stockItemId: o.stockItemId, type: "count" as const, quantity: o.units * (sizes.get(o.stockItemId)?.unitSize ?? 1), note: "Opening stock" })));
      }
      const orders = overrides.orders ?? new InMemoryOrderRepository();
      const holds = new InMemoryBookingHoldRepository(orders);
      if (orders instanceof InMemoryOrderRepository) orders.holds = holds;
      const memoryOrders = orders instanceof InMemoryOrderRepository ? orders : new InMemoryOrderRepository();
      providers.push(
        { provide: TOKENS.BookingHoldRepository, useValue: holds },
        { provide: TOKENS.SuiteRepository, useValue: overrides.suite ?? new InMemorySuiteRepository(demo.suite?.branches ?? []) },
        { provide: TOKENS.InventoryRepository, useValue: overrides.inventory ?? inventory },
        { provide: TOKENS.ClassRepository, useValue: overrides.classes ?? new InMemoryClassRepository(demo.academy?.schedules ?? [], demo.academy?.plans ?? []) },
        { provide: TOKENS.StaffingRepository, useValue: overrides.staffing ?? new InMemoryStaffingRepository(demo.events?.staff ?? []) },
        { provide: TOKENS.TravelRepository, useValue: overrides.travel ?? new InMemoryTravelRepository() },
        { provide: TOKENS.SalesRepository, useValue: overrides.sales ?? new InMemorySalesRepository(demo.sales?.seed) },
        { provide: TOKENS.LoyaltyRepository, useValue: overrides.loyalty ?? new InMemoryLoyaltyRepository() },
        { provide: TOKENS.PromoRepository, useValue: overrides.promo ?? new InMemoryPromoRepository() },
        // The demo distributor starts with the sample product list, so an order can be read at once.
        { provide: TOKENS.DeskRepository, useValue: overrides.desk ?? new InMemoryDeskRepository(config.SEED_BLUEPRINT_ID === "distributor" ? { tenantId: seed.tenant.id, products: SAMPLE_PRODUCTS } : undefined) },
        { provide: TOKENS.OperatorRepository, useValue: overrides.operators ?? new InMemoryOperatorRepository() },
        { provide: TOKENS.AuditRepository, useValue: overrides.audit ?? new InMemoryAuditRepository() },
        { provide: TOKENS.TenantNoteRepository, useValue: overrides.tenantNotes ?? new InMemoryTenantNoteRepository() },
        { provide: TOKENS.PropertyRepository, useValue: overrides.properties ?? new InMemoryPropertyRepository(demo.properties) },
        { provide: TOKENS.StayRepository, useValue: new InMemoryStayRepository(memoryOrders, holds) },
        { provide: TOKENS.MediaRepository, useValue: overrides.media ?? new InMemoryMediaRepository() },
        { provide: TOKENS.HandoffRequestRepository, useValue: overrides.handoffRequests ?? new InMemoryHandoffRequestRepository() },
        { provide: TOKENS.CartRepository, useValue: new InMemoryCartRepository() },
        { provide: TOKENS.PaymentIntentRepository, useValue: new InMemoryPaymentIntentRepository() },
        { provide: TOKENS.WebhookReceiptRepository, useValue: new InMemoryWebhookReceiptRepository() },
        { provide: TOKENS.PushSubscriptionRepository, useValue: new InMemoryPushSubscriptionRepository() },
        { provide: TOKENS.DeviceTokenRepository, useValue: new InMemoryDeviceTokenRepository() },
        { provide: TOKENS.WebSessionRepository, useValue: new InMemoryWebSessionRepository() },
        { provide: TOKENS.MemoryRepository, useValue: new InMemoryMemoryRepository() },
        { provide: TOKENS.AgentRunRepository, useValue: new InMemoryAgentRunRepository() },
        { provide: TOKENS.ResourceRepository, useValue: overrides.resources ?? new InMemoryResourceRepository(demo.resources) },
        { provide: TOKENS.EventBus, useValue: overrides.eventBus ?? new InMemoryEventBus() },
        { provide: TOKENS.OutboxStore, useValue: overrides.outbox ?? new InMemoryOutboxStore() },
        { provide: TOKENS.TemplateRepository, useValue: overrides.templates ?? new InMemoryTemplateRepository() },
        { provide: TOKENS.CatalogRepository, useValue: overrides.catalog ?? new InMemoryCatalogRepository(demo.categories, demo.offerings) },
        { provide: TOKENS.OrderRepository, useValue: orders },
        { provide: TOKENS.TenantRepository, useValue: overrides.tenants ?? new InMemoryTenantRepository([seed]) },
        { provide: TOKENS.ConversationRepository, useValue: overrides.conversations ?? new InMemoryConversationRepository() },
        { provide: TOKENS.SessionStore, useValue: overrides.sessions ?? new InMemorySessionStore() },
        { provide: TOKENS.DedupeStore, useValue: overrides.dedupe ?? new InMemoryDedupeStore() },
        { provide: TOKENS.UserRepository, useValue: overrides.users ?? seedUsersFromConfig(config, seed.tenant.id) },
        { provide: TOKENS.NumberPoolRepository, useValue: overrides.numbers ?? new InMemoryNumberPoolRepository() },
      );
    } else {
      providers.push(PrismaService);
      if (overrides.eventBus) {
        providers.push({ provide: TOKENS.EventBus, useValue: overrides.eventBus });
      } else if (role === "worker") {
        logger.log("role=worker: dispatching outbox events to handlers in this process");
        providers.push({ provide: TOKENS.EventBus, useValue: new InMemoryEventBus() });
      } else {
        logger.log("role=api: events are written to the outbox for the worker");
        providers.push({ provide: TOKENS.EventBus, useFactory: (p: PrismaService) => new OutboxEventBus(p), inject: [PrismaService] });
      }
      providers.push(
        overrides.outbox
          ? { provide: TOKENS.OutboxStore, useValue: overrides.outbox }
          : { provide: TOKENS.OutboxStore, useFactory: (p: PrismaService) => new PrismaOutboxStore(p), inject: [PrismaService] },
        overrides.templates
          ? { provide: TOKENS.TemplateRepository, useValue: overrides.templates }
          : { provide: TOKENS.TemplateRepository, useFactory: (p: PrismaService) => new PrismaTemplateRepository(p), inject: [PrismaService] },
        overrides.users
          ? { provide: TOKENS.UserRepository, useValue: overrides.users }
          : { provide: TOKENS.UserRepository, useFactory: (p: PrismaService) => new PrismaUserRepository(p), inject: [PrismaService] },
        overrides.catalog
          ? { provide: TOKENS.CatalogRepository, useValue: overrides.catalog }
          : { provide: TOKENS.CatalogRepository, useFactory: (p: PrismaService) => new PrismaCatalogRepository(p), inject: [PrismaService] },
        overrides.orders
          ? { provide: TOKENS.OrderRepository, useValue: overrides.orders }
          : { provide: TOKENS.OrderRepository, useFactory: (p: PrismaService) => new PrismaOrderRepository(p), inject: [PrismaService] },
        overrides.resources
          ? { provide: TOKENS.ResourceRepository, useValue: overrides.resources }
          : { provide: TOKENS.ResourceRepository, useFactory: (p: PrismaService) => new PrismaResourceRepository(p), inject: [PrismaService] },
        overrides.tenants
          ? { provide: TOKENS.TenantRepository, useValue: overrides.tenants }
          : { provide: TOKENS.TenantRepository, useFactory: (p: PrismaService) => new PrismaTenantRepository(p), inject: [PrismaService] },
        overrides.conversations
          ? { provide: TOKENS.ConversationRepository, useValue: overrides.conversations }
          : { provide: TOKENS.ConversationRepository, useFactory: (p: PrismaService) => new PrismaConversationRepository(p), inject: [PrismaService] },
        overrides.numbers
          ? { provide: TOKENS.NumberPoolRepository, useValue: overrides.numbers }
          : { provide: TOKENS.NumberPoolRepository, useFactory: (p: PrismaService) => new PrismaNumberPoolRepository(p), inject: [PrismaService] },
        { provide: TOKENS.BookingHoldRepository, useFactory: (p: PrismaService) => new PrismaBookingHoldRepository(p), inject: [PrismaService] },
        overrides.properties
          ? { provide: TOKENS.PropertyRepository, useValue: overrides.properties }
          : { provide: TOKENS.PropertyRepository, useFactory: (p: PrismaService) => new PrismaPropertyRepository(p), inject: [PrismaService] },
        { provide: TOKENS.StayRepository, useFactory: (p: PrismaService) => new PrismaStayRepository(p), inject: [PrismaService] },
        overrides.media
          ? { provide: TOKENS.MediaRepository, useValue: overrides.media }
          : { provide: TOKENS.MediaRepository, useFactory: (p: PrismaService) => new PrismaMediaRepository(p), inject: [PrismaService] },
        overrides.suite
          ? { provide: TOKENS.SuiteRepository, useValue: overrides.suite }
          : { provide: TOKENS.SuiteRepository, useFactory: (p: PrismaService) => new PrismaSuiteRepository(p), inject: [PrismaService] },
        overrides.inventory
          ? { provide: TOKENS.InventoryRepository, useValue: overrides.inventory }
          : { provide: TOKENS.InventoryRepository, useFactory: (p: PrismaService) => new PrismaInventoryRepository(p), inject: [PrismaService] },
        overrides.classes
          ? { provide: TOKENS.ClassRepository, useValue: overrides.classes }
          : { provide: TOKENS.ClassRepository, useFactory: (p: PrismaService) => new PrismaClassRepository(p), inject: [PrismaService] },
        overrides.staffing
          ? { provide: TOKENS.StaffingRepository, useValue: overrides.staffing }
          : { provide: TOKENS.StaffingRepository, useFactory: (p: PrismaService) => new PrismaStaffingRepository(p), inject: [PrismaService] },
        overrides.travel ? { provide: TOKENS.TravelRepository, useValue: overrides.travel } : { provide: TOKENS.TravelRepository, useFactory: (p: PrismaService) => new PrismaTravelRepository(p), inject: [PrismaService] },
        overrides.sales
          ? { provide: TOKENS.SalesRepository, useValue: overrides.sales }
          : { provide: TOKENS.SalesRepository, useFactory: (p: PrismaService) => new PrismaSalesRepository(p), inject: [PrismaService] },
        overrides.loyalty
          ? { provide: TOKENS.LoyaltyRepository, useValue: overrides.loyalty }
          : { provide: TOKENS.LoyaltyRepository, useFactory: (p: PrismaService) => new PrismaLoyaltyRepository(p), inject: [PrismaService] },
        overrides.promo
          ? { provide: TOKENS.PromoRepository, useValue: overrides.promo }
          : { provide: TOKENS.PromoRepository, useFactory: (p: PrismaService) => new PrismaPromoRepository(p), inject: [PrismaService] },
        overrides.desk ? { provide: TOKENS.DeskRepository, useValue: overrides.desk } : { provide: TOKENS.DeskRepository, useFactory: (p: PrismaService) => new PrismaDeskRepository(p), inject: [PrismaService] },
        overrides.operators
          ? { provide: TOKENS.OperatorRepository, useValue: overrides.operators }
          : { provide: TOKENS.OperatorRepository, useFactory: (p: PrismaService) => new PrismaOperatorRepository(p), inject: [PrismaService] },
        overrides.audit
          ? { provide: TOKENS.AuditRepository, useValue: overrides.audit }
          : { provide: TOKENS.AuditRepository, useFactory: (p: PrismaService) => new PrismaAuditRepository(p), inject: [PrismaService] },
        overrides.tenantNotes
          ? { provide: TOKENS.TenantNoteRepository, useValue: overrides.tenantNotes }
          : { provide: TOKENS.TenantNoteRepository, useFactory: (p: PrismaService) => new PrismaTenantNoteRepository(p), inject: [PrismaService] },
        overrides.handoffRequests
          ? { provide: TOKENS.HandoffRequestRepository, useValue: overrides.handoffRequests }
          : { provide: TOKENS.HandoffRequestRepository, useFactory: (p: PrismaService) => new PrismaHandoffRequestRepository(p), inject: [PrismaService] },
        { provide: TOKENS.CartRepository, useFactory: (p: PrismaService) => new PrismaCartRepository(p), inject: [PrismaService] },
        { provide: TOKENS.PaymentIntentRepository, useFactory: (p: PrismaService) => new PrismaPaymentIntentRepository(p), inject: [PrismaService] },
        { provide: TOKENS.WebhookReceiptRepository, useFactory: (p: PrismaService) => new PrismaWebhookReceiptRepository(p), inject: [PrismaService] },
        { provide: TOKENS.PushSubscriptionRepository, useFactory: (p: PrismaService) => new PrismaPushSubscriptionRepository(p), inject: [PrismaService] },
        { provide: TOKENS.DeviceTokenRepository, useFactory: (p: PrismaService) => new PrismaDeviceTokenRepository(p), inject: [PrismaService] },
        { provide: TOKENS.WebSessionRepository, useFactory: (p: PrismaService) => new PrismaWebSessionRepository(p), inject: [PrismaService] },
        { provide: TOKENS.MemoryRepository, useFactory: (p: PrismaService) => new PrismaMemoryRepository(p), inject: [PrismaService] },
        { provide: TOKENS.AgentRunRepository, useFactory: (p: PrismaService) => new PrismaAgentRunRepository(p), inject: [PrismaService] },
      );
      if (config.REDIS_URL) {
        logger.log("storage=prisma with Redis for sessions and dedupe");
        const redis = createRedis(config.REDIS_URL);
        providers.push(
          { provide: TOKENS.SessionStore, useValue: overrides.sessions ?? new RedisSessionStore(redis) },
          { provide: TOKENS.DedupeStore, useValue: overrides.dedupe ?? new RedisDedupeStore(redis) },
        );
      } else {
        logger.log("storage=prisma without Redis: sessions and dedupe in Postgres");
        providers.push(
          overrides.sessions
            ? { provide: TOKENS.SessionStore, useValue: overrides.sessions }
            : { provide: TOKENS.SessionStore, useFactory: (p: PrismaService) => new PrismaSessionStore(p), inject: [PrismaService] },
          overrides.dedupe
            ? { provide: TOKENS.DedupeStore, useValue: overrides.dedupe }
            : { provide: TOKENS.DedupeStore, useFactory: (p: PrismaService) => new PrismaDedupeStore(p), inject: [PrismaService] },
        );
      }
    }

    return {
      module: AppModule,
      controllers:
        role === "api"
          ? [
              RootController,
              DeveloperController,
              AppConfigController,
              HealthController,
              WebhookController,
              AuthController,
              MerchantOrdersController,
              MoneyController,
              ReportsController,
              ReportsAdminController,
              OperatorAuthController,
              OperatorController,
              DeskController,
              MerchantController,
              HomeController,
              MerchantTemplatesController,
              MerchantConversationsController,
              MerchantSimulatorController,
              AdminController,
              MerchantBookingsController,
              MerchantResourcesController,
              MerchantPropertiesController,
              MerchantSettingsController,
              MerchantCatalogController,
              MerchantUsersController,
              WebChatController,
              SiteController,
              PaymentsController,
              MerchantPushController,
              MerchantDevicesController,
              MediaController,
              SuiteController,
              SuiteAdminController,
              PosController,
              KdsController,
              InventoryController,
              ClassController,
              StaffingController,
              TravelController,
              SalesController,
              SalesFileLinkController,
              LoyaltyController,
              PromoController,
              PromoAdminController,
              WebsiteEnquiryController,
              StoreController,
              ShopController,
              StoreEventsController,
            ]
          : [],
      providers,
      exports: [ConversationService, InboundQueue, OrderService, MaintenanceService],
    };
  }
}
