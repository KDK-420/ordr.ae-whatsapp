"use client";

import { money } from "@/lib/format";
import { type FinancialReport, METHOD_LABEL, type ReportGroup } from "@/lib/money";
import { BarList, DayChart, Donut, METHOD_COLOR } from "./chart";
import { Card, Line, type T, Tile } from "./parts";

/** Who a sale's place is with, in the business's own words. */
const RESOURCE_TITLE: Record<string, string> = { salon: "By staff member", sports: "By court", academy: "By coach", events: "By station" };

/** The period at a glance: four figures, the days, and where the money came from and went. */
export function Overview({ r, t }: { r: FinancialReport; t: T }) {
  const m = (minor: number) => money(minor, r.currency);
  const sales = (n: number) => (n === 1 ? t("1 sale") : t("{n} sales", { n }));
  const groups = (rows: ReportGroup[], translate = true) => rows.map((g) => ({ key: g.key, label: translate ? t(g.label) : g.label, value: m(g.salesMinor), amount: g.salesMinor, note: sales(g.count) }));
  const slices = (rows: ReportGroup[], translate = true) => rows.map((g) => ({ key: g.key, label: translate ? t(g.label) : g.label, amount: g.salesMinor }));
  const x = r.totals;
  const p = r.previous.totals;
  const none = t("Nothing in this period");
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile t={t} label={t("Sales")} value={m(x.salesMinor)} now={x.salesMinor} before={p.salesMinor} hint={sales(x.count)} />
        <Tile t={t} label={t("Money collected")} value={m(x.collectedMinor)} now={x.collectedMinor} before={p.collectedMinor} />
        <Tile t={t} label={t("Still unpaid")} value={m(x.unpaidMinor)} now={x.unpaidMinor} before={p.unpaidMinor} upIsGood={false} hint={t("Of this period's sales, what is owed today")} />
        <Tile t={t} label={t("Profit")} value={m(x.profitMinor)} now={x.profitMinor} before={p.profitMinor} hint={t("Sales without VAT, less refunds and expenses")} />
      </div>

      {r.byDay.length > 1 ? (
        <Card title={t("Sales and money collected by day")} note={t("A sale counts on the day it was ordered or booked, money on the day it was received.")}>
          <DayChart days={r.byDay} currency={r.currency} />
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={t("How customers paid")}>
          <Donut
            currency={r.currency}
            totalLabel={t("Collected")}
            empty={t("No payments recorded in this period")}
            slices={r.byMethod.map((g) => ({ key: g.method, label: t(METHOD_LABEL[g.method] ?? g.method), amount: g.amountMinor, color: METHOD_COLOR[g.method] }))}
          />
        </Card>
        <Card title={t("Where sales came from")}>
          <Donut currency={r.currency} totalLabel={t("Sales")} empty={none} slices={slices(r.bySource)} />
        </Card>
        <Card title={t("Expenses by type")}>
          <Donut currency={r.currency} totalLabel={t("Expenses")} empty={t("No expenses entered for this period.")} slices={slices(r.expensesByCategory)} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t("Top items")}>
          <BarList empty={none} rows={r.topItems.map((i) => ({ key: i.title, label: i.title, value: m(i.salesMinor), amount: i.salesMinor, note: `× ${i.quantity}` }))} />
        </Card>
        {r.byType.length > 1 ? (
          <Card title={t("What was sold")}>
            <BarList empty={none} rows={groups(r.byType)} />
          </Card>
        ) : null}
        {r.byBranch ? (
          <Card title={t("By branch")}>
            <BarList empty={none} rows={groups(r.byBranch, false)} />
          </Card>
        ) : null}
        {r.byFulfilment ? (
          <Card title={t("Delivery, pickup or dine-in")}>
            <BarList empty={none} rows={groups(r.byFulfilment)} />
          </Card>
        ) : null}
        {r.byResource ? (
          <Card title={t(RESOURCE_TITLE[r.blueprintId] ?? "By staff member or resource")}>
            <BarList empty={none} rows={groups(r.byResource, false)} />
          </Card>
        ) : null}
        {r.classes ? (
          <Card title={t("Classes")} note={t("Private lessons are counted with orders and bookings.")}>
            <dl className="mb-3">
              <Line k={r.classes.passCount === 1 ? t("1 pass sold") : t("{n} passes sold", { n: r.classes.passCount })} v={m(r.classes.passMinor)} />
              <Line k={r.classes.singleCount === 1 ? t("1 single class") : t("{n} single classes", { n: r.classes.singleCount })} v={m(r.classes.singleMinor)} />
            </dl>
            {r.classes.byProgram.length ? <BarList empty={none} rows={groups(r.classes.byProgram, false)} /> : null}
          </Card>
        ) : null}
        {r.stays ? (
          <Card title={t("Stays")}>
            <dl className="mb-3">
              <Line k={r.stays.nights === 1 ? t("1 night sold") : t("{n} nights sold", { n: r.stays.nights })} v={m(r.stays.salesMinor)} />
              <Line k={t("Average per night")} v={m(r.stays.averageNightMinor)} />
            </dl>
            <BarList empty={none} rows={groups(r.stays.byProperty, false)} />
          </Card>
        ) : null}
      </div>
    </div>
  );
}
