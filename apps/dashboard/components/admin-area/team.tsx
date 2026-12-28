"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { createOperator, listOperators, type Operator, OPERATOR_ROLES, type OperatorRole, resetOperatorPassword, resetOperatorTwoStep, ROLE_LABELS, ROLE_NOTES, updateOperator, when } from "@/lib/admin";
import { adminButton, adminInput, adminSelect, adminPrimary, Card, ErrorNote, Reveal, useOperator } from "./shell";

const message = (err: unknown) => (err instanceof Error ? err.message : "That did not work");

/** The people who may use the admin area, and what each of them may do. Owners only. */
export function TeamPage() {
  const { operator: me } = useOperator();
  const [rows, setRows] = useState<Operator[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<{ name: string; email: string; role: OperatorRole }>({ name: "", email: "", role: "support" });
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState<{ title: string; email: string; password: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      setRows((await listOperators()).operators);
    } catch (err) {
      setError(message(err));
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const run = async (work: () => Promise<unknown>) => {
    try {
      setError(null);
      await work();
    } catch (err) {
      setError(message(err));
    }
    await refresh();
  };

  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    await run(async () => {
      const made = await createOperator(form);
      setReveal({ title: `${made.operator.name} can now sign in`, email: made.operator.email, password: made.temporaryPassword });
      setAdding(false);
      setForm({ name: "", email: "", role: "support" });
    });
    setBusy(false);
  }

  return (
    <div className="max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Team</h1>
          <p className="mt-1 text-sm text-slate-600">Who may use the admin area. Everyone signs in with a password and a code from their phone.</p>
        </div>
        <button type="button" onClick={() => setAdding((v) => !v)} aria-expanded={adding} className={adminPrimary}>
          {adding ? "Close" : "Add a person"}
        </button>
      </div>
      <ErrorNote message={error} onClose={() => setError(null)} />
      {reveal ? <Reveal {...reveal} link={typeof window === "undefined" ? undefined : `${window.location.origin}/admin/login`} onClose={() => setReveal(null)} /> : null}

      {adding ? (
        <form onSubmit={add} className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-[1fr_1.3fr_auto_auto]">
          <input required aria-label="Name" placeholder="Name" maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={adminInput} />
          <input required type="email" aria-label="Email" placeholder="Work email" maxLength={200} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={adminInput} />
          <select aria-label="Role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as OperatorRole })} className={adminSelect}>
            {OPERATOR_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
          <button type="submit" disabled={busy} className={adminPrimary}>
            {busy ? "Adding…" : "Add"}
          </button>
          <p className="text-xs text-slate-500 sm:col-span-full">{ROLE_NOTES[form.role]} They get a temporary password from you, set two-step sign-in up at their first sign-in, and must then choose their own password.</p>
        </form>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2 text-start">Person</th>
              <th className="px-4 py-2 text-start">Role</th>
              <th className="px-4 py-2 text-start">Two-step</th>
              <th className="px-4 py-2 text-start">Last sign-in</th>
              <th className="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows?.map((o) => {
              const self = o.id === me.id;
              return (
                <tr key={o.id} className={o.isActive ? "" : "text-slate-400"}>
                  <td className="px-4 py-3">
                    <div className="font-medium">
                      {o.name}
                      {self ? <span className="ms-2 text-xs font-normal text-slate-500">you</span> : null}
                    </div>
                    <div className="text-xs text-slate-500">{o.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    {self || !o.isActive ? (
                      ROLE_LABELS[o.role]
                    ) : (
                      <select aria-label={`Role of ${o.name}`} value={o.role} onChange={(e) => run(() => updateOperator(o.id, { role: e.target.value as OperatorRole }))} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs">
                        {OPERATOR_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    )}
                    {o.isActive ? null : <span className="ms-2 text-xs">switched off</span>}
                  </td>
                  <td className="px-4 py-3 text-xs">{o.twoStep ? <span className="text-green-700">On</span> : <span className="text-amber-700">Not set up yet</span>}{o.mustChangePassword ? <div className="text-slate-500">temporary password</div> : null}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">{when(o.lastLoginAt)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-end text-xs">
                    {self ? null : (
                      <>
                        {o.isActive ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                window.confirm(`Reset the password of ${o.email}? They are signed out and must use the new one.`) &&
                                run(async () => {
                                  const r = await resetOperatorPassword(o.id);
                                  setReveal({ title: `New password for ${o.name}`, email: r.email, password: r.temporaryPassword });
                                })
                              }
                              className="me-3 underline underline-offset-2 hover:text-slate-900"
                            >
                              Reset password
                            </button>
                            {o.twoStep ? (
                              <button type="button" onClick={() => window.confirm(`Reset two-step sign-in for ${o.email}? Use this when they lost their phone. They set it up again at their next sign-in.`) && run(() => resetOperatorTwoStep(o.id))} className="me-3 underline underline-offset-2 hover:text-slate-900">
                                Reset two-step
                              </button>
                            ) : null}
                          </>
                        ) : null}
                        <button type="button" onClick={() => run(() => updateOperator(o.id, { isActive: !o.isActive }))} className={`underline underline-offset-2 ${o.isActive ? "text-red-700" : "text-slate-700"}`}>
                          {o.isActive ? "Switch off" : "Switch on"}
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Card title="What each role may do">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {OPERATOR_ROLES.map((r) => (
            <div key={r}>
              <dt className="font-medium">{ROLE_LABELS[r]}</dt>
              <dd className="text-slate-600">{ROLE_NOTES[r]}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-slate-500">There is always at least one active owner, and nobody can remove their own owner access.</p>
      </Card>
    </div>
  );
}
