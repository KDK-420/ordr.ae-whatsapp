/**
 * The counter screen's own words, as the shop's server sends them. Taken from the shop's
 * `site/lib/i18n.php`, so a reply reads exactly as it does today. The screen picks the language
 * with its `veg420lang` cookie; `am` is Amharic, for the staff who read it.
 */
export type CounterLang = "en" | "ar" | "am";

export const COUNTER_LANGS: CounterLang[] = ["en", "ar", "am"];

export const isCounterLang = (v: unknown): v is CounterLang => typeof v === "string" && (COUNTER_LANGS as string[]).includes(v);

/** Keyed by the English text, which is what the code passes around. */
const TEXTS: Record<string, { ar: string; am: string }> = {
  "Wrong PIN.": { ar: "رقم سري خاطئ.", am: "የተሳሳተ PIN።" },
  "Wrong password.": { ar: "كلمة المرور غير صحيحة.", am: "የተሳሳተ የይለፍ ቃል።" },
  "Too many wrong tries. Wait 15 minutes and try again.": {
    ar: "محاولات خاطئة كثيرة. انتظر ١٥ دقيقة ثم حاول مرة أخرى.",
    am: "ብዙ የተሳሳቱ ሙከራዎች። 15 ደቂቃ ቆይተው እንደገና ይሞክሩ።",
  },
  "This form expired. Go back, reload the page and try again.": {
    ar: "انتهت صلاحية النموذج. ارجع وأعد تحميل الصفحة وحاول مرة أخرى.",
    am: "ቅጹ ጊዜው አልፎበታል። ይመለሱ፣ ገጹን እንደገና ይጫኑ እና ይሞክሩ።",
  },
  "Sign in": { ar: "تسجيل الدخول", am: "ግባ" },
  "The basket is empty.": { ar: "السلة فارغة.", am: "ቅርጫቱ ባዶ ነው።" },
  "Choose how the customer pays.": { ar: "اختر طريقة دفع الزبون.", am: "ደንበኛው እንዴት እንደሚከፍል ይምረጡ።" },
  "A line in the basket is not valid. Remove it and add it again.": {
    ar: "سطر في السلة غير صحيح. احذفه وأضفه مرة أخرى.",
    am: "በቅርጫቱ ውስጥ ያለ መስመር ትክክል አይደለም። አስወግደው እንደገና ይጨምሩ።",
  },
  "A product in the basket has no price. Set its price in the admin first.": {
    ar: "منتج في السلة بدون سعر. حدّد سعره في لوحة الإدارة أولاً.",
    am: "በቅርጫቱ ውስጥ ያለ ምርት ዋጋ የለውም። መጀመሪያ በአስተዳደሩ ዋጋ ያስቀምጡ።",
  },
  "A line price does not match the product price. Scan it again.": {
    ar: "سعر سطر لا يطابق سعر المنتج. امسحه مرة أخرى.",
    am: "የመስመሩ ዋጋ ከምርቱ ዋጋ ጋር አይመሳሰልም። እንደገና ይቃኙ።",
  },
  "The cash received is less than the total.": { ar: "المبلغ المستلم أقل من الإجمالي.", am: "የተቀበሉት ገንዘብ ከጠቅላላው ያነሰ ነው።" },
  "The discount is more than the total.": { ar: "الخصم أكبر من المجموع.", am: "ቅናሹ ከድምሩ ይበልጣል።" },
  "Type the Talabat order number.": { ar: "اكتب رقم طلب طلبات.", am: "የታላባት ትዕዛዝ ቁጥር ይጻፉ።" },
  "The Talabat total is too far from the basket total. Check it.": {
    ar: "إجمالي طلبات بعيد جداً عن إجمالي السلة. تأكد منه.",
    am: "የታላባት ድምር ከቅርጫቱ ድምር በጣም ይለያል። ያረጋግጡ።",
  },
  // The only one that carries a number: the limit, written without trailing zeros.
  "Staff can give up to %s%% discount. Ask the owner.": {
    ar: "يمكن للموظف إعطاء خصم حتى %s%%. اسأل المالك.",
    am: "ሰራተኛ እስከ %s%% ቅናሽ መስጠት ይችላል። ባለቤቱን ጠይቅ።",
  },
  "Not found": { ar: "غير موجود", am: "አልተገኘም" },
  "Not found: %s": { ar: "غير موجود: %s", am: "አልተገኘም፦ %s" },
};

