"use client";

import { formatLocale, money } from "@/lib/format";
import { exportUrl, type FinancialReport } from "@/lib/money";
import { Card, Line, type T } from "./parts";

/** The books in plain words: profit and loss, money in and out, VAT, who still owes, and the spreadsheets. */
export function Accounting({ r, t }: { r: FinancialReport; t: T }) {
  const m = (minor: number) => money(minor, r.currency);
  const x = r.totals;
  const refundsNet = x.refundedMinor - x.refundVatMinor;
  const expensesPaid = x.expensesMinor + r.vat.onExpensesMinor;
  const left = x.collectedMinor - x.refundedMinor - expensesPaid;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t("Profit and loss")} note={t("What the period earned, whether or not the money has come in yet.")}>
          <dl>
            <Line k={x.count === 1 ? t("1 sale") : t("{n} sales", { n: x.count })} v={m(x.salesMinor)} />
            {x.discountMinor ? <Line k={t("Discounts given (already taken off)")} v={m(x.discountMinor)} /> : null}
            {x.deliveryFeeMinor ? <Line k={t("Delivery fees (included)")} v={m(x.deliveryFeeMinor)} /> : null}
            <Line k={t("VAT in the sales")} v={`− ${m(x.vatMinor)}`} />
            <Line k={t("Sales without VAT")} v={m(x.netMinor)} />
            {x.refundedMinor ? <Line k={t("Money given back, without VAT")} v={`− ${m(refundsNet)}`} /> : null}
            <Line k={t("Expenses without VAT")} v={`− ${m(x.expensesMinor)}`} />
            <Line k={x.profitMinor < 0 ? t("Loss") : t("Profit")} v={m(Math.abs(x.profitMinor))} strong />
          </dl>
          <p className="mt-2 text-xs text-slate-500">
            {x.cancelled ? `${x.cancelled === 1 ? t("1 cancelled order or booking is not counted.") : t("{n} cancelled orders or bookings are not counted.", { n: x.cancelled })} ` : ""}
            {t("Profit is only as complete as the expenses you enter.")}
          </p>
        </Card>

        <Card title={t("Money in and out")} note={t("Counted on the day the money moved, so it differs from the profit.")}>
          <dl>
            <Line k={t("Money received from customers")} v={m(x.collectedMinor)} />
            <Line k={t("Money given back")} v={`− ${m(x.refundedMinor)}`} />
            <Line k={t("Expenses paid, with VAT")} v={`− ${m(expensesPaid)}`} />
            <Line k={left < 0 ? t("Went out more than came in") : t("Money left over")} v={m(Math.abs(left))} strong />
          </dl>
          <p className="mt-2 text-xs text-slate-500">{t("Still to come in from this period's sales: {amount}", { amount: m(x.unpaidMinor) })}</p>
        </Card>

        <Card title={t("VAT for the period")} note={t("A summary to check your return against, not a tax filing.")}>
          <dl>
            <Line k={t("Sales without VAT")} v={m(r.vat.taxableSalesMinor)} />
            <Line k={t("VAT charged on sales")} v={m(r.vat.onSalesMinor)} />
            {r.vat.onRefundsMinor ? <Line k={t("VAT in money given back")} v={`− ${m(r.vat.onRefundsMinor)}`} /> : null}
            <Line k={t("VAT paid on expenses")} v={`− ${m(r.vat.onExpensesMinor)}`} />
            {r.vat.dueMinor < 0 ? <Line k={t("VAT to get back")} v={m(-r.vat.dueMinor)} strong /> : <Line k={t("VAT to pay")} v={m(r.vat.dueMinor)} strong />}
          </dl>
        </Card>

        <Card title={t("Owed by customers")} note={t("The largest amounts not yet paid from this period's sales.")}>
          {r.unpaid.length === 0 ? (
            <p className="text-sm text-slate-400">{t("Everything sold in this period is paid.")}</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {r.unpaid.map((u) => (
                <li key={u.key} className="flex items-baseline justify-between gap-3 py-1.5">
                  <span className="min-w-0 truncate">
                    <bdi>{u.ref === "Pass" || u.ref === "Class" ? t(u.ref) : u.ref}</bdi>
                    {u.customerName ? (
                      <>
                        {" · "}
                        <bdi>{u.customerName}</bdi>
                      </>
                    ) : null}
                    <span className="text-xs text-slate-400">
                      {" · "}
                      <bdi>{new Intl.DateTimeFormat(formatLocale(), { day: "numeric", month: "short", year: "numeric", timeZone: r.timezone }).format(new Date(u.at))}</bdi>
                    </span>
                  </span>
                  <span dir="ltr" className="shrink-0 font-medium tabular-nums">
                    {m(u.dueMinor)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-500">{t("Download for your accountant:")}</span>
        {(["sales", "payments", "expenses"] as const).map((kind) => (
          <a key={kind} href={exportUrl(kind, r.from, r.to)} download className="rounded-md border border-slate-300 bg-white px-3 py-1.5 hover:border-slate-400">
            {t(kind === "sales" ? "Sales (CSV)" : kind === "payments" ? "Payments (CSV)" : "Expenses (CSV)")}
          </a>
        ))}
      </div>
    </div>
  );
}
