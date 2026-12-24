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
  "Not found": { ar: "غير موجود", am: "አልተገኘም" },
};

/** The English text in `en`, its translation otherwise, and the English text when there is none. */
export function counterText(en: string, lang: CounterLang): string {
  if (lang === "en") return en;
  return TEXTS[en]?.[lang] ?? en;
}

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
