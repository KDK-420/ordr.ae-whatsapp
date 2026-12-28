import { BadRequestException, Controller, ForbiddenException, Get, Header, Inject, Query, Res, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.service";
import { OperatorArea, Requires } from "../operators/operator.guard";
import { ReportError, ReportsService } from "./reports.service";

function rethrow(err: unknown): never {
  if (err instanceof ReportError) throw new BadRequestException(err.message);
  throw err;
}
/** What the business earns is the owner's to see. */
function ownerOnly(user: AuthUser): void {
  if (user.role !== "owner" && !user.platformAdmin) throw new ForbiddenException("only owners can see financial reports");
}

@Controller("merchant/reports")
@UseGuards(AuthGuard)
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly reports: ReportsService) {}

  /** `?from=YYYY-MM-DD&to=YYYY-MM-DD` (both inclusive; none: this month so far) and, for a restaurant, `&branchId=`. */
  @Get("financial")
  financial(@CurrentUser() user: AuthUser, @Query("from") from?: string, @Query("to") to?: string, @Query("branchId") branchId?: string) {
    ownerOnly(user);
    return this.reports.report(user.tenantId, { from: from || undefined, to: to || undefined, branchId: branchId || undefined }).catch(rethrow);
  }

  /** Every payment and refund of the period, newest first. */
  @Get("payments")
  payments(@CurrentUser() user: AuthUser, @Query("from") from?: string, @Query("to") to?: string, @Query("branchId") branchId?: string) {
    ownerOnly(user);
    return this.reports.payments(user.tenantId, { from: from || undefined, to: to || undefined, branchId: branchId || undefined }).catch(rethrow);
  }

  /** The period as a spreadsheet: `kind` is sales, payments or expenses. */
  @Get("export")
  @Header("Cache-Control", "no-store")
  async export(@CurrentUser() user: AuthUser, @Res() res: Response, @Query("kind") kind?: string, @Query("from") from?: string, @Query("to") to?: string, @Query("branchId") branchId?: string) {
    ownerOnly(user);
    if (kind !== "sales" && kind !== "payments" && kind !== "expenses") throw new BadRequestException("kind must be sales, payments or expenses");
    const file = await this.reports.export(user.tenantId, kind, { from: from || undefined, to: to || undefined, branchId: branchId || undefined }).catch(rethrow);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${file.filename.replace(/[^a-zA-Z0-9._-]/g, "_")}"`);
    // The byte order mark makes Excel read Arabic names correctly.
    res.send(`﻿${file.body}`);
  }
}

/** Every business's totals for a period, largest sales first. For operators who may see sales. */
@Controller("merchant/admin/reports")
@OperatorArea()
export class ReportsAdminController {
  constructor(@Inject(ReportsService) private readonly reports: ReportsService) {}

  @Get("merchants")
  @Requires("sales.read")
  merchants(@Query("from") from?: string, @Query("to") to?: string) {
    return this.reports.allMerchants(from || undefined, to || undefined).catch(rethrow);
  }
}