/**
 * The English text in `en`, its translation otherwise, and the English text when there is none.
 * `args` fill the %s places, as the shop's own `tr()` does; %% is a literal per cent sign.
 */
export function counterText(en: string, lang: CounterLang, ...args: Array<string | number>): string {
  const template = lang === "en" ? en : (TEXTS[en]?.[lang] ?? en);
  let i = 0;
  return template.replace(/%%|%s/g, (m) => (m === "%%" ? "%" : String(args[i++] ?? "")));
}

/** A number as the shop prints it in a message: no trailing zeros, so 10.0 reads as "10". */
export const plainNumber = (value: number): string => String(Number(value.toFixed(2)));

/** The counter's six groups, in the order the screen shows them. */
export const COUNTER_GROUPS = [
  { id: "fruit", en: "Fruits", ar: "فواكه", am: "ፍራፍሬዎች" },
  { id: "veg", en: "Vegetables", ar: "خضروات", am: "አትክልቶች" },
  { id: "leaves", en: "Leaves & herbs", ar: "ورقيات", am: "ቅጠላ ቅጠሎች" },
  { id: "plates", en: "Plates, baskets & cut fruit", ar: "أطباق وسلال ومقطّعات", am: "ሳህኖች፣ ቅርጫቶች እና የተቆራረጡ ፍራፍሬዎች" },
  { id: "juice", en: "Juices", ar: "عصائر", am: "ጭማቂዎች" },
  { id: "more", en: "Others", ar: "أخرى", am: "ሌሎች" },
] as const;

export const COUNTER_GROUP_IDS: string[] = COUNTER_GROUPS.map((g) => g.id);

/** The group a product falls in when its category names none. */
export const DEFAULT_GROUP = "more";

export function groupNames(lang: CounterLang): Array<{ id: string; name: string }> {
  return COUNTER_GROUPS.map((g) => ({ id: g.id, name: g[lang] }));
}

/** The units a counter product can be sold in. */
export const COUNTER_UNITS = ["kg", "pcs", "box", "plate", "bag"] as const;
export type CounterUnit = (typeof COUNTER_UNITS)[number];

const UNIT_NAMES: Record<CounterLang, Record<CounterUnit, string>> = {
  en: { kg: "kg", pcs: "piece", box: "box", plate: "plate", bag: "bag" },
  ar: { kg: "كغ", pcs: "حبة", box: "صندوق", plate: "صحن", bag: "كيس" },
  am: { kg: "ኪሎ", pcs: "ቁጥር", box: "ሳጥን", plate: "ሳህን", bag: "ከረጢት" },
};

export const unitNames = (lang: CounterLang): Record<string, string> => ({ ...UNIT_NAMES[lang] });

/** A product's unit, mapped onto the five the screen knows. Anything else is a piece. */
export function counterUnit(unit: string | undefined, soldBy: string | undefined): CounterUnit {
  const u = (unit ?? "").trim().toLowerCase();
  if ((COUNTER_UNITS as readonly string[]).includes(u)) return u as CounterUnit;
  if (u === "kilogram" || u === "kilo" || u === "kgs") return "kg";
  if (u === "piece" || u === "pc" || u === "each") return "pcs";
  // Nothing recognisable: the scale decides a weighed product, everything else is counted.
  return soldBy === "weight" ? "kg" : "pcs";
}
