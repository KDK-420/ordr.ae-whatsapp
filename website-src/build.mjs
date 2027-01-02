// Generates every page, sitemap and robots.txt into website/. Run after editing home.mjs or pages.mjs
// and commit the output: `node website-src/build.mjs`.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { home } from "./home.mjs";
import { ICONS } from "./icons.mjs";
import { libraryLinks, libraryPages, libraryText } from "./library/index.mjs";
import { campaignBody } from "./campaign.mjs";
import { campaigns } from "./campaigns.mjs";
import { landingBody } from "./landing.mjs";
import { pages as corePages } from "./pages.mjs";

// The product pages plus the library: city pages, guides, blog posts and their hubs.
const pages = [...corePages, ...libraryPages, ...campaigns];

const HOSTS = { main: "https://ordr.ae", pos: "https://pos.ordr.ae", booking: "https://booking.ordr.ae", sales: "https://sales.ordr.ae", distributors: "https://distributors.ordr.ae" };
const SITE = HOSTS.main;
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "website");
const UPDATED = "2026-11-06";
// A live demo restaurant, linked from the restaurant suite pages. It is hidden from search engines.
const STORE_DEMO = "https://daybreak.ordr.ae";
// Visitor analytics are off until an id is set here. gaId is a Google Analytics 4 measurement id
// ("G-XXXXXXXXXX"): with it set, every page loads the Google tag (which sets cookies) and the scripts in
// assets/ report demo clicks, enquiries and the landing pages' events to it. plausibleDomain does the same
// for Plausible (no cookies). Either, both or neither can be set. The tag below is the snippet Google
// Analytics gives for the "ordr.ae" property (KDK420 account, stream "ordr.ae website").
const ANALYTICS = { gaId: "G-32E8H51RR4", plausibleDomain: "" };
if (ANALYTICS.gaId && !/^G-[A-Z0-9]{6,}$/.test(ANALYTICS.gaId)) throw new Error(`ANALYTICS.gaId is not a GA4 measurement id: ${ANALYTICS.gaId}`);
const BROWSER_DEMO = "https://app.ordr.ae/chat/demo-salon";
// Where "Book a demo" goes, on every page: the team's WhatsApp, not the demo bot's number in UI.whatsapp.
const DEMO_REQUEST = {
  en: "https://wa.me/971501122420?text=Hi%2C%20I%27d%20like%20a%20demo%20of%20ordr%20for%20my%20business.",
  ar: "https://wa.me/971501122420?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7%D9%8B%D8%8C%20%D8%A3%D9%88%D8%AF%20%D8%AD%D8%AC%D8%B2%20%D8%B9%D8%B1%D8%B6%20%D8%AA%D8%AC%D8%B1%D9%8A%D8%A8%D9%8A%20%D9%85%D9%86%20ordr%20%D9%84%D8%B9%D9%85%D9%84%D9%8A.",
};
// "Contact us" on every page: the team's WhatsApp and email, never the demo bot.
const CONTACT = {
  phone: "+971 50 11 22 420",
  email: "hello@ordr.ae",
  wa: {
    en: `https://wa.me/971501122420?text=${encodeURIComponent("Hi, I'd like a preview of ordr for my business.")}`,
    ar: `https://wa.me/971501122420?text=${encodeURIComponent("مرحباً، أود الحصول على عرض أولي من ordr لنشاطي.")}`,
  },
  mail: {
    en: `mailto:hello@ordr.ae?subject=${encodeURIComponent("A preview of ordr for my business")}`,
    ar: `mailto:hello@ordr.ae?subject=${encodeURIComponent("عرض أولي من ordr لنشاطي")}`,
  },
};
// Live demos a page can link to. All three are made-up businesses.
const DEMOS = {
  store: { href: STORE_DEMO, en: "A restaurant's ordering site", ar: "موقع طلبات لمطعم" },
  coffee: { href: "https://daybreak-coffee.ordr.ae", en: "A coffee shop's ordering site", ar: "موقع طلبات لمقهى" },
  chat: { href: BROWSER_DEMO, en: "Chat with a salon's booking assistant", ar: "تحدث مع مساعد حجوزات لصالون" },
};
const FONTS = {
  en: "https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap",
  ar: "https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap",
};

const UI = {
  en: {
    dir: "ltr", locale: "en_AE", whatsapp: "https://wa.me/971509397420?text=Hi", next: "→", out: "↗", back: "‹",
    home: "Home", nav: "Primary", openNav: "Open navigation", products: "Products", howItWorks: "How it works", industries: "Industries", questions: "Questions",
    otherLang: "العربية", otherLangCode: "ar", bookDemo: "Book a demo", browser: "Try it in your browser",
    note: "Arabic and English. Nothing for your customers to install.", messagePlaceholder: "Message...", online: "online · AI assistant",
    faqLabel: "Frequently asked", faqTitle: "Questions?<br>We have answers.", faqIntro: "Straight answers about how this works in practice.",
    related: "Keep reading", relatedTitle: "More from ordr.", detail: "In detail", closing: "Your next customer is already on WhatsApp.", closingSub: "Give them a better way to reach your business.",
    posName: "ordr POS", bookingName: "ordr Booking", smallBusiness: "Small business", enterprise: "Enterprise services", alsoFor: "Also for:", allIndustries: "See all industries", more: "More",
    liveStore: "See a live store", learnMore: "Learn more", modules: "Modules", screenshot: "Screenshot",
    privacy: "Privacy", signIn: "Sign in", copyright: "© 2026 ordr.ae, by <a href='https://kdk420.ae' target='_blank' rel='noopener'>Kdk420 General Trading LLC</a>, Dubai", tagline: "Built to make business feel effortless.",
    brand: "The AI house for business: orders, bookings and sales, handled by AI on WhatsApp.", crumbs: "Breadcrumb", exampleChat: "Example WhatsApp conversation", homeLabel: "ordr home",
    contactTitle: "Talk to us", contactLine: "Contact us for a preview within 48 hours. Go live within days, not weeks.", waChat: "Chat with us on WhatsApp", demoTitle: "See a live demo",
  },
  ar: {
    dir: "rtl", locale: "ar_AE", whatsapp: "https://wa.me/971509397420?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7", next: "←", out: "↖", back: "›",
    home: "الرئيسية", nav: "القائمة الرئيسية", openNav: "فتح القائمة", products: "المنتجات", howItWorks: "كيف يعمل", industries: "القطاعات", questions: "الأسئلة",
    otherLang: "English", otherLangCode: "en", bookDemo: "احجز عرضاً تجريبياً", browser: "جرّبه من المتصفح",
    note: "بالعربية والإنجليزية. لا يحتاج عملاؤك إلى تثبيت أي شيء.", messagePlaceholder: "اكتب رسالة...", online: "متصل · مساعد ذكي",
    faqLabel: "الأسئلة الشائعة", faqTitle: "لديك أسئلة؟<br>لدينا الإجابات.", faqIntro: "إجابات مباشرة عن طريقة عمله على أرض الواقع.",
    related: "تابع القراءة", relatedTitle: "المزيد من ordr.", detail: "بالتفصيل", closing: "عميلك القادم موجود على واتساب بالفعل.", closingSub: "امنحه طريقة أفضل للوصول إلى عملك.",
    posName: "ordr POS", bookingName: "ordr Booking", smallBusiness: "الأعمال الصغيرة", enterprise: "خدمات المؤسسات", alsoFor: "ويناسب أيضاً:", allIndustries: "جميع القطاعات", more: "المزيد",
    liveStore: "شاهد متجراً حياً", learnMore: "اعرف المزيد", modules: "الوحدات", screenshot: "لقطة شاشة",
    privacy: "الخصوصية", signIn: "تسجيل الدخول", copyright: "© 2026 ordr.ae، من شركة <a href='https://kdk420.ae' target='_blank' rel='noopener'>Kdk420 General Trading LLC</a>، دبي", tagline: "صُمم ليجعل إدارة عملك أسهل.",
    brand: "بيت الذكاء الاصطناعي للأعمال: طلبات وحجوزات ومبيعات يتولاها الذكاء الاصطناعي عبر واتساب.", crumbs: "مسار التنقل", exampleChat: "مثال على محادثة واتساب", homeLabel: "الصفحة الرئيسية لـ ordr",
    contactTitle: "تحدث معنا", contactLine: "تواصل معنا لتحصل على عرض أولي خلال 48 ساعة، وابدأ العمل خلال أيام لا أسابيع.", waChat: "راسلنا عبر واتساب", demoTitle: "شاهد عرضاً حياً",
  },
};

