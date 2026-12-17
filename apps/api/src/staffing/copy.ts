import { formatDay, formatTime } from "../scheduling/format";
import { localDateKey } from "@ordr/domain";
import { roleLabel } from "./rules";

type L = "en" | "ar";
const lang = (language: string | undefined): L => (language === "ar" ? "ar" : "en");

/** What a team member needs to know about an event, ready to print. */
export interface EventBrief {
  number: number;
  packageTitle: string;
  emirate: string;
  venue: string;
  /** When the team reports, when service starts and ends. */
  reportAt: Date;
  serviceAt: Date;
  serviceEnd: Date;
  tz: string;
}

export const dayOf = (b: EventBrief, language?: string): string => formatDay(localDateKey(b.serviceAt, b.tz), b.tz, lang(language));
export const placeOf = (b: EventBrief): string => [b.venue, b.emirate].filter(Boolean).join(", ");
const time = (at: Date, b: EventBrief, language?: string) => formatTime(at, b.tz, lang(language));

/** "Report 17:00 · Service 18:00 to 23:00" */
export function timesLine(b: EventBrief, language?: string): string {
  return lang(language) === "ar" ? `الحضور ${time(b.reportAt, b, "ar")} · الخدمة من ${time(b.serviceAt, b, "ar")} إلى ${time(b.serviceEnd, b, "ar")}` : `Report ${time(b.reportAt, b)} · Service ${time(b.serviceAt, b)} to ${time(b.serviceEnd, b)}`;
}

