import { formatMoney, localized } from "@ordr/domain";
import type { DynamicRow, MapActionRegistry } from "@ordr/flow-schema";
import { ClassError, type ClassService, type SessionView } from "../classes/class.service";
import { parseSessionKey } from "../classes/types";
import { formatWhen } from "../scheduling/format";
import { BookingError, type SchedulingService } from "../scheduling/scheduling.service";
import { COPY, statusLabel, t } from "./copy";

const WEEKDAYS: Record<string, string[]> = { en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], ar: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"] };
const NEW_PERSON = "new";
/** Ids in the combined "my bookings" list say what they point at: an appointment or a class place. */
const SEAT = "seat:";
const ORDER = "order:";

const C = {
  ages: { en: "ages {{range}}", ar: "الأعمار {{range}}" },
  perSession: { en: "{{price}} per session", ar: "{{price}} للحصة" },
  placesLeft: { en: "{{n}} places left", ar: "{{n}} أماكن متاحة" },
  onePlaceLeft: { en: "1 place left", ar: "مكان واحد متاح" },
  full: { en: "Full", ar: "مكتملة" },
  fullWaiting: { en: "Full · waiting list open", ar: "مكتملة · قائمة الانتظار متاحة" },
  someoneNew: { en: "Someone new", ar: "مشارك جديد" },
  addPerson: { en: "Add a participant", ar: "أضف مشاركاً" },
  bornIn: { en: "Born {{year}}", ar: "مواليد {{year}}" },
  booked: { en: "Booked! {{name}} has a place in {{class}} on *{{when}}*{{coach}}. {{payment}} We will remind you before the class.", ar: "تم الحجز! لدى {{name}} مكان في {{class}} في *{{when}}*{{coach}}. {{payment}} سنذكّرك قبل الحصة." },
  withCoach: { en: " with {{coach}}", ar: " مع {{coach}}" },
  fromPass: { en: "One session was taken from the pass; {{left}} left.", ar: "تم خصم حصة من الباقة؛ المتبقي {{left}}." },
  fromUnlimited: { en: "Covered by the unlimited pass.", ar: "مشمولة في الباقة غير المحدودة." },
  payAtVenue: { en: "{{price}} for the session, paid at the academy.", ar: "{{price}} للحصة، تُدفع في الأكاديمية." },
  waitlisted: { en: "{{name}} is on the waiting list for {{class}} on *{{when}}*. We will message you here as soon as a place frees up.", ar: "{{name}} في قائمة الانتظار لحصة {{class}} في *{{when}}*. سنراسلك هنا فور توفر مكان." },
  isFull: { en: "{{class}} on {{when}} is full. Would you like to join the waiting list?", ar: "حصة {{class}} في {{when}} مكتملة. هل تود الانضمام إلى قائمة الانتظار؟" },
  isFullNoList: { en: "{{class}} on {{when}} is full. Send \"menu\" to pick another session.", ar: "حصة {{class}} في {{when}} مكتملة. أرسل \"القائمة\" لاختيار حصة أخرى." },
  needsPass: { en: "A class pass is needed to book, and {{name}} has none with a session left. Send \"agent\" and our team will help you get one.", ar: "يلزم وجود باقة حصص للحجز، ولا توجد لدى {{name}} باقة بها حصص متبقية. أرسل \"موظف\" وسيساعدك فريقنا." },
  notEligible: { en: "Sorry, {{reason}}. Send \"menu\" to pick another class.", ar: "عذراً، هذه الحصة لفئة عمرية أخرى. أرسل \"القائمة\" لاختيار حصة أخرى." },
  duplicate: { en: "{{name}} already has a place in that session.", ar: "لدى {{name}} مكان في هذه الحصة بالفعل." },
  badPerson: { en: "That name or birth year does not look right. Send \"classes\" to start again.", ar: "الاسم أو سنة الميلاد غير صحيحة. أرسل \"حصص\" للبدء من جديد." },
  refused: { en: "That session cannot be booked any more. Send \"menu\" to pick another one.", ar: "لم يعد من الممكن حجز هذه الحصة. أرسل \"القائمة\" لاختيار حصة أخرى." },
  onWaitingList: { en: "Waiting list", ar: "قائمة الانتظار" },
  seatCancelled: { en: "The place on {{when}} has been cancelled.", ar: "تم إلغاء المكان في {{when}}." },
  seatCancelledReturned: { en: "The place on {{when}} has been cancelled and the session is back on the pass.", ar: "تم إلغاء المكان في {{when}} وأعيدت الحصة إلى الباقة." },
  seatCancelledLate: { en: "The place on {{when}} has been cancelled. It was too close to the class to return the session to the pass.", ar: "تم إلغاء المكان في {{when}}. كان الوقت قريباً جداً من الحصة لإعادتها إلى الباقة." },
};