const PAGE_ICON = {
  "whatsapp-chatbot": "connect", "guides/whatsapp-business-api-uae": "spark", industries: "grid",
  "whatsapp-ordering-system": "pos", "restaurant-whatsapp-ordering": "restaurant", "grocery-whatsapp-ordering": "grocery", "sell-on-whatsapp": "shop",
  "restaurant-pos-system": "till", "kitchen-display-system": "kitchen", "restaurant-inventory": "stock", "online-ordering-system": "web", "coffee-shop-pos": "coffee",
  "whatsapp-booking-system": "booking", "salon-booking-software": "salon", "padel-court-booking-system": "padel", "hotel-whatsapp-booking": "resort", "travel-agency-whatsapp-chatbot": "travel",
  "sales-desk": "sales",
};

const bySlug = new Map();
for (const p of pages) {
  if (bySlug.has(p.slug)) throw new Error(`two pages share the slug ${p.slug}`);
  bySlug.set(p.slug, p);
}
const byId = (slug) => {
  const p = bySlug.get(slug);
  if (!p) throw new Error(`unknown page: ${slug}`);
  return p;
};
const iconOf = (slug) => ICONS[PAGE_ICON[slug] ?? byId(slug).icon ?? "spark"];
// The WhatsApp number and the email, as links. The number always reads left to right.
// The enquiry form at the end of every page (the script is at the end of assets/site.js). On a phone it writes
// the answers into a WhatsApp message to the team's number and the visitor presses send. On a computer, where
// WhatsApp may not be installed, it posts them to the app (ENQUIRY_API), which forwards the enquiry to the team
// by email and stores nothing. If that fails, or without JavaScript, it opens the WhatsApp chat.
const ENQUIRY_API = "https://api.ordr.ae/v1/website/enquiries";
const FORM = {
  en: {
    title: "Or send us your details", line: "Tell us about your business and we will contact you. On a phone, this opens WhatsApp with your message ready to send.",
    intro: "Hi, I'd like a preview of ordr for my business.", name: "Your name", company: "Business name", phone: "WhatsApp or phone number", email: "Email", type: "Type of business", city: "City",
    message: "What would you like the assistant to do?", optional: "optional", choose: "Choose…", other: "Other", send: "Send on WhatsApp", sendForm: "Send", sending: "Sending…", page: "Page",
    done: "WhatsApp should now be open with your message. Press send there and we will reply. If nothing opened, write to us on <span dir=\"ltr\">+971 50 11 22 420</span>.",
    sent: "Thank you. We have your details and will contact you.",
    failed: "We could not send the form just now, so WhatsApp should open with your message instead. You can also email <a href=\"mailto:hello@ordr.ae\">hello@ordr.ae</a>.",
    wait: "You have sent this a few times already. Please wait a few minutes, or message us on WhatsApp.",
    types: ["Supermarket, grocery or minimart", "Restaurant, café or cloud kitchen", "Catering or events", "Shop or online store", "Salon, spa, courts or other bookings", "Hotel or resort", "Travel agency", "Academy or classes", "Clinic or medical centre", "Trading or distribution (sales team)", "Logistics, industrial or oilfield supply", "Real estate", "Facilities management or cleaning", "Business setup or consultancy"],
  },
  ar: {
    title: "أو أرسل لنا بياناتك", line: "أخبرنا عن نشاطك وسنتواصل معك. وعلى الهاتف يفتح واتساب برسالة جاهزة للإرسال.",
    intro: "مرحباً، أود الحصول على عرض أولي من ordr لنشاطي.", name: "اسمك", company: "اسم النشاط", phone: "رقم واتساب أو الهاتف", email: "البريد الإلكتروني", type: "نوع النشاط", city: "المدينة",
    message: "ما الذي تريد أن يفعله المساعد؟", optional: "اختياري", choose: "اختر…", other: "أخرى", send: "أرسل عبر واتساب", sendForm: "أرسل", sending: "جارٍ الإرسال…", page: "الصفحة",
    done: "يُفترض أن واتساب مفتوح الآن وفيه رسالتك. اضغط إرسال هناك وسنرد عليك. وإن لم يُفتح شيء فراسلنا على الرقم <span dir=\"ltr\">+971 50 11 22 420</span>.",
    sent: "شكراً لك. وصلتنا بياناتك وسنتواصل معك.",
    failed: "تعذر إرسال النموذج الآن، لذا سيفتح واتساب برسالتك بدلاً منه. ويمكنك أيضاً مراسلتنا على <a href=\"mailto:hello@ordr.ae\" dir=\"ltr\">hello@ordr.ae</a>.",
    wait: "أرسلت هذا النموذج عدة مرات. انتظر بضع دقائق من فضلك، أو راسلنا عبر واتساب.",
    types: ["سوبرماركت أو بقالة أو ميني ماركت", "مطعم أو مقهى أو مطبخ سحابي", "تموين أو فعاليات", "متجر أو متجر إلكتروني", "صالون أو سبا أو ملاعب أو حجوزات أخرى", "فندق أو منتجع", "وكالة سفر", "أكاديمية أو حصص", "عيادة أو مركز طبي", "تجارة أو توزيع (فريق مبيعات)", "شحن أو توريد صناعي أو نفطي", "عقارات", "إدارة مرافق أو تنظيف", "تأسيس شركات أو استشارات"],
  },
};
// A page can bring its own words for the form (`form` in its copy): the title, the line under it, the opening
// line of the message, the kinds of business and the last question.
function enquiryForm(lang, own = {}) {
  const f = { ...FORM[lang], ...own };
  const field = (key, label, control, wide) => `<label class="enquiry-field${wide ? " wide" : ""}" data-key="${key}"><span>${label}</span>${control}</label>`;
  const select = (name, options) => `<select name="${name}" required><option value="">${f.choose}</option>${[...options, f.other].map((o) => `<option>${o}</option>`).join("")}</select>`;
  const optional = (label) => `${label} <em>(${f.optional})</em>`;
  const note = (name, text) => `<p class="enquiry-done" data-note="${name}" role="status" hidden>${text}</p>`;
  return `<form class="enquiry" id="enquiry" action="https://wa.me/971501122420" method="get" target="_blank" data-api="${ENQUIRY_API}" data-lang="${lang}" data-intro="${attr(f.intro)}" data-page="${attr(f.page)}" data-send="${attr(f.sendForm)}" data-sending="${attr(f.sending)}"><input type="hidden" name="text" value="${attr(f.intro)}"><h3>${f.title}</h3><p>${f.line}</p><div class="enquiry-grid">${field("name", f.name, `<input name="name" autocomplete="name" dir="auto" required maxlength="80">`)}${field("company", f.company, `<input name="company" autocomplete="organization" dir="auto" required maxlength="100">`)}${field("phone", f.phone, `<input name="phone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" required maxlength="24" pattern="[0-9+ ()\\-]{7,24}" placeholder="+971 5X XXX XXXX">`)}${field("email", optional(f.email), `<input name="email" type="email" autocomplete="email" dir="ltr" maxlength="120">`)}${field("businessType", f.type, select("type", f.types))}${field("city", f.city, select("city", libraryLinks.cities.map((slug) => byId(slug).label[lang])))}${field("message", optional(f.message), `<textarea name="message" rows="3" dir="auto" maxlength="600"></textarea>`, true)}</div><label class="enquiry-trap" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label><button class="contact-wa enquiry-send" type="submit">${ICONS.connect}<span>${f.send}</span></button>${note("whatsapp", f.done)}${note("sent", f.sent)}${note("failed", f.failed)}${note("wait", f.wait)}</form>`;
}
const contactLinks = (lang) => `<a class="contact-wa" href="${CONTACT.wa[lang]}" target="_blank" rel="noopener">${ICONS.connect}<span dir="ltr">${CONTACT.phone}</span></a><a class="contact-mail" href="${CONTACT.mail[lang]}">${ICONS.mail}<span dir="ltr">${CONTACT.email}</span></a>`;
// The path of a page on its own host, and its full address.
const localPath = (p, lang) => `${lang === "ar" ? "/ar" : ""}${p.path}`;
const urlOf = (slug, lang) => { const p = byId(slug); return HOSTS[p.host] + localPath(p, lang); };
const homeOf = (lang) => `${SITE}${lang === "ar" ? "/ar/" : "/"}`;
const links = (text, lang) => text.replace(/\{\{([^}]+)\}\}/g, (_, slug) => urlOf(slug, lang));
const plain = (html) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
const text = (s) => s.replace(/&(?!amp;)/g, "&amp;");
// Changes whenever the file does, so returning visitors never pair new pages with old styles.
const asset = (file) => `/assets/${file}?v=${createHash("sha256").update(readFileSync(join(OUT, "assets", file))).digest("hex").slice(0, 8)}`;

