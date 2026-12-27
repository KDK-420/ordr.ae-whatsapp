import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, Inject, Logger, NotFoundException, Param, Post, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { z } from "zod";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.service";
import { RateLimiter } from "../suite/rate-limit";
import { TOKENS } from "../tokens";
import type { EnquiryMailer } from "./mailer";
import type { EnquiryRepository, WebsiteEnquiry } from "./types";

const line = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\r\n]*$/, "one line only");

const EnquirySchema = z.object({
  name: line(80),
  company: line(100),
  phone: z.string().trim().regex(/^[0-9+ ()-]{7,24}$/, "enter a phone number"),
  email: z.union([z.string().trim().email().max(120), z.literal("")]).optional(),
  businessType: line(80),
  city: line(60),
  message: z.string().trim().max(600).optional(),
  /** Host and path of the page the form is on. */
  page: z.string().trim().max(200).regex(/^[a-z0-9.-]+(:\d+)?\/[^\s]*$/i, "host and path").optional(),
  lang: z.enum(["en", "ar"]).default("en"),
  /** A field people never see. Programs that fill every field give themselves away here. */
  website: z.string().max(200).optional(),
});

const HandledSchema = z.object({ handled: z.boolean() });

const view = (e: WebsiteEnquiry) => ({
  id: e.id,
  name: e.name,
  company: e.company,
  phone: e.phone,
  email: e.email,
  businessType: e.businessType,
  city: e.city,
  message: e.message,
  page: e.page,
  lang: e.lang,
  handledAt: e.handledAt?.toISOString() ?? null,
  handledBy: e.handledBy,
  createdAt: e.createdAt.toISOString(),
});

/**
 * The form on the marketing website posts here. Public and unauthenticated, so it is limited per
 * visitor and takes plain text only. The website calls it on the developer host (api.<domain>),
 * which already answers cross-origin requests; it carries no cookie and returns nothing private.
 */
@Controller("v1/website/enquiries")
export class WebsiteEnquiryController {
  private readonly logger = new Logger(WebsiteEnquiryController.name);

  constructor(
    @Inject(TOKENS.EnquiryRepository) private readonly enquiries: EnquiryRepository,
    @Inject(TOKENS.EnquiryMailer) private readonly mailer: EnquiryMailer,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  @Post()
  @HttpCode(201)
  async send(@Body() body: unknown, @Req() req: Request) {
    this.limiter.hit(`enquiry:${req.ip}`, 5, 10 * 60_000);
    const parsed = EnquirySchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    const { website, message, page, email, ...rest } = parsed.data;
    // Answer a program the same way as a person, and keep nothing.
    if (website) return { ok: true };
    const saved = await this.enquiries.create({ ...rest, email: email || null, message: message || null, page: page ?? "" });
    // The enquiry is saved either way: a mail server that is down must not lose it or fail the form.
    void this.mailer.send(saved).catch((err: unknown) => this.logger.error(`could not email enquiry ${saved.id}: ${err instanceof Error ? err.message : String(err)}`));
    return { ok: true };
  }
}

/** Admin › Website enquiries: platform admins read them and tick them off. */
@Controller("merchant/admin/enquiries")
@UseGuards(AuthGuard)
export class AdminEnquiryController {
  constructor(@Inject(TOKENS.EnquiryRepository) private readonly enquiries: EnquiryRepository) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    if (!user.platformAdmin) throw new ForbiddenException("platform admins only");
    const [rows, open] = await Promise.all([this.enquiries.list(200), this.enquiries.countOpen()]);
    return { open, enquiries: rows.map(view) };
  }

  @Post(":id/handled")
  @HttpCode(200)
  async handled(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    if (!user.platformAdmin) throw new ForbiddenException("platform admins only");
    const parsed = HandledSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException("handled must be true or false");
    const row = await this.enquiries.setHandled(id, parsed.data.handled ? user.name || user.email : null);
    if (!row) throw new NotFoundException("no such enquiry");
    return view(row);
  }
}