const ageRange = (s: { minAge?: number; maxAge?: number }, language: string): string => {
  const range = s.minAge !== undefined && s.maxAge !== undefined ? `${s.minAge}-${s.maxAge}` : s.minAge !== undefined ? `${s.minAge}+` : s.maxAge !== undefined ? `≤${s.maxAge}` : "";
  return range ? t(C.ages, language, { range }) : "";
};

/**
 * Group classes for the guided menu: pick a class, a session and who it is for, then take a
 * place. The same rules as the assistant and the dashboard, because all three use ClassService.
 */
export function registerClassActions(registry: MapActionRegistry, classes: ClassService, scheduling?: SchedulingService): void {
  registry.register("classes.programs", async (_params, ctx): Promise<DynamicRow[]> => {
    const t0 = await classes.timetable(ctx.tenantId);
    const days = WEEKDAYS[ctx.language] ?? WEEKDAYS.en!;
    return t0.programs
      .filter((p) => p.isActive)
      .map((p) => {
        const slots = t0.schedules.filter((s) => s.isActive && s.offeringId === p.id).sort((a, b) => a.weekday - b.weekday);
        const when = [...new Set(slots.map((s) => days[s.weekday]))].join(", ");
        return { id: p.id, title: localized(p.name, ctx.language), description: [t(C.perSession, ctx.language, { price: formatMoney(p.priceMinor, p.currency) }), when, slots[0] ? ageRange(slots[0], ctx.language) : ""].filter(Boolean).join(" · ") };
      })
      .filter((row) => t0.schedules.some((s) => s.isActive && s.offeringId === row.id));
  });

  registry.register("classes.sessions", async (params, ctx): Promise<DynamicRow[]> => {
    const { timezone, policy } = await classes.timetable(ctx.tenantId);
    const sessions = await classes.bookable(ctx.tenantId, { offeringId: String(params.offeringId ?? "") });
    return sessions.slice(0, 10).map((s) => ({
      id: s.key,
      title: formatWhen(new Date(s.startAt), timezone, ctx.language),
      description: [s.coach ? localized(s.coach.name, ctx.language) : "", s.seatsLeft > 1 ? t(C.placesLeft, ctx.language, { n: s.seatsLeft }) : s.seatsLeft === 1 ? t(C.onePlaceLeft, ctx.language) : t(policy.waitlist ? C.fullWaiting : C.full, ctx.language), ageRange(s, ctx.language)].filter(Boolean).join(" · "),
    }));
  });

  registry.register("classes.participants", async (_params, ctx): Promise<DynamicRow[]> => {
    const people = ctx.customer.id ? await classes.participantsOf(ctx.tenantId, ctx.customer.id) : [];
    return [...people.map((p) => ({ id: p.id, title: p.name, description: p.birthYear ? t(C.bornIn, ctx.language, { year: p.birthYear }) : undefined })), { id: NEW_PERSON, title: t(C.someoneNew, ctx.language), description: t(C.addPerson, ctx.language) }];
  });

  registry.register("classes.book", async (params, ctx) => {
    if (!ctx.customer.id) throw new ClassError("unavailable", "customer id missing from action context");
    const lang = ctx.language;
    const key = parseSessionKey(String(params.sessionId ?? ""));
    if (!key) return { status: "refused", text: t(C.refused, lang) };
    const { timezone, policy } = await classes.timetable(ctx.tenantId);
    let participantId = String(params.participantId ?? "");
    let name = "";
    try {
      if (participantId === NEW_PERSON || !participantId) {
        const year = Number(params.birthYear);
        const added = await classes.addParticipant(ctx.tenantId, ctx.customer.id, { name: String(params.name ?? ""), birthYear: Number.isInteger(year) && year > 0 ? year : undefined });
        participantId = added.id;
        name = added.name;
      } else {
        name = (await classes.participantsOf(ctx.tenantId, ctx.customer.id)).find((p) => p.id === participantId)?.name ?? "";
      }
      const { booking, session, pass } = await classes.book({ tenantId: ctx.tenantId, scheduleId: key.scheduleId, date: key.date, participantId, customerId: ctx.customer.id, conversationId: ctx.conversationId, source: "whatsapp", joinWaitlist: params.waitlist === true || params.waitlist === "true" });
      const values = { name, class: localized(session.program.name, lang), when: formatWhen(new Date(session.startAt), timezone, lang) };
      if (booking.status === "waitlisted") return { status: "waitlisted", participantId, text: t(C.waitlisted, lang, values) };
      const payment = pass ? (pass.sessionsLeft === null ? t(C.fromUnlimited, lang) : t(C.fromPass, lang, { left: pass.sessionsLeft })) : t(C.payAtVenue, lang, { price: formatMoney(session.program.priceMinor, session.program.currency) });
      const coach = session.coach ? t(C.withCoach, lang, { coach: localized(session.coach.name, lang) }) : "";
      return { status: "booked", participantId, text: [t(C.booked, lang, { ...values, coach, payment }), ...(await classes.location(ctx.tenantId))].join("\n") };
    } catch (err) {
      if (!(err instanceof ClassError)) throw err;
      const session = await classes.session(ctx.tenantId, key.scheduleId, key.date).catch((): SessionView | null => null);
      const values = { name, class: session ? localized(session.program.name, lang) : "", when: session ? formatWhen(new Date(session.startAt), timezone, lang) : key.date };
      if (err.code === "full") return { status: policy.waitlist ? "full" : "refused", participantId, text: t(policy.waitlist ? C.isFull : C.isFullNoList, lang, values) };
      if (err.code === "needs_pass") return { status: "refused", participantId, text: t(C.needsPass, lang, values) };
      if (err.code === "not_eligible") return { status: "refused", participantId, text: t(C.notEligible, lang, { reason: err.message }) };
      if (err.code === "duplicate") return { status: "refused", participantId, text: t(C.duplicate, lang, values) };
      // Only adding the participant can be "invalid": the name or the birth year they typed.
      if (err.code === "invalid") return { status: "refused", participantId, text: t(C.badPerson, lang) };
      return { status: "refused", participantId, text: t(C.refused, lang) };
    }
  });

  /** Lessons with a coach and class places in one list, soonest first. */
  registry.register("classes.upcoming", async (_params, ctx) => {
    if (!ctx.customer.id) return { count: 0, rows: [], text: t(COPY.noUpcoming, ctx.language) };
    const { timezone } = await classes.timetable(ctx.tenantId);
    const rows: Array<DynamicRow & { at: string }> = [];
    for (const b of scheduling ? await scheduling.upcoming(ctx.tenantId, ctx.customer.id) : []) {
      const resource = b.resourceId ? await scheduling!.resource(ctx.tenantId, b.resourceId) : null;
      rows.push({ at: b.scheduledAt!, id: `${ORDER}${b.id}`, title: formatWhen(new Date(b.scheduledAt!), timezone, ctx.language), description: [b.items[0]?.title ?? "", resource ? localized(resource.name, ctx.language) : "", statusLabel(b.status, ctx.language)].filter(Boolean).join(" · ") });
    }
    for (const r of await classes.upcomingFor(ctx.tenantId, ctx.customer.id)) {
      rows.push({ at: r.booking.startAt, id: `${SEAT}${r.booking.id}`, title: formatWhen(new Date(r.booking.startAt), timezone, ctx.language), description: [r.participant?.name ?? "", r.session ? localized(r.session.program.name, ctx.language) : "", r.booking.status === "waitlisted" ? t(C.onWaitingList, ctx.language) : ""].filter(Boolean).join(" · ") });
    }
    rows.sort((a, b) => a.at.localeCompare(b.at));
    return { count: rows.length, rows: rows.map(({ at: _at, ...row }) => row), text: rows.length ? "" : t(COPY.noUpcoming, ctx.language) };
  });

  registry.register("classes.cancel", async (params, ctx) => {
    const id = String(params.id ?? "");
    if (!ctx.customer.id) return { cancelled: false, text: t(COPY.cannotCancel, ctx.language) };
    const { timezone } = await classes.timetable(ctx.tenantId);
    try {
      if (id.startsWith(SEAT)) {
        const { booking, sessionReturned, late } = await classes.cancel({ tenantId: ctx.tenantId, bookingId: id.slice(SEAT.length), customerId: ctx.customer.id });
        return { cancelled: true, text: t(sessionReturned ? C.seatCancelledReturned : late ? C.seatCancelledLate : C.seatCancelled, ctx.language, { when: formatWhen(new Date(booking.startAt), timezone, ctx.language) }) };
      }
      if (!scheduling) return { cancelled: false, text: t(COPY.cannotCancel, ctx.language) };
      const order = await scheduling.cancel(ctx.tenantId, ctx.customer.id, id.startsWith(ORDER) ? id.slice(ORDER.length) : id);
      return { cancelled: true, text: t(COPY.bookingCancelled, ctx.language, { when: formatWhen(new Date(order.scheduledAt!), timezone, ctx.language) }) };
    } catch (err) {
      if (err instanceof ClassError || err instanceof BookingError) return { cancelled: false, text: t(COPY.cannotCancel, ctx.language) };
      throw err;
    }
  });
}
