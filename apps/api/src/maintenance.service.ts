import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { CommerceService } from "./commerce/commerce.service";
import { PromoService } from "./promo/promo.service";
import { DailySummaryService } from "./reports/daily-summary.service";
import { SalesRemindersService } from "./sales/reminders.service";
import { SchedulingService } from "./scheduling/scheduling.service";
import { StaffingService } from "./staffing/staffing.service";
import { TemplateService } from "./templates/template.service";

/** Periodic housekeeping: lapsed holds and unpaid checkouts release what they reserved, event invitations run out and the team is reminded, WhatsApp templates go to Meta and their review is followed. */
@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    @Inject(SchedulingService) private readonly scheduling: SchedulingService,
    @Inject(CommerceService) private readonly commerce: CommerceService,
    @Optional() @Inject(DailySummaryService) private readonly summaries?: DailySummaryService,
    @Optional() @Inject(StaffingService) private readonly staffing?: StaffingService,
    @Optional() @Inject(TemplateService) private readonly templates?: TemplateService,
    @Optional() @Inject(SalesRemindersService) private readonly salesDesk?: SalesRemindersService,
    @Optional() @Inject(PromoService) private readonly promo?: PromoService,
  ) {}

  start(intervalMs = 60_000): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  async tick(now = new Date()): Promise<{ holds: number; checkouts: number }> {
    const out = { holds: 0, checkouts: 0 };
    try {
      out.holds = await this.scheduling.expireHolds(now);
      out.checkouts = await this.commerce.expireCheckouts(now);
      if (out.holds || out.checkouts) this.logger.log(`expired ${out.holds} hold(s), ${out.checkouts} checkout(s)`);
    } catch (err) {
      this.logger.error(`maintenance failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    try {
      const sent = (await this.summaries?.tick(now)) ?? 0;
      if (sent) this.logger.log(`sent ${sent} daily summar${sent === 1 ? "y" : "ies"}`);
    } catch (err) {
      this.logger.error(`daily summaries failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    try {
      const team = (await this.staffing?.tick(now)) ?? { expired: 0, reminded: 0 };
      if (team.expired || team.reminded) this.logger.log(`event team: ${team.expired} invitation(s) ran out, ${team.reminded} reminder(s) sent`);
    } catch (err) {
      this.logger.error(`event team housekeeping failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    try {
      const desk = await this.salesDesk?.tick(now);
      if (desk && (desk.expired || desk.approvalReminders || desk.digests || desk.summaries)) this.logger.log(`sales desk: ${desk.expired} quotation(s) ran out, ${desk.approvalReminders} approval reminder(s), ${desk.digests} morning list(s), ${desk.summaries} summar${desk.summaries === 1 ? "y" : "ies"}`);
    } catch (err) {
      this.logger.error(`sales desk housekeeping failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    try {
      // Not awaited: a flyer to a long list takes longer than the minute between rounds, and nothing else should wait for it.
      void this.promo
        ?.tick(now)
        .then((p) => p.sent && this.logger.log(`offers flyers: ${p.sent} message(s) sent for ${p.flyers} flyer(s)`))
        .catch((err) => this.logger.error(`offers flyers failed: ${err instanceof Error ? err.message : String(err)}`));
    } catch (err) {
      this.logger.error(`offers flyers failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    try {
      await this.templates?.tick(now);
    } catch (err) {
      this.logger.error(`WhatsApp templates housekeeping failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    return out;
  }
}
