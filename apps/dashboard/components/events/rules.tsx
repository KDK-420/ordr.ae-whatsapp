"use client";

import { type FormEvent, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { type EventRules, getRules, roleLabel, type RulesView, saveRules } from "@/lib/events";
import { money } from "@/lib/format";
import { useT } from "@/lib/i18n";

const field = "rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand";
const card = "rounded-lg border border-slate-200 bg-white p-5";

/** A whole number between two limits, read from a number box; anything else becomes the lower limit. */
const whole = (value: string, min: number, max: number): number => Math.min(max, Math.max(min, Math.round(Number(value)) || min));

/**
 * The owner's rules for events: the advance that confirms a booking, the time kept around each
 * event, how the team is asked, and how many people each package needs.
 */
export function EventRulesForm() {
  const t = useT();
  const [view, setView] = useState<RulesView | null>(null);
  const [rules, setRules] = useState<EventRules | null>(null);
  const [newRole, setNewRole] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    getRules()
      .then((v) => {
        setView(v);
        setRules(v.rules);
      })
      .catch((err) => setMessage({ ok: false, text: err instanceof Error ? err.message : t("Could not load settings") }));
  }, [t]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!rules) return;
    setBusy(true);
    setMessage(null);
    try {
      const saved = await saveRules(rules);
      setRules(saved.rules);
      setMessage({ ok: true, text: t("Saved. New requests follow these rules; events already booked keep what they have.") });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof ApiError && err.status === 403 ? t("Only owners can change these settings.") : err instanceof Error ? err.message : t("Could not save") });
    } finally {
      setBusy(false);
    }
  }

  function addRole() {
    if (!rules) return;
    const id = newRole.trim().toLowerCase().replace(/\s+/g, "_");
    if (!id || rules.roles.includes(id)) return setNewRole("");
    setRules({ ...rules, roles: [...rules.roles, id] });
    setNewRole("");
  }
  function removeRole(role: string) {
    if (!rules || rules.roles.length <= 1) return;
    const staffing = Object.fromEntries(Object.entries(rules.staffing).map(([pkg, need]) => [pkg, Object.fromEntries(Object.entries(need).filter(([r]) => r !== role))]));
    setRules({ ...rules, roles: rules.roles.filter((r) => r !== role), staffing });
  }
  function setCount(pkg: string, role: string, count: number) {
    if (!rules) return;
    setRules({ ...rules, staffing: { ...rules.staffing, [pkg]: { ...(rules.staffing[pkg] ?? {}), [role]: count } } });
  }

  const hours = (minutes: number): string => (minutes % 60 === 0 ? String(minutes / 60) : (minutes / 60).toFixed(1));

  return (
    <div className="max-w-3xl">
      <h1 className="text-xl font-semibold">{t("Event rules")}</h1>
      <p className="mt-1 text-sm text-slate-600">{t("How a booking is confirmed, how much time is kept around each event, and who each package needs.")}</p>

      {rules && view ? (
        <form onSubmit={save} className="mt-5 space-y-5">
          <section className={card}>
            <h2 className="text-sm font-semibold">{t("Advance payment")}</h2>
            <label className="mt-3 block text-sm">
              {t("Part of the price paid in advance")}
              <span className="mt-1 flex items-center gap-2">
                <input type="number" min={0} max={100} required value={rules.depositPercent} onChange={(e) => setRules({ ...rules, depositPercent: whole(e.target.value, 0, 100) })} className={`${field} w-24`} dir="ltr" />
                <span>%</span>
              </span>
              <span className="mt-1 block text-xs text-slate-500">{t("The customer is told this amount when they ask for an event. You record the payment on the event, then confirm it. Use 0 for no advance.")}</span>
            </label>
          </section>

          <section className={card}>
            <h2 className="text-sm font-semibold">{t("Time around each event")}</h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <label className="block text-sm">
                {t("Setting up before (minutes)")}
                <input type="number" min={0} max={600} step={5} required value={rules.setupMinutes} onChange={(e) => setRules({ ...rules, setupMinutes: whole(e.target.value, 0, 600) })} className={`${field} mt-1 block w-28`} dir="ltr" />
              </label>
              <label className="block text-sm">
                {t("Packing up after (minutes)")}
                <input type="number" min={0} max={600} step={5} required value={rules.dismantleMinutes} onChange={(e) => setRules({ ...rules, dismantleMinutes: whole(e.target.value, 0, 600) })} className={`${field} mt-1 block w-28`} dir="ltr" />
              </label>
            </div>
            <p className="mt-2 text-xs text-slate-500">{t("The team is asked to arrive this long before the event starts, and a station is not offered to another event until both times have passed.")}</p>
          </section>

          <section className={card}>
            <h2 className="text-sm font-semibold">{t("Putting the team on events")}</h2>
            <fieldset className="mt-3 space-y-2 text-sm">
              <label className="flex items-start gap-2">
                <input type="radio" name="assign" checked={rules.assign === "owner"} onChange={() => setRules({ ...rules, assign: "owner" })} className="mt-1" />
                <span>
                  {t("I put people on each event")}
                  <span className="block text-xs text-slate-500">{t("Nobody is asked. Each person is told when you put them on an event, and gets a message the morning of the event.")}</span>
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input type="radio" name="assign" checked={rules.assign === "invite"} onChange={() => setRules({ ...rules, assign: "invite" })} className="mt-1" />
                <span>
                  {t("Ask the team on WhatsApp")}
                  <span className="block text-xs text-slate-500">{t("Free people are asked with Yes and No buttons, and the first to say yes get the places.")}</span>
                </span>
              </label>
            </fieldset>
            {rules.assign === "owner" ? (
              <label className="mt-4 block text-sm">
                {t("Morning message at (hour of the day)")}
                <input type="number" min={0} max={23} required value={rules.digestHour} onChange={(e) => setRules({ ...rules, digestHour: whole(e.target.value, 0, 23) })} className={`${field} mt-1 block w-24`} dir="ltr" />
                <span className="mt-1 block text-xs text-slate-500">{t("People working that day get their events at this hour, for example 7 for 07:00.")}</span>
              </label>
            ) : null}
          </section>

          <section className={card} hidden={rules.assign === "owner"}>
            <h2 className="text-sm font-semibold">{t("Asking the team")}</h2>
            <fieldset className="mt-3 space-y-2 text-sm">
              <label className="flex items-start gap-2">
                <input type="radio" name="allocateOn" checked={rules.allocateOn === "request"} onChange={() => setRules({ ...rules, allocateOn: "request" })} className="mt-1" />
                <span>
                  {t("As soon as a customer asks for an event")}
                  <span className="block text-xs text-slate-500">{t("You know early whether the team is free.")}</span>
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input type="radio" name="allocateOn" checked={rules.allocateOn === "confirmed"} onChange={() => setRules({ ...rules, allocateOn: "confirmed" })} className="mt-1" />
                <span>
                  {t("Only after you confirm the event")}
                  <span className="block text-xs text-slate-500">{t("The team hears only about events that are sure to happen.")}</span>
                </span>
              </label>
            </fieldset>
            <label className="mt-4 block text-sm">
              {t("Time to answer (minutes)")}
              <input type="number" min={5} max={10080} step={5} required value={rules.inviteExpiryMinutes} onChange={(e) => setRules({ ...rules, inviteExpiryMinutes: whole(e.target.value, 5, 10080) })} className={`${field} mt-1 block w-28`} dir="ltr" />
              <span className="mt-1 block text-xs text-slate-500">{t("After this the invitation closes and you are told on WhatsApp if places are still open.")}</span>
            </label>
          </section>

          <section className={card}>
            <h2 className="text-sm font-semibold">{t("Roles")}</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {rules.roles.map((role) => (
                <span key={role} className="flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-sm">
                  {t(roleLabel(role))}
                  {rules.roles.length > 1 ? (
                    <button type="button" onClick={() => removeRole(role)} aria-label={t("Remove {name}", { name: t(roleLabel(role)) })} className="text-slate-500 hover:text-red-600">
                      ×
                    </button>
                  ) : null}
                </span>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <input
                value={newRole}
                maxLength={40}
                onChange={(e) => setNewRole(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  addRole();
                }}
                placeholder={t("Another role, e.g. Photographer")}
                className={`${field} w-64 max-w-full`}
              />
              <button type="button" onClick={addRole} className="rounded-md border border-slate-300 px-3 py-2 text-sm hover:border-slate-400">
                {t("Add role")}
              </button>
            </div>
          </section>

          <section className={card}>
            <h2 className="text-sm font-semibold">{t("People each package needs")}</h2>
            <p className="mt-1 text-xs text-slate-500">{t("When a package is booked, this many people are asked for each role. You can change the numbers on a single event too.")}</p>
            {view.packages.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">{t("No packages yet. Add them under Catalog.")}</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-start text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="py-2 pe-3 text-start font-semibold">{t("Package")}</th>
                      {rules.roles.map((role) => (
                        <th key={role} className="px-2 py-2 text-start font-semibold">
                          {t(roleLabel(role))}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {view.packages.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 pe-3">
                          <div className="font-medium">
                            <bdi>{p.name}</bdi>
                          </div>
                          <div className="text-xs text-slate-500">
                            <span dir="ltr">{money(p.priceMinor, p.currency)}</span> · {t("{n} hours", { n: hours(p.durationMinutes) })}
                          </div>
                        </td>
                        {rules.roles.map((role) => (
                          <td key={role} className="px-2 py-2">
                            <input type="number" min={0} max={50} aria-label={`${p.name}: ${t(roleLabel(role))}`} value={rules.staffing[p.id]?.[role] ?? 0} onChange={(e) => setCount(p.id, role, whole(e.target.value, 0, 50))} className={`${field} w-16 px-2 py-1.5`} dir="ltr" />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {message ? <p className={`text-sm ${message.ok ? "text-green-700" : "text-red-600"}`}>{message.text}</p> : null}
          <button type="submit" disabled={busy} className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
            {busy ? t("Saving…") : t("Save")}
          </button>
        </form>
      ) : message ? (
        <p className="mt-4 text-sm text-red-600">{message.text}</p>
      ) : (
        <p className="mt-4 text-sm text-slate-500">{t("Loading…")}</p>
      )}
    </div>
  );
}
