import { BadRequestException, Body, Controller, HttpCode, Inject, Logger, Post, Req, ServiceUnavailableException } from "@nestjs/common";
import type { Request } from "express";
import { z } from "zod";
import { RateLimiter } from "../suite/rate-limit";
import { TOKENS } from "../tokens";
import type { EnquiryMailer } from "./mailer";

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

/**
 * The form on the marketing website posts here, and the enquiry is forwarded to the team by email.
 * Nothing is stored, so the answer is 201 only once the mail server has taken the message; on any
 * other answer the website hands the enquiry to WhatsApp instead. Public and unauthenticated, so
 * it is limited per visitor and takes plain text only. The website calls it on the developer host
 * (api.<domain>), which already answers cross-origin requests; it carries no cookie.
 */
@Controller("v1/website/enquiries")
export class WebsiteEnquiryController {
  private readonly logger = new Logger(WebsiteEnquiryController.name);

  constructor(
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
    // Answer a program the same way as a person, and send nothing.
    if (website) return { ok: true };
    try {
      await this.mailer.send({ ...rest, email: email || null, message: message || null, page: page ?? "" });
    } catch (err) {
      this.logger.error(`could not forward a website enquiry: ${err instanceof Error ? err.message : String(err)}`);
      throw new ServiceUnavailableException("the enquiry could not be sent");
    }
    return { ok: true };
  }
}