// A product screenshot in a browser-style frame. Width and height are set so the page does not jump while it loads.
const SHOT_SIZE = { "store-phone": [780, 1600] };
function shot(name, alt, { eager = false } = {}) {
  const [w, h] = SHOT_SIZE[name] ?? [1600, 1000];
  const phone = name === "store-phone";
  return `<figure class="shot${phone ? " shot-phone" : ""}">${phone ? "" : `<div class="shot-bar" aria-hidden="true"><i></i><i></i><i></i></div>`}<img src="${asset(`shots/${name}.webp`)}" width="${w}" height="${h}" alt="${attr(alt)}"${eager ? ` fetchpriority="high"` : ` loading="lazy"`} decoding="async"></figure>`;
}

// The review screen of ordr for Distributors as a drawing, since the product has no screenshots yet: the order
// as it arrived on one side, the draft on the other. The caption under it says that it is a drawing.
function draftMock(d) {
  const rows = d.rows.map(([code, name, qty, unit, ok]) => `<tr${ok ? "" : ` class="flag"`}><td dir="ltr">${code}</td><td>${name}</td><td dir="ltr">${qty}</td><td>${unit}</td><td><span class="draft-state">${ok ? d.matched : d.check}</span></td></tr>`).join("");
  return `<div class="draft-wrap"><figure class="shot draft-mock" role="img" aria-label="${attr(d.alt)}"><div class="shot-bar" aria-hidden="true"><i></i><i></i><i></i></div><div class="draft-panes"><div class="draft-source"><p class="draft-label">${d.sourceLabel}</p><div class="draft-message">${d.message.map((line) => `<span dir="auto">${text(line)}</span>`).join("")}</div></div><div class="draft-order"><p class="draft-label">${d.draftLabel}</p><table><thead><tr>${d.head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table><div class="draft-actions"><span class="draft-approve">${d.approve}</span><span>${d.ask}</span></div></div></div></figure><p class="draft-caption">${d.caption}</p></div>`;
}

// A short list drawn the same way, for the feature rows of a product without screenshots. A cell is a text or
// [text, kind] for a chip; `cols` is the grid of one row. The caption says that it is a drawing.
function listMock(d) {
  const cell = (c) => (Array.isArray(c) ? `<span class="mock-chip mock-${c[1]}">${text(c[0])}</span>` : `<span>${text(c)}</span>`);
  const rows = d.rows.map((r) => `<div class="mock-row" style="grid-template-columns:${d.cols}">${r.map(cell).join("")}</div>`).join("");
  return `<div class="draft-wrap"><figure class="shot draft-mock list-mock" role="img" aria-label="${attr(d.alt)}"><div class="shot-bar" aria-hidden="true"><i></i><i></i><i></i></div><div class="mock-body"><p class="draft-label">${d.label}</p>${rows}${d.foot ? `<p class="mock-foot">${d.foot}</p>` : ""}</div></figure><p class="draft-caption">${d.caption}</p></div>`;
}