export const STAFF_COPY = {
  invite(b: EventBrief, role: string, language?: string): string {
    const l = lang(language);
    const lines = [l === "ar" ? `مناسبة جديدة #${b.number}` : `New event #${b.number}`, `${dayOf(b, l)} · ${placeOf(b)}`, timesLine(b, l), `${b.packageTitle} · ${roleLabel(role, l)}`, "", l === "ar" ? `هل يمكنك العمل؟ اضغط على زر، أو أرسل "نعم ${b.number}" أو "لا ${b.number}".` : `Can you work it? Tap a button, or reply "YES ${b.number}" or "NO ${b.number}".`];
    return lines.join("\n");
  },
  yesButton: (language?: string) => (lang(language) === "ar" ? "نعم، أقبل" : "Yes, accept"),
  noButton: (language?: string) => (lang(language) === "ar" ? "لا، أعتذر" : "No, decline"),
  accepted(b: EventBrief, language?: string): string {
    return lang(language) === "ar"
      ? `تم تأكيدك للمهمة #${b.number} يوم ${dayOf(b, "ar")}. ${timesLine(b, "ar")}. المكان: ${placeOf(b)}. سنذكّرك قبلها بيوم.`
      : `You are confirmed for #${b.number} on ${dayOf(b)}. ${timesLine(b)}. Place: ${placeOf(b)}. We will remind you the day before.`;
  },
  /** The owner has put this person on an event; nobody is asked. */
  assigned(b: EventBrief, role: string, language?: string): string {
    const l = lang(language);
    return l === "ar"
      ? `تمت إضافتك إلى المناسبة #${b.number} يوم ${dayOf(b, "ar")} بصفة ${roleLabel(role, "ar")}. ${timesLine(b, "ar")}. المكان: ${placeOf(b)}. ستصلك رسالة صباح يوم المناسبة، ويمكنك رؤية جدولك بعد تسجيل الدخول.`
      : `You have been put on event #${b.number} on ${dayOf(b)} as ${roleLabel(role).toLowerCase()}. ${timesLine(b)}. Place: ${placeOf(b)}. You will get a message the morning of the event, and your roster is on your dashboard.`;
  },
  /** The morning message: what a person works today. One line per event, so it also fits a template value. */
  digestLine(b: EventBrief, role: string, language?: string): string {
    const l = lang(language);
    return l === "ar" ? `#${b.number} ${b.packageTitle}، ${timesLine(b, "ar")}، ${placeOf(b)} (${roleLabel(role, "ar")})` : `#${b.number} ${b.packageTitle}, ${timesLine(b)}, ${placeOf(b)} (${roleLabel(role)})`;
  },
  digest(name: string, lines: string[], language?: string): string {
    const first = name.split(" ")[0] ?? name;
    return lang(language) === "ar" ? [`صباح الخير ${first}. مناسباتك اليوم:`, ...lines.map((x) => `• ${x}`)].join("\n") : [`Good morning ${first}. Your events today:`, ...lines.map((x) => `• ${x}`)].join("\n");
  },
  alreadyOn: (b: EventBrief, language?: string) => (lang(language) === "ar" ? `أنت مؤكد بالفعل للمهمة #${b.number}.` : `You are already confirmed for #${b.number}.`),
  full: (b: EventBrief, language?: string) => (lang(language) === "ar" ? `شكراً لك، لكن المهمة #${b.number} اكتملت للتو بشخص آخر.` : `Thank you, but #${b.number} has just been filled by someone else.`),
  conflict: (b: EventBrief, language?: string) => (lang(language) === "ar" ? `لديك مهمة أخرى في الوقت نفسه، لذلك لم نتمكن من إضافتك إلى المهمة #${b.number}.` : `You already have another event at that time, so we could not add you to #${b.number}.`),
  gone: (language?: string) => (lang(language) === "ar" ? "هذه الدعوة لم تعد مفتوحة." : "This invitation is no longer open."),
  declined: (b: EventBrief, language?: string) => (lang(language) === "ar" ? `تم التسجيل، لست ضمن المهمة #${b.number}. شكراً لإبلاغنا.` : `Noted, you are not on #${b.number}. Thank you for letting us know.`),
  unknownNumber: (n: number, language?: string) => (lang(language) === "ar" ? `لا توجد لديك دعوة مفتوحة بالرقم ${n}.` : `You have no open invitation with the number ${n}.`),
  whichOne(numbers: number[], language?: string): string {
    const list = numbers.map((n) => `#${n}`).join(lang(language) === "ar" ? "، " : ", ");
    return lang(language) === "ar" ? `لديك أكثر من دعوة مفتوحة (${list}). يرجى الرد بـ "نعم" أو "لا" مع الرقم، مثل: نعم ${numbers[0]}.` : `You have more than one open invitation (${list}). Please reply YES or NO with the number, for example: YES ${numbers[0]}.`;
  },
  cancelled: (b: EventBrief, language?: string) => (lang(language) === "ar" ? `تم إلغاء المناسبة #${b.number} يوم ${dayOf(b, "ar")}. لم تعد مطلوباً لها.` : `Event #${b.number} on ${dayOf(b)} has been cancelled. You are no longer needed for it.`),
  takenOff: (b: EventBrief, language?: string) => (lang(language) === "ar" ? `تم إعفاؤك من المناسبة #${b.number} يوم ${dayOf(b, "ar")}.` : `You have been taken off event #${b.number} on ${dayOf(b)}.`),
  moved: (b: EventBrief, language?: string) => (lang(language) === "ar" ? `تغيّر موعد المناسبة #${b.number} إلى ${dayOf(b, "ar")}. ${timesLine(b, "ar")}. إذا لم يعد الموعد يناسبك أرسل "لا ${b.number}".` : `Event #${b.number} has moved to ${dayOf(b)}. ${timesLine(b)}. If you can no longer make it, reply "NO ${b.number}".`),
  movedAway: (b: EventBrief, language?: string) => (lang(language) === "ar" ? `تغيّر موعد المناسبة #${b.number} إلى ${dayOf(b, "ar")} وأنت غير متاح في ذلك الوقت، لذلك لم تعد ضمنها.` : `Event #${b.number} has moved to ${dayOf(b)} and you are not free then, so you are no longer on it.`),
  reminder: (b: EventBrief, language?: string) => (lang(language) === "ar" ? `تذكير: المناسبة #${b.number} يوم ${dayOf(b, "ar")}. ${timesLine(b, "ar")}. المكان: ${placeOf(b)}.` : `Reminder: event #${b.number} on ${dayOf(b)}. ${timesLine(b)}. Place: ${placeOf(b)}.`),
};

const YES = ["yes", "y", "ok", "okay", "accept", "نعم", "موافق", "أقبل", "اقبل", "ايوه", "أيوه"];
const NO = ["no", "n", "decline", "لا", "أرفض", "ارفض", "أعتذر", "اعتذر"];

/**
 * A team member's typed answer: "YES", "no 42", "نعم #42". Only a message that is nothing but the
 * answer counts, so "no problem, can I book for Friday?" still reaches the assistant.
 */
export function parseReply(text: string): { yes: boolean; number?: number } | null {
  const m = /^([\p{L}]+)\s*#?\s*(\d{1,7})?[.!]?$/u.exec(text.trim().toLowerCase());
  if (!m) return null;
  const yes = YES.includes(m[1]!);
  if (!yes && !NO.includes(m[1]!)) return null;
  return { yes, ...(m[2] ? { number: Number(m[2]) } : {}) };
}
