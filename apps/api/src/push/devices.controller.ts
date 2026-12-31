import { BadRequestException, Body, Controller, Delete, HttpCode, Inject, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.service";
import type { DeviceTokenRepository } from "../ports";
import { TOKENS } from "../tokens";
import { EXPO_TOKEN, type ExpoPushSender } from "./expo-push";

const RegisterSchema = z.object({
  expoPushToken: z.string().trim().regex(EXPO_TOKEN, "not an Expo push token"),
  platform: z.enum(["ios", "android"]),
  language: z.enum(["en", "ar"]).optional(),
});
const RemoveSchema = z.object({ expoPushToken: z.string().trim().min(1).max(300) });

/**
 * A staff phone app registering for new-order and "needs a person" notifications. The token
 * belongs to the signed-in user and their shop; signing out should DELETE it.
 */
@Controller("merchant/devices")
@UseGuards(AuthGuard)
export class MerchantDevicesController {
  constructor(
    @Inject(TOKENS.DeviceTokenRepository) private readonly devices: DeviceTokenRepository,
    @Inject(TOKENS.ExpoPushSender) private readonly sender: ExpoPushSender,
  ) {}

  @Post()
  async register(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const parsed = RegisterSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues[0]?.message ?? "expoPushToken and platform are required");
    const row = await this.devices.upsert({ userId: user.id, tenantId: user.tenantId, token: parsed.data.expoPushToken, platform: parsed.data.platform, language: parsed.data.language });
    return { id: row.id, platform: row.platform, language: row.language ?? null, createdAt: row.createdAt.toISOString() };
  }

  @Delete()
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Body() body: unknown): Promise<void> {
    const parsed = RemoveSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException("expoPushToken is required");
    await this.devices.remove(parsed.data.expoPushToken, user.id);
  }

  /** Sends "Notifications are on" to the signed-in user's own phones, so the app can check the whole path. */
  @Post("test")
  async test(@CurrentUser() user: AuthUser) {
    const mine = (await this.devices.listByUser(user.id)).filter((d) => d.tenantId === user.tenantId);
    if (mine.length === 0) return { sent: 0, failed: 0 };
    const results = await this.sender.send(
      mine.map((d) => ({
        to: d.token,
        title: d.language === "ar" ? "الإشعارات مفعّلة" : "Notifications are on",
        body: d.language === "ar" ? "ستصلك الطلبات الجديدة على هذا الهاتف." : "New orders will reach this phone.",
        data: { kind: "staff", type: "test" },
      })),
    );
    for (const r of results) if (r.status === "gone") await this.devices.remove(r.token);
    return { sent: results.filter((r) => r.status === "ok").length, failed: results.filter((r) => r.status !== "ok").length };
  }
}