function clock(start, minutes) {
  const [h, m] = start.split(":").map(Number);
  const total = (h * 60 + m + minutes) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function document_({ lang, title, description, url, en, ar, ogTitle, ogDescription, ogType, graph, body, landing = false, script = "landing.js", noindex = false }) {
  const ui = UI[lang];
  return `<!doctype html>
<html lang="${lang}" dir="${ui.dir}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${title}</title>
  <meta name="description" content="${attr(description)}">
  <meta name="theme-color" content="#1d222c">
${noindex ? `  <meta name="robots" content="noindex,follow">
` : ""}  <link rel="canonical" href="${url}">
  <link rel="alternate" hreflang="en" href="${en}">
  <link rel="alternate" hreflang="ar" href="${ar}">
  <link rel="alternate" hreflang="x-default" href="${en}">
  <meta property="og:title" content="${attr(ogTitle)}">
  <meta property="og:description" content="${attr(ogDescription)}">
  <meta property="og:type" content="${ogType}">
  <meta property="og:url" content="${url}">
  <meta property="og:site_name" content="ordr.ae">
  <meta property="og:locale" content="${ui.locale}">
  <meta property="og:image" content="${SITE}/assets/og.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
${landing ? `  <link rel="preload" href="/assets/landing/inter.woff2" as="font" type="font/woff2" crossorigin>${lang === "ar" ? `
  <link rel="preload" href="/assets/landing/arabic.woff2" as="font" type="font/woff2" crossorigin>` : ""}
  <link rel="stylesheet" href="${asset("landing/landing.css")}">` : `  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="preload" as="style" href="${FONTS[lang]}" onload="this.onload=null;this.rel='stylesheet'">
  <noscript><link rel="stylesheet" href="${FONTS[lang]}"></noscript>
  <link rel="stylesheet" href="${asset("styles.css")}">`}
  <script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph })}</script>${ANALYTICS.gaId ? `
  <script async src="https://www.googletagmanager.com/gtm.js?id=${ANALYTICS.gaId}"></script>
  <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("js",new Date());</script>` : ""}${ANALYTICS.plausibleDomain ? `
  <script defer data-domain="${ANALYTICS.plausibleDomain}" src="https://plausible.io/js/script.js"></script>` : ""}
</head>
<body>
${body}
${landing ? `  <script src="${asset(`landing/${script}`)}" defer></script>` : `  <a class="wa-float" href="${CONTACT.wa[lang]}" target="_blank" rel="noopener" aria-label="${ui.waChat}">${ICONS.connect}<span>${ui.waChat}</span></a>
  <script src="${asset("site.js")}" defer></script>`}
</body>
</html>
`;
}

// `base` is empty on the home page, where the section links stay on the page.
function topbar(lang, { base, logoHref, otherHref }) {
  const ui = UI[lang];
  const other = ui.otherLangCode;
  const item = (slug) => `<a href="${urlOf(slug, lang)}">${byId(slug).label[lang]}</a>`;
  // The products in their two groups: ready-made tools for small businesses, and services set up for larger companies.
  const productLinks = `<span class="nav-group">${ui.smallBusiness}</span>${["whatsapp-ordering-system", "whatsapp-booking-system"].map(item).join("")}<span class="nav-group">${ui.enterprise}</span>${["sales-desk", "distributors"].map(item).join("")}`;
  const industryLinks = ["travel-agency-whatsapp-chatbot", "restaurant-whatsapp-ordering", "coffee-shop-pos", "grocery-whatsapp-ordering", "sell-on-whatsapp", "salon-booking-software", "padel-court-booking-system", "hotel-whatsapp-booking", "industries"].map(item).join("");
  return `<header class="topbar"><a class="logo" href="${logoHref}" aria-label="${ui.homeLabel}">ordr<b>.ae</b></a><nav class="mainnav" aria-label="${ui.nav}"><div class="nav-drop"><a href="${base}#products">${ui.products} ⌄</a><div class="nav-menu"><div>${productLinks}</div></div></div><div class="nav-drop"><a href="${base}#industries">${ui.industries} ⌄</a><div class="nav-menu"><div>${industryLinks}</div></div></div><a href="${base}#how">${ui.howItWorks}</a><a href="${urlOf("guides", lang)}">${byId("guides").label[lang]}</a><a href="${base}#faq">${ui.questions}</a></nav><div class="nav-right"><a class="lang" href="${otherHref}" lang="${other}" hreflang="${other}">${ui.otherLang}</a><a class="signin-link" href="https://app.ordr.ae/login">${ui.signIn}</a><a class="outline-link demo-link" href="${DEMO_REQUEST[lang]}" target="_blank" rel="noopener">${ui.bookDemo} ${ui.out}</a><button class="mobile-toggle" id="menuBtn" type="button" aria-label="${ui.openNav}" aria-expanded="false">☰</button></div><nav class="mobile-panel" id="mobilePanel" aria-label="${ui.nav}">${productLinks}<a href="${urlOf("industries", lang)}">${ui.industries}</a><a href="${base}#how">${ui.howItWorks}</a><a href="${urlOf("guides", lang)}">${byId("guides").label[lang]}</a><a href="${urlOf("blog", lang)}">${byId("blog").label[lang]}</a><a href="${base}#faq">${ui.questions}</a><a href="${DEMO_REQUEST[lang]}" target="_blank" rel="noopener">${ui.bookDemo}</a><a href="https://app.ordr.ae/login">${ui.signIn}</a><a href="${otherHref}" lang="${other}" hreflang="${other}">${ui.otherLang}</a></nav></header>`;
}

function phone(lang, { attrs, avatar, name, back, area, form }) {
  const ui = UI[lang];
  return `<div class="device-zone"><div class="phone" ${attrs}><div class="phone-screen"><div class="island"></div><div class="statusbar" dir="ltr"><span>9:41</span><span>▰ ▰ ▰ ◕ 100%</span></div><div class="chat-header">${back}${avatar}<div>${name}<div class="contact-state">${ui.online}</div></div><span class="more-dot">⋮</span></div>${area}${form}<div class="home-line"></div></div></div></div>`;
}

function staticPhone(chat, lang) {
  const ui = UI[lang];
  const lines = chat.lines.map(([me, line], i) =>
    `<div class="bubble bubble-static ${me ? "user" : "bot"}"><span>${text(line).replace(/\n/g, "<br>")}</span><time>${clock(chat.at, i)}${me ? " ✓✓" : ""}</time></div>`).join("");
  return phone(lang, {
    attrs: `role="img" aria-label="${ui.exampleChat}"`,
    back: `<span class="back" aria-hidden="true">${ui.back}</span>`,
    avatar: `<div class="avatar" aria-hidden="true">${text(chat.name.charAt(0))}</div>`,
    name: `<div class="contact-name">${text(chat.name)}</div>`,
    area: `<div class="chat-area">${lines}</div>`,
    form: `<div class="chat-form" aria-hidden="true"><span class="fake-input">${ui.messagePlaceholder}</span><span class="send">➤</span></div>`,
  });
}

function endCta(lang, c = {}) {
  const ui = UI[lang];
  return `<section class="end-cta" id="get-started"><div class="shell"><div class="cta-panel"><div><h2>${c.closing ?? ui.closing}</h2><p>${c.closingSub ?? ui.closingSub}</p><p class="cta-contact">${c.talk?.line ?? ui.contactLine}</p><div class="contact-links">${contactLinks(lang)}</div></div>${c.cta ? `<a class="button-primary" href="#enquiry">${c.cta} <span>${ui.next}</span></a>` : `<a class="button-primary" href="${DEMO_REQUEST[lang]}" target="_blank" rel="noopener">${ui.bookDemo} <span>${ui.out}</span></a>`}</div></div></section>`;
}

function footer(lang) {
  const ui = UI[lang];
  const list = (slugs) => slugs.map((slug) => `<a href="${urlOf(slug, lang)}">${byId(slug).label[lang]}</a>`).join("");
  return `<footer><div class="shell"><div class="footer-layout"><div class="footer-brand"><a class="logo" href="${homeOf(lang)}" aria-label="${ui.homeLabel}">ordr<b>.ae</b></a><p>${ui.brand}</p></div><div class="footer-col"><h4>${ui.posName}</h4>${list(["whatsapp-ordering-system", "restaurant-pos-system", "kitchen-display-system", "restaurant-inventory", "online-ordering-system", "restaurant-whatsapp-ordering", "coffee-shop-pos", "grocery-whatsapp-ordering", "sell-on-whatsapp"])}</div><div class="footer-col"><h4>${ui.bookingName}</h4>${list(["whatsapp-booking-system", "salon-booking-software", "padel-court-booking-system", "hotel-whatsapp-booking", "travel-agency-whatsapp-chatbot"])}</div><div class="footer-col"><h4>${ui.enterprise}</h4>${list(["sales-desk", "distributors", "guides/sales-quotation-discount-approval-rules", "blog/field-sales-leads-lost-visiting-cards"])}</div><div class="footer-col"><h4>${ui.more}</h4>${list(["industries", "whatsapp-chatbot", "whatsapp-automation", "guides", "blog", "uae"])}<a href="https://app.ordr.ae/privacy">${ui.privacy}</a><a href="https://app.ordr.ae/login">${ui.signIn}</a><a href="${CONTACT.wa[lang]}" target="_blank" rel="noopener" dir="ltr">${CONTACT.phone}</a><a href="mailto:hello@ordr.ae" dir="ltr">hello@ordr.ae</a></div></div><div class="footer-cities"><span>${byId("uae").label[lang]}</span>${list(libraryLinks.cities)}</div><div class="copyright"><span>${ui.copyright}</span><span>${ui.tagline}</span></div></div></footer>`;
}

const faqItems = (items, lang) => items.map(([q, a], i) =>
  `<details class="faq-item" name="faq"${i === 0 ? " open" : ""}><summary class="faq-q">${q} <span aria-hidden="true"></span></summary><div class="faq-a">${links(a, lang)}</div></details>`).join("");

function homePage(lang) {
  const ui = UI[lang];
  const t = home[lang];
  const pos = t.products.pos;
  const booking = t.products.booking;
  const posUrl = urlOf("whatsapp-ordering-system", lang);
  const bookingUrl = urlOf("whatsapp-booking-system", lang);
  const sales = t.products.sales;
  const salesUrl = urlOf("sales-desk", lang);
  const dist = t.products.dist;
  const distUrl = urlOf("distributors", lang);
  const times = ["10:00", "11:30", "14:00", "15:30", "17:00"];
  const groupHead = (id, tag, g) => `<div class="group-head" id="${id}"><span class="group-tag">${tag}</span><h3>${g.h3}</h3><p>${g.p}</p></div>`;
  const small = t.products.small;
  const enterprise = t.products.enterprise;
  const learn = libraryText[lang];
  const graph = [
    { "@type": "Organization", "@id": `${SITE}/#org`, name: "ordr.ae", alternateName: ["ordr", "اوردر", "ordr POS", "ordr Booking", "ordr Sales Desk", "ordr for Distributors"], legalName: "Kdk420 General Trading LLC", url: SITE, logo: `${SITE}/assets/og.png`, email: "hello@ordr.ae", areaServed: "AE" },
    { "@type": "WebSite", "@id": `${SITE}/#site`, url: `${SITE}/`, name: "ordr.ae", inLanguage: ["en", "ar"], publisher: { "@id": `${SITE}/#org` } },
  ];
  const phoneBlock = phone(lang, {
    attrs: `role="group" aria-label="${t.phoneLabel}"`,
    back: `<button class="back" id="resetChat" type="button" aria-label="${t.restart}">${ui.back}</button>`,
    avatar: `<div class="avatar" id="chatAvatar">G</div>`,
    name: `<div class="contact-name" id="chatName">Glow Salon</div>`,
    area: `<div class="chat-area" id="chatArea" role="log" aria-live="polite"></div>`,
    form: `<form class="chat-form" id="chatForm"><label class="sr-only" for="chatInput">${t.messageLabel}</label><input id="chatInput" placeholder="${t.messagePlaceholder}" autocomplete="off"><button class="send" type="submit" aria-label="${t.send}">➤</button></form>`,
  });
  const feature = (href, icon, name, line) => `<a class="feature-trigger" href="${href}"><span class="feature-icon">${ICONS[icon]}</span><div><h3>${name}</h3><p>${line}</p></div><span class="feature-arrow">${ui.next}</span></a>`;
  const body = `<section class="hero" id="home"><div class="shell">${topbar(lang, { base: "", logoHref: "#home", otherHref: homeOf(ui.otherLangCode) })}<div class="stage"><div class="hero-copy"><div class="eyebrow">${t.eyebrow}</div><h1>${t.h1}</h1><p>${t.lead}</p><div class="cta-row"><a class="button-primary" href="${DEMO_REQUEST[lang]}" target="_blank" rel="noopener">${ui.bookDemo} <span>${ui.next}</span></a><button class="watch" id="watchDemo" type="button"><span class="watch-icon">▶</span> <span>${t.watch}</span></button></div></div>${phoneBlock}<div class="feature-stack">${feature(posUrl, "pos", ui.posName, t.pos)}${feature(bookingUrl, "booking", ui.bookingName, t.booking)}</div></div><div class="industry-rail"><span>${t.rail}</span>${t.railItems.map(([key, label], i) => `<button type="button" data-industry="${key}"${i === 0 ? ' class="active"' : ""}>${label}</button>`).join("")}<a href="#industries" aria-label="${t.railMore}">${ui.next}</a></div></div></section>
<main>
<section class="stats" aria-label="${t.statsLabel}"><div class="shell stats-row">${t.stats.map(([a, b]) => `<div class="stat"><strong>${a}</strong><p>${b}</p></div>`).join("")}</div></section>
<section class="section process" id="how"><div class="shell process-grid"><div><p class="section-label">${t.how.label}</p><h2>${t.how.h2}</h2><p class="section-intro">${t.how.intro}</p></div><div class="steps">${t.how.steps.map(([num, h, p], i) => `<article class="step"><span class="step-num">${num}</span>${ICONS[["connect", "spark", "checklist"][i]]}<h3>${h}</h3><p>${p}</p></article>`).join("")}</div></div></section>
<section class="section products-section" id="products"><div class="shell"><div class="section-header"><div><p class="section-label">${t.products.label}</p><h2>${t.products.h2}</h2></div><p class="section-intro">${t.products.intro}</p></div><div class="product-group">${groupHead("small-business", ui.smallBusiness, small)}<div class="product-grid"><article class="product-card"><div class="card-copy"><span class="pill">${text(pos.pill)}</span><h3>${ui.posName}</h3><p>${pos.p}</p><a class="product-link" href="${posUrl}">${pos.link} ${ui.out}</a></div><div class="product-visual pos" aria-hidden="true"><div class="visual-menu"><div class="vm-head"><span>${pos.menu}</span><span>☰</span></div>${pos.items.map(([name, sub, price], i) => `<div class="menu-row"><span class="food-icon">0${i + 1}</span><span><b>${name}</b><small>${sub}</small></span><span>${price}</span></div>`).join("")}</div><div class="order-note">${pos.note}</div></div></article><article class="product-card"><div class="card-copy"><span class="pill">${text(booking.pill)}</span><h3>${ui.bookingName}</h3><p>${booking.p}</p><a class="product-link" href="${bookingUrl}">${booking.link} ${ui.out}</a></div><div class="product-visual" aria-hidden="true"><div class="calendar-card"><div class="calendar-top"><b>${booking.title}</b><span>${booking.month}</span></div><div class="calendar-grid">${booking.days.map((d) => `<div>${d}</div>`).join("")}${times.map((x, i) => `<div${i === 2 ? ' class="sel"' : ""}>${x}</div>`).join("")}${times.map((x) => `<div>${x}</div>`).join("")}</div></div><div class="booking-chip">${booking.note}</div></div></article></div><p class="group-also"><span>${ui.alsoFor}</span>${small.also.map(([slug, label]) => `<a href="${urlOf(slug, lang)}">${label}</a>`).join("")}</p></div><div class="product-group">${groupHead("enterprise", ui.enterprise, enterprise)}<div class="product-grid"><article class="product-card product-wide"><div class="card-copy"><span class="pill">${text(sales.pill)}</span><h3>ordr Sales Desk</h3><p>${sales.p}</p><a class="product-link" href="${salesUrl}">${sales.link} ${ui.out}</a></div><div class="product-visual sales" aria-hidden="true"><div class="quote-card"><div class="quote-top"><b dir="ltr">QT-0031</b><span>${sales.customer}</span></div><div class="quote-row"><span><b>${sales.line[0]}</b><small>${sales.line[1]}</small></span><span>${sales.line[2]}</span></div><div class="quote-row"><span>${sales.total[0]}</span><b>${sales.total[1]}</b></div><div class="quote-reason">${sales.reason}</div><div class="quote-actions"><span class="qa-yes">${sales.approve}</span><span class="qa-no">${sales.reject}</span></div></div><div class="booking-chip">${sales.note}</div></div></article><article class="product-card product-wide product-flip"><div class="card-copy"><span class="pill">${text(dist.pill)}</span><h3>${dist.name}</h3><p>${dist.p}</p><a class="product-link" href="${distUrl}">${dist.link} ${ui.out}</a></div><div class="product-visual sales" aria-hidden="true"><div class="quote-card"><div class="quote-top"><b>${dist.title}</b><span>${dist.customer}</span></div>${dist.rows.map(([name, qty]) => `<div class="quote-row"><span><b>${name}</b><small>${qty}</small></span><span class="draft-state">${dist.matched}</span></div>`).join("")}<div class="quote-reason">${dist.reason}</div><div class="quote-actions"><span class="qa-yes">${dist.approve}</span><span class="qa-ask">${dist.ask}</span></div></div><div class="booking-chip">${dist.note}</div></div></article></div></div></div></section>
<section class="section suite-section" id="suite"><div class="shell"><div class="section-header"><div><p class="section-label">${t.suite.label}</p><h2>${t.suite.h2}</h2></div><p class="section-intro">${t.suite.intro}</p></div><div class="suite-grid">${t.suite.items.map(([img, slug, title, line, alt]) => `<a class="shot-card" href="${urlOf(slug, lang)}">${shot(img, alt)}<div><h3>${title}</h3><p>${line}</p><span class="text-link">${ui.learnMore} <span>${ui.next}</span></span></div></a>`).join("")}</div></div></section>
<section class="platform" id="platform"><div class="shell platform-layout"><div class="dashboard" role="img" aria-label="${t.platform.preview}"><div class="dash-sidebar"><strong dir="ltr">ordr<span>.ae</span></strong>${t.platform.nav.map((n, i) => `<div class="dash-link${i === 0 ? " selected" : ""}">${"▦▤▧▣☷"[i]} &nbsp; ${n}</div>`).join("")}</div><div class="dash-body"><div class="dash-h">${t.platform.head}<small>${t.platform.sub}</small></div><div class="mini-metrics">${t.platform.metrics.map(([a, b]) => `<div class="metric"><small>${a}</small><strong>${b}</strong><em>${t.platform.demoData}</em></div>`).join("")}</div><div class="chart"><div class="chart-title">${t.platform.chart}</div><svg viewBox="0 0 500 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="area" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#30c58a" stop-opacity=".3"/><stop offset="1" stop-color="#30c58a" stop-opacity="0"/></linearGradient></defs><path d="M0 82Q30 60 60 70T120 55T180 52T240 34T300 45T360 27T420 23T500 7V100H0Z" fill="url(#area)"/><path d="M0 82Q30 60 60 70T120 55T180 52T240 34T300 45T360 27T420 23T500 7" fill="none" stroke="#21b97e" stroke-width="3"/></svg></div></div></div><div><p class="section-label">${t.platform.label}</p><h2 class="large-title">${t.platform.h2}</h2><p class="section-intro">${t.platform.intro}</p><div class="platform-features">${t.platform.features.map((f) => `<div class="platform-feature"><span class="check">✓</span><span>${f}</span></div>`).join("")}</div></div></div></section>
<section class="section industry-section" id="industries"><div class="shell"><div class="section-header"><div><p class="section-label">${t.industries.label}</p><h2>${t.industries.h2}</h2></div><p class="section-intro">${t.industries.intro}</p></div><div class="industry-cards">${t.industries.cards.map(([icon, slug, h, p]) => `<a class="industry-card" href="${urlOf(slug, lang)}">${ICONS[icon]}<h3>${text(h)}</h3><p>${p}</p></a>`).join("")}</div><p class="also"><a class="section-arrow" href="${urlOf("industries", lang)}">${t.industries.all} ${ui.next}</a></p></div></section>
<section class="section proof"><div class="shell"><div class="section-header"><div><p class="section-label">${t.proof.label}</p><h2>${t.proof.h2}</h2></div></div><div class="benefit-grid">${t.proof.items.map(([a, b]) => `<div class="benefit"><b>${a}</b><p>${b}</p></div>`).join("")}</div></div></section>
<section class="section learn-section" id="learn"><div class="shell"><div class="section-header"><div><p class="section-label">${learn.label}</p><h2>${learn.h2}</h2></div><p class="section-intro">${learn.intro}</p></div><div class="industry-cards${learn.cards.length === 4 ? " cols-4" : ""}">${learn.cards.map(([slug, icon, h, p]) => `<a class="industry-card" href="${urlOf(slug, lang)}">${ICONS[icon]}<h3>${h}</h3><p>${p}</p></a>`).join("")}</div><p class="also city-links"><strong>${learn.cities}</strong> ${libraryLinks.cities.map((slug) => `<a href="${urlOf(slug, lang)}">${byId(slug).label[lang]}</a>`).join(" ")}</p></div></section>
<section class="section faq" id="faq"><div class="shell faq-grid"><div><p class="section-label">${ui.faqLabel}</p><h2>${ui.faqTitle}</h2><p class="section-intro">${t.faqIntro}</p></div><div class="faq-list">${faqItems(t.faq, lang)}</div></div></section>
${endCta(lang)}
</main>
${footer(lang)}
<div class="modal" id="demoModal" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><div class="modal-card"><button class="close-modal" id="closeModal" type="button" aria-label="${t.modal.close}">×</button><h2 id="modalTitle">${t.modal.title}</h2><p>${t.modal.p}</p><div class="modal-actions"><button type="button" data-modal-demo="salon">${t.modal.booking}</button><button type="button" data-modal-demo="restaurant">${t.modal.order}</button><a href="${ui.whatsapp}" target="_blank" rel="noopener">${t.modal.real} ${ui.out}</a></div></div></div>`;
  return document_({ lang, title: t.title, description: t.description, url: homeOf(lang), en: homeOf("en"), ar: homeOf("ar"), ogTitle: t.ogTitle, ogDescription: t.ogDescription, ogType: "website", graph, body });
}

function page(p, lang) {
  const ui = UI[lang];
  const c = p[lang];
  const other = ui.otherLangCode;
  const url = urlOf(p.slug, lang);
  const base = homeOf(lang);
  const card = (slug) => {
    const r = byId(slug);
    return `<a class="industry-card" href="${urlOf(slug, lang)}">${iconOf(slug)}<h3>${r.label[lang]}</h3><p>${attr(r[lang].description)}</p></a>`;
  };
  const related = (p.en.related ?? []).map(card).join("");
  const children = (p.children ?? []).map(card).join("");
  const parent = p.parent ? byId(p.parent) : null;
  const breadcrumb = [
    { name: ui.home, item: homeOf(lang) },
    ...(parent ? [{ name: parent.label[lang], item: urlOf(parent.slug, lang) }] : []),
    { name: p.label[lang], item: url },
  ];
  const graph = [
    { "@type": "BreadcrumbList", itemListElement: breadcrumb.map((b, i) => ({ "@type": "ListItem", position: i + 1, name: b.name, item: b.item })) },
    { "@type": "FAQPage", mainEntity: c.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: plain(links(a, lang)) } })) },
  ];
  if (p.guide) {
    graph.push({ "@type": "Article", headline: plain(c.h1), description: c.description, inLanguage: lang, datePublished: p.published ?? UPDATED, dateModified: p.updated ?? UPDATED, mainEntityOfPage: url, image: `${SITE}/assets/og.png`, author: { "@type": "Organization", name: "ordr.ae", url: SITE }, publisher: { "@type": "Organization", name: "ordr.ae", logo: { "@type": "ImageObject", url: `${SITE}/assets/og.png` } } });
  }
  if (p.app) {
    graph.push({ "@type": "SoftwareApplication", name: `ordr POS: ${p.label.en}`, applicationCategory: "BusinessApplication", operatingSystem: "Web browser", description: c.description, url, inLanguage: lang, image: `${HOSTS[p.host]}/assets/shots/${c.hero.img}.webp`, publisher: { "@type": "Organization", name: "ordr.ae", url: SITE } });
  }
  if (p.software) {
    graph.push({ "@type": "SoftwareApplication", name: p.software, applicationCategory: "BusinessApplication", operatingSystem: "Web browser, WhatsApp", description: c.description, url, inLanguage: lang, image: `${HOSTS[p.host]}/assets/shots/${c.showcase[0].img}.webp`, publisher: { "@type": "Organization", name: "ordr.ae", url: SITE } });
  }
  // A campaign page is where adverts land: its own layout and script (campaign.mjs), and kept out of search
  // results and the sitemap so that it does not compete with the product page it belongs to.
  if (p.campaign) {
    const body = campaignBody(p, lang, { ICONS, attr, links, asset, waNumber: "971501122420", phone: CONTACT.phone, email: CONTACT.email, api: ENQUIRY_API, home: homeOf(lang), product: p.product ? urlOf(p.product, lang) : homeOf(lang), otherUrl: urlOf(p.slug, other) });
    return document_({ lang, title: c.title, description: c.description, url, en: urlOf(p.slug, "en"), ar: urlOf(p.slug, "ar"), ogTitle: c.title, ogDescription: c.description, ogType: "website", graph, body, landing: true, script: "campaign.js", noindex: true });
  }
  // A landing page brings its own layout, styles and script (landing.mjs); it shares only the head.
  if (p.landing) {
    const body = landingBody(p, lang, { ICONS, attr, links, asset, waNumber: "971501122420", phone: CONTACT.phone, email: CONTACT.email, api: ENQUIRY_API, home: homeOf(lang), otherUrl: urlOf(p.slug, other) });
    return document_({ lang, title: c.title, description: c.description, url, en: urlOf(p.slug, "en"), ar: urlOf(p.slug, "ar"), ogTitle: c.title, ogDescription: c.description, ogType: "website", graph, body, landing: true });
  }
  const ticks = (items) => (items ? `<ul class="ticks">${items.map((t) => `<li>${links(t, lang)}</li>`).join("")}</ul>` : "");
  const sections = c.sections.map((s) => `<h2>${s.h}</h2><p>${links(s.p, lang)}</p>${ticks(s.ticks)}${s.img ? shot(s.img, s.alt) : ""}`).join("");
  const modules = c.modules ? `<section class="section modules-section" id="modules"><div class="shell"><div class="section-header"><div><p class="section-label">${c.modulesLabel ?? ui.modules}</p><h2>${c.modulesTitle}</h2></div><p class="section-intro">${c.modulesIntro}</p></div><div class="module-cards">${c.modules.map(([slug, line, title, icon]) => slug
    ? `<a class="module-card" href="${urlOf(slug, lang)}">${ICONS[icon ?? PAGE_ICON[slug]]}<h3>${title ?? byId(slug).label[lang]}</h3><p>${line}</p></a>`
    : `<div class="module-card module-plain">${ICONS[icon]}<h3>${title}</h3><p>${line}</p></div>`).join("")}</div></div></section>
` : "";
  const showcase = c.showcase ? `<section class="section showcase"><div class="shell">${c.showcase.map((r) => `<div class="show-row"><div class="show-copy"><p class="section-label">${r.label ?? byId(r.slug).label[lang]}</p><h2>${r.h}</h2><p>${r.p}</p>${ticks(r.ticks)}${r.slug ? `<a class="text-link" href="${urlOf(r.slug, lang)}">${ui.learnMore} <span>${ui.next}</span></a>` : ""}</div>${r.draw ? listMock(r.draw) : shot(r.img, r.alt)}</div>`).join("")}</div></section>
` : "";
  // Rows of cards a page can place above its modules ("top") or under its feature rows ("bottom"): a problem,
  // the steps to start, what is measured. A card is [icon, title, line]; `numbered` shows 1, 2, 3 for the icon.
  // `logos` is a grid of other companies' systems, each [name, file in website/assets/erp, height in px]; one
  // without a file shows its name as text. `foot` and `small` are the lines under the grid.
  const block = (b) => `<section class="section block-section${b.wash ? " block-wash" : ""}"${b.id ? ` id="${b.id}"` : ""}><div class="shell"><div class="section-header"><div><p class="section-label">${b.label}</p><h2>${b.title}</h2></div>${b.intro ? `<p class="section-intro">${b.intro}</p>` : ""}</div>${b.logos ? `<ul class="system-logos" dir="ltr">${b.logos.map(([name, file, h]) => `<li>${file ? `<img src="${asset(`erp/${file}`)}" alt="${attr(name)}" loading="lazy" style="height:${h ?? 34}px">` : `<span>${text(name)}</span>`}</li>`).join("")}</ul>` : ""}${b.cards ? `<div class="module-cards block-cards cols-${b.cards.length}">${b.cards.map(([icon, h, line], i) => `<div class="module-card module-plain">${b.numbered ? `<span class="block-step">${i + 1}</span>` : ICONS[icon]}<h3>${h}</h3><p>${line}</p></div>`).join("")}</div>` : ""}${b.foot ? `<p class="block-foot">${b.foot}</p>` : ""}${b.small ? `<p class="block-small">${b.small}</p>` : ""}</div></section>
`;
  const blocksAt = (at) => (c.blocks ?? []).filter((b) => b.at === at).map(block).join("");
  // Hub pages list their pages: cards for a short list, plain links for a long one.
  const index = c.index ? `<section class="section index-section"><div class="shell">${c.index.map((g) => `<div class="index-group"><h2>${g.href ? `<a href="${urlOf(g.href, lang)}">${g.h} <span>${ui.next}</span></a>` : g.h}</h2>${g.cards ? `<div class="industry-cards">${g.cards.map(card).join("")}</div>` : `<div class="link-grid">${g.links.map((slug) => `<a href="${urlOf(slug, lang)}">${byId(slug).label[lang]}</a>`).join("")}</div>`}</div>`).join("")}</div></section>
` : "";
  // Every page ends its article with how to reach us and, where one fits, a live demo.
  const demos = p.demos ?? (p.slug === "sales-desk" || p.slug === "distributors" ? [] : p.app || p.suite ? ["store"] : ["store", "chat"]);
  const talk = `<aside class="talk"><div class="talk-main"><h3>${c.talk?.title ?? ui.contactTitle}</h3><p>${c.talk?.line ?? ui.contactLine}</p><div class="contact-links">${contactLinks(lang)}</div></div>${demos.length ? `<div class="talk-demos"><h3>${ui.demoTitle}</h3>${demos.map((d) => `<a href="${DEMOS[d].href}" target="_blank" rel="noopener">${DEMOS[d][lang]} <span>${ui.out}</span></a>`).join("")}</div>` : ""}${enquiryForm(lang, c.form)}</aside>`;
  const heroVisual = c.hero ? shot(c.hero.img, c.hero.alt, { eager: true }) : c.draft ? draftMock(c.draft) : c.chat ? staticPhone(c.chat, lang) : "";
  // `cta` on a page sends its main button to the form on that page, not to the WhatsApp chat.
  const mainButton = c.cta ? `<a class="button-primary" href="#enquiry">${c.cta} <span>${ui.next}</span></a>` : `<a class="button-primary" href="${DEMO_REQUEST[lang]}" target="_blank" rel="noopener">${ui.bookDemo} <span>${ui.next}</span></a>`;
  const libraryDemo = p.demos ? (p.demos[0] ? `<a class="watch" href="${DEMOS[p.demos[0]].href}" target="_blank" rel="noopener"><span class="watch-icon">▶</span> <span>${p.demos[0] === "chat" ? ui.browser : ui.liveStore}</span></a>` : `<a class="watch" href="${urlOf(p.learn ?? "sales-desk", lang)}"><span class="watch-icon">${ICONS.book}</span> <span>${ui.learnMore}</span></a>`) : "";
  const second = libraryDemo ? libraryDemo : c.second ? `<a class="watch" href="${c.second.href}"><span class="watch-icon">▶</span> <span>${c.second.text}</span></a>` : p.app || p.suite ? `<a class="watch" href="${STORE_DEMO}" target="_blank" rel="noopener"><span class="watch-icon">▶</span> <span>${ui.liveStore}</span></a>` : `<a class="watch" href="${BROWSER_DEMO}"><span class="watch-icon">▶</span> <span>${ui.browser}</span></a>`;
  const body = `<section class="hero hero-page" id="home"><div class="shell">${topbar(lang, { base, logoHref: base, otherHref: urlOf(p.slug, other) })}<div class="stage ${c.hero || c.draft ? "stage-shot" : c.chat ? "stage-page" : "stage-text"}"><div class="hero-copy"><nav class="crumbs" aria-label="${ui.crumbs}"><a href="${base}">${ui.home}</a> <span aria-hidden="true">/</span> ${parent ? `<a href="${urlOf(parent.slug, lang)}">${parent.label[lang]}</a> <span aria-hidden="true">/</span> ` : ""}<span aria-current="page">${p.label[lang]}</span></nav><h1>${c.h1}</h1><p>${c.lead}</p><div class="cta-row">${mainButton}${second}</div><p class="hero-note">${c.note ?? ui.note}</p></div>${heroVisual}</div></div></section>
<main>
${blocksAt("top")}${modules}${showcase}${blocksAt("bottom")}${index}${children ? `<section class="section products-section"><div class="shell"><div class="section-header"><div><p class="section-label">${ui.industries}</p><h2>${c.childrenTitle}</h2></div></div><div class="industry-cards${p.children.length === 4 ? " cols-4" : ""}">${children}</div><p class="also"><strong>${ui.alsoFor}</strong> ${c.also} <a href="${urlOf("industries", lang)}">${ui.allIndustries}</a></p></div></section>
` : ""}<section class="section"><div class="shell faq-grid"><div class="article-side"><p class="section-label">${ui.detail}</p><p class="article-title">${p.label[lang]}</p></div><div class="article">${sections}${talk}</div></div></section>
<section class="section faq" id="faq"><div class="shell faq-grid"><div><p class="section-label">${ui.faqLabel}</p><h2>${ui.faqTitle}</h2><p class="section-intro">${ui.faqIntro}</p></div><div class="faq-list">${faqItems(c.faq, lang)}</div></div></section>
<section class="section section-related"><div class="shell"><div class="section-header"><div><p class="section-label">${ui.related}</p><h2>${ui.relatedTitle}</h2></div></div><div class="industry-cards">${related}</div></div></section>
${endCta(lang, c)}
</main>
${footer(lang)}`;
  return document_({ lang, title: c.title, description: c.description, url, en: urlOf(p.slug, "en"), ar: urlOf(p.slug, "ar"), ogTitle: c.title, ogDescription: c.description, ogType: p.guide ? "article" : "website", graph, body });
}

