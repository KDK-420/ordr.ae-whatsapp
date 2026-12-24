/**
 * What a visitor sees on a demo shop. These are shops KDK420 built itself to show a business
 * owner what theirs could look like: they carry the owner's name and their products, so without
 * saying otherwise they would read as the real thing. The notice says otherwise, on every public
 * page, in both languages at once — a visitor who reads only one of them still learns it.
 */

const TEXT = {
  en: "Concept / demo by KDK420 — not the official site",
  ar: "تصور / عرض توضيحي من KDK420 — ليس الموقع الرسمي",
};

/** KDK420's own contact details, since a demo has no owner to send anyone to. */
const CONTACT = {
  email: "contact@kdk420.ae",
  whatsapp: "+971 50 11 22 420",
  whatsappDigits: "971501122420",
  site: "https://kdk420.ae",
};

/**
 * The notice itself, across the top of the page. It is not dismissible and does not depend on
 * JavaScript: a notice a visitor can lose is not a notice.
 */
export function DemoBanner({ language = "en" }: { language?: string }) {
  const first = language === "ar" ? TEXT.ar : TEXT.en;
  const second = language === "ar" ? TEXT.en : TEXT.ar;
  return (
    <div
      role="note"
      className="w-full bg-amber-400 px-4 py-2 text-center text-[13px] font-semibold leading-snug text-amber-950"
      data-demo-banner
    >
      {/* Each sentence keeps its own line on a narrow screen. Flowed together they wrap mid-
          sentence and the two languages meet in the middle of a line, which reads as one
          garbled sentence rather than as the same notice said twice. */}
      <span className="block sm:inline">{first}</span>
      <span className="mx-2 hidden opacity-50 sm:inline">·</span>
      <span className="block sm:inline" dir={language === "ar" ? "ltr" : "rtl"}>
        {second}
      </span>
    </div>
  );
}

/**
 * The line every KDK420 product carries, plus the way to reach us, for the owner this demo was
 * built for. A real merchant's footer carries their own details, never ours, so this is only ever
 * rendered on a demo.
 */
export function DemoFooterLine({ language = "en" }: { language?: string }) {
  const ar = language === "ar";
  return (
    <div className="border-t border-black/10 px-4 py-4 text-center text-xs leading-relaxed" data-demo-footer>
      <p>
        {ar ? "من منتجات " : "A "}
        <a href={CONTACT.site} className="underline underline-offset-2">
          KDK420
        </a>
        {ar ? " · صُنع في الإمارات 🇦🇪" : " product · Made in the UAE 🇦🇪"}
      </p>
      <p className="mt-1 opacity-80">
        <a href={`mailto:${CONTACT.email}`} className="underline underline-offset-2">
          {CONTACT.email}
        </a>
        <span className="mx-2 opacity-50">·</span>
        <a href={`https://wa.me/${CONTACT.whatsappDigits}`} className="underline underline-offset-2" dir="ltr">
          {CONTACT.whatsapp}
        </a>
      </p>
    </div>
  );
}
