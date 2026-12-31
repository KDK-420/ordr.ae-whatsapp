import type { AfterSaleKind, TravelDetails, TravelQuote, TravelService } from "./types";

type Words = { en: string; ar: string };

const SERVICE: Record<TravelService, Words> = {
  flight: { en: "Flight", ar: "طيران" },
  hotel: { en: "Hotel", ar: "فندق" },
  holiday: { en: "Holiday", ar: "عطلة" },
  visa: { en: "Visa", ar: "تأشيرة" },
  activity: { en: "Activities", ar: "أنشطة" },
  transfer: { en: "Transfer", ar: "نقل" },
  insurance: { en: "Travel insurance", ar: "تأمين سفر" },
  cruise: { en: "Cruise", ar: "رحلة بحرية" },
  charter: { en: "Charter", ar: "طائرة خاصة" },
  group: { en: "Group or business travel", ar: "سفر مجموعات أو أعمال" },
  after_sale: { en: "Help with a booking", ar: "مساعدة في حجز" },
};

const HELP: Record<AfterSaleKind, Words> = {
  date_change: { en: "Date change", ar: "تغيير الموعد" },
  cancellation: { en: "Cancellation", ar: "إلغاء" },
  refund_status: { en: "Refund status", ar: "حالة الاسترداد" },
  name_correction: { en: "Name correction", ar: "تصحيح الاسم" },
  baggage: { en: "Baggage", ar: "الأمتعة" },
  seat_or_meal: { en: "Seat or meal", ar: "المقعد أو الوجبة" },
  check_in: { en: "Check-in", ar: "تسجيل الوصول" },
  ticket_or_invoice: { en: "Ticket or invoice", ar: "التذكرة أو الفاتورة" },
  schedule_change: { en: "Flight changed or cancelled by the airline", ar: "تغيير أو إلغاء من شركة الطيران" },
  special_assistance: { en: "Special assistance", ar: "مساعدة خاصة" },
  other: { en: "Booking question", ar: "استفسار عن حجز" },
};

const pick = (w: Words, lang: string): string => (lang === "ar" ? w.ar : w.en);

const day = (date: string, lang: string): string =>
  new Intl.DateTimeFormat(lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

/** One line that says what the request is: "Flight: Dubai → London, 12 Mar 2027 to 20 Mar 2027". */
export function travelTitle(d: TravelDetails, lang: string): string {
  const head = d.service === "after_sale" ? pick(HELP[d.help ?? "other"], lang) : pick(SERVICE[d.service], lang);
  const route = d.packageName ?? (d.from && d.to ? `${d.from} → ${d.to}` : (d.to ?? d.from));
  const dates = d.departOn ? (d.returnOn ? `${day(d.departOn, lang)} – ${day(d.returnOn, lang)}` : day(d.departOn, lang)) : undefined;
  const rest = [d.service === "after_sale" && d.bookingReference ? d.bookingReference : route, dates].filter(Boolean).join(lang === "ar" ? "، " : ", ");
  return rest ? `${head}: ${rest}` : head;
}

/** "2 adults, 1 child, 1 infant" */
export function travellers(d: TravelDetails, lang: string): string {
  const parts: string[] = [];
  const add = (n: number | undefined, one: string, many: string, ar: string) => {
    if (n) parts.push(lang === "ar" ? `${ar}: ${n}` : `${n} ${n === 1 ? one : many}`);
  };
  add(d.adults, "adult", "adults", "بالغون");
  add(d.children, "child", "children", "أطفال");
  add(d.infants, "infant", "infants", "رضّع");
  return parts.join(lang === "ar" ? "، " : ", ");
}

/** The quotation as the traveller receives it. */
export function quoteMessage(number: number, title: string, quote: TravelQuote, total: string, lang: string): string {
  return lang === "ar"
    ? `عرض السعر لطلبك *#${number}*\n${title}\n\n${quote.summary}\n\nالإجمالي: *${total}*\nالسعر سارٍ حتى ${day(quote.validUntil, lang)}، حسب التوفر.\n\nهل يناسبك العرض؟ أرسل "موافق" للمتابعة، أو أخبرنا بما تود تغييره.`
    : `Your quote for request *#${number}*\n${title}\n\n${quote.summary}\n\nTotal: *${total}*\nValid until ${day(quote.validUntil, lang)}, subject to availability.\n\nHappy with it? Reply "accept" to go ahead, or tell us what to change.`;
}