function sitemap(host) {
  const entry = (en, ar, priority, updated = UPDATED) => [en, ar].map((loc) => `  <url>
    <loc>${loc}</loc>
    <lastmod>${updated}</lastmod>
    <priority>${priority}</priority>
    <xhtml:link rel="alternate" hreflang="en" href="${en}"/>
    <xhtml:link rel="alternate" hreflang="ar" href="${ar}"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="${en}"/>
  </url>`).join("\n");
  const urls = pages.filter((p) => p.host === host && !p.campaign).map((p) => entry(urlOf(p.slug, "en"), urlOf(p.slug, "ar"), p.path === "/" ? "1.0" : libraryPages.includes(p) ? "0.6" : "0.8", p.updated));
  if (host === "main") urls.unshift(entry(`${SITE}/`, `${SITE}/ar/`, "1.0", home.updated));
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`;
}

function write(path, content) {
  const file = join(OUT, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

// pos.ordr.ae, booking.ordr.ae, sales.ordr.ae and distributors.ordr.ae are served from website/pos,
// website/booking, website/sales and website/distributors.
const folder = (host) => (host === "main" ? "" : `${host}/`);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  write("index.html", homePage("en"));
  write("ar/index.html", homePage("ar"));
  for (const p of pages) {
    for (const lang of ["en", "ar"]) {
      const c = p[lang];
      if (c.title.length > 72) console.warn(`long title (${c.title.length}): ${c.title}`);
      if (c.description.length > 170) console.warn(`long description (${c.description.length}): ${p.slug} ${lang}`);
      write(`${folder(p.host)}${localPath(p, lang).slice(1)}index.html`, page(p, lang));
    }
  }
  for (const host of Object.keys(HOSTS)) {
    write(`${folder(host)}sitemap.xml`, sitemap(host));
    write(`${folder(host)}robots.txt`, `User-agent: *\nAllow: /\n\nSitemap: ${HOSTS[host]}/sitemap.xml\n`);
  }
  console.log(`wrote ${pages.length * 2 + 2} pages, sitemaps and robots.txt`);
}
