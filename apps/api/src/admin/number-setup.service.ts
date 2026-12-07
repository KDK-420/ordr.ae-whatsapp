import { Inject, Injectable, Logger } from "@nestjs/common";
import { type BusinessProfile, type BusinessProfilePatch, CloudApiError, type PhoneNumberInfo } from "@ordr/whatsapp";
import type { NumberPoolRepository, NumberSetupApi, PooledNumber } from "../ports";
import { TOKENS } from "../tokens";
import { AdminError } from "./admin.service";

export interface NumberSetup {
  number: PhoneNumberInfo;
  /** Null when Meta would not show it, which is usual before the number is registered. */
  profile: BusinessProfile | null;
}

/**
 * Getting a pool number ready on WhatsApp without leaving the dashboard: verify the SIM, register
 * the number with Meta, set its display name, profile and picture. Every call uses the token saved
 * with the number; nothing here is stored on our side.
 */
@Injectable()
export class NumberSetupService {
  private readonly logger = new Logger(NumberSetupService.name);

  constructor(
    @Inject(TOKENS.NumberPoolRepository) private readonly numbers: NumberPoolRepository,
    @Inject(TOKENS.NumberSetupApi) private readonly api: NumberSetupApi,
  ) {}

  async overview(numberId: string): Promise<NumberSetup> {
    const n = await this.pooled(numberId);
    const [number, profile] = await Promise.all([this.meta(() => this.api.numberInfo(n.phoneNumberId, n.accessToken)), this.api.businessProfile(n.phoneNumberId, n.accessToken).catch(() => null)]);
    return { number, profile };
  }

  async requestCode(numberId: string, method: "SMS" | "VOICE", language: string): Promise<void> {
    const n = await this.pooled(numberId);
    await this.meta(() => this.api.requestCode(n.phoneNumberId, n.accessToken, method, language));
  }

  async verifyCode(numberId: string, code: string): Promise<NumberSetup> {
    const n = await this.pooled(numberId);
    await this.meta(() => this.api.verifyCode(n.phoneNumberId, n.accessToken, code));
    return this.overview(numberId);
  }

  /** The PIN is passed on to Meta and not kept: the operator notes it, since Meta asks for it again. */
  async register(numberId: string, pin: string): Promise<NumberSetup> {
    const n = await this.pooled(numberId);
    await this.meta(() => this.api.registerNumber(n.phoneNumberId, n.accessToken, pin));
    this.logger.log(`number ${n.phoneNumberId} registered with Meta`);
    return this.overview(numberId);
  }

  async setDisplayName(numberId: string, name: string): Promise<NumberSetup> {
    const n = await this.pooled(numberId);
    await this.meta(() => this.api.setDisplayName(n.phoneNumberId, n.accessToken, name));
    return this.overview(numberId);
  }

  async updateProfile(numberId: string, patch: Omit<BusinessProfilePatch, "pictureHandle">): Promise<NumberSetup> {
    const n = await this.pooled(numberId);
    await this.meta(() => this.api.updateBusinessProfile(n.phoneNumberId, n.accessToken, patch));
    return this.overview(numberId);
  }

  async setPicture(numberId: string, file: { data: Uint8Array; mimeType: string }): Promise<NumberSetup> {
    const n = await this.pooled(numberId);
    await this.meta(async () => {
      const appId = await this.api.appId(n.accessToken);
      const handle = await this.api.uploadProfilePicture(appId, n.accessToken, file);
      await this.api.updateBusinessProfile(n.phoneNumberId, n.accessToken, { pictureHandle: handle });
    });
    return this.overview(numberId);
  }

  private async pooled(id: string): Promise<PooledNumber> {
    const n = await this.numbers.findById(id);
    if (!n) throw new AdminError("not_found", "number not found");
    return n;
  }

  /** Meta's own words are the useful part of a refusal ("PIN mismatch", "name not approved"): pass them on. */
  private async meta<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (err) {
      if (err instanceof AdminError) throw err;
      if (err instanceof CloudApiError) {
        this.logger.warn(`Meta refused a number setup call: ${err.message} (code ${err.code ?? "?"}, trace ${err.fbtraceId ?? "?"})`);
        throw new AdminError("invalid", `Meta said: ${err.message}${err.code ? ` (code ${err.code})` : ""}`);
      }
      const reason = err instanceof Error ? (err.name === "AbortError" ? "Meta took too long to answer" : err.message) : "unknown error";
      throw new AdminError("invalid", `Could not reach Meta: ${reason}`);
    }
  }
}
