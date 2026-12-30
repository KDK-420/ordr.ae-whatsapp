// The campaign landing pages, where adverts land. Rendered by campaign.mjs into website/go/.
// They are kept out of search results and the sitemap (build.mjs), so they do not compete with the product pages.
//
// The wording follows what people in the UAE search for (research of December 2026). The two company pages take
// the two terms with the most measured searches, "ai automation" and "whatsapp chatbot". The booking page leads
// with "AI receptionist", the one AI product phrase with local demand, and says plainly that it works on WhatsApp
// and not on phone calls. The sales page leads with the category people type, CRM, and puts the AI second.
//
// Every claim is taken from the home and product pages (home.mjs, pages.mjs, sales.mjs); the screens, the
// questions and their answers are reused from them so the two never disagree. The chats in the hero are made-up
// examples. No prices, no results, no customer names, no competitor names.
import { home } from "./home.mjs";
import { pages } from "./pages.mjs";
import { salesDesk } from "./sales.mjs";

const UPDATED = "2026-12-30";
const pos = pages.find((p) => p.slug === "whatsapp-ordering-system");
const booking = pages.find((p) => p.slug === "whatsapp-booking-system");

// The wording every campaign page shares.
const COMMON = {
  en: {
    waUs: "WhatsApp us", cta: "Book a free demo", dock: "Free demo", reach: "Prefer to talk?", band: "Want to see it with your own business?",
    faq: { kicker: "FAQs", h2: "Before you book a demo", p: "Have another question? Speak to our Dubai team." },
    contact: {
      nav: "Contact", kicker: "Contact us", h2: "Talk to our team.", p: "Ask a question, book a demo or ask for a price. Our team is in Dubai.", float: "Chat with us",
      ways: { wa: ["WhatsApp", "Chat with us now"], call: ["Call us", "Speak to the team"], email: ["Email", "Send us the details"] },
    },
    place: "Dubai, United Arab Emirates", allProducts: "All ordr products", fullPage: "Full product page",
    form: {
      close: "Close", kicker: "Free demo", h2: "Book your free demo", p: "Tell us who you are. Our Dubai team will contact you to arrange a time.",
      name: "Your name", company: "Business name", phone: "WhatsApp or phone number", submit: "Request my free demo", whatsapp: "Or continue on WhatsApp",
      note: "We use your details only to contact you about this request.",
      doneTitle: "Request sent.", doneWa: "Message us on WhatsApp",
      sendWa: "Send the message in WhatsApp to finish. If it didn’t open,", retry: "try again", orCall: "or call", sending: "Sending…",
      busy: "Too many requests from here. Please try again in a few minutes, or use WhatsApp.", sent: "Thank you. Our Dubai team will contact you about your demo.",
    },
  },
  ar: {
    waUs: "تواصل عبر واتساب", cta: "احجز عرضاً مجانياً", dock: "عرض مجاني", reach: "تفضّل التحدث معنا؟", band: "تريد أن تراه على نشاطك أنت؟",
    faq: { kicker: "الأسئلة الشائعة", h2: "قبل أن تحجز العرض", p: "لديك سؤال آخر؟ تواصل مباشرة مع فريقنا في دبي." },
    contact: {
      nav: "تواصل معنا", kicker: "تواصل معنا", h2: "تحدّث مع فريقنا.", p: "اطرح سؤالاً، أو احجز عرضاً توضيحياً، أو اطلب السعر. فريقنا في دبي.", float: "تحدّث معنا",
      ways: { wa: ["واتساب", "تحدّث معنا الآن"], call: ["اتصل بنا", "تحدّث مع الفريق"], email: ["البريد الإلكتروني", "أرسل لنا التفاصيل"] },
    },
    place: "دبي، الإمارات العربية المتحدة", allProducts: "كل منتجات ordr", fullPage: "صفحة المنتج الكاملة",
    form: {
      close: "إغلاق", kicker: "عرض مجاني", h2: "احجز عرضك المجاني", p: "عرّفنا بنفسك، وسيتواصل معك فريقنا في دبي لتحديد الموعد.",
      name: "اسمك", company: "اسم النشاط", phone: "رقم واتساب أو الهاتف", submit: "اطلب عرضي المجاني", whatsapp: "أو تابع عبر واتساب",
      note: "نستخدم بياناتك فقط للتواصل معك بخصوص هذا الطلب.",
      doneTitle: "تم إرسال الطلب.", doneWa: "راسلنا عبر واتساب",
      sendWa: "أرسل الرسالة في واتساب لإكمال الطلب. إن لم يُفتح،", retry: "حاول مرة أخرى", orCall: "أو اتصل على", sending: "جارٍ الإرسال…",
      busy: "طلبات كثيرة من هذا الجهاز. حاول بعد دقائق أو استخدم واتساب.", sent: "شكراً لك. سيتواصل معك فريقنا في دبي بخصوص العرض.",
    },
  },
};
// A page's own wording on top of the shared wording; `form.intro` is the WhatsApp message the visitor sends.
const land = (lang, own) => ({ ...COMMON[lang], ...own, form: { ...COMMON[lang].form, ...own.form } });

// The kitchen screen, from the ordr POS page: where an order taken on WhatsApp ends up.
const kitchen = (lang, label) => ({ ...pos[lang].showcase.find((x) => x.slug === "kitchen-display-system"), label });
const DRAWING = { en: "A drawing, not a screenshot.", ar: "رسم توضيحي، وليس لقطة شاشة." };

export const campaigns = [
  {
    slug: "go-ai-receptionist", host: "main", path: "/go/ai-receptionist/", campaign: true, product: "whatsapp-booking-system", icon: "booking", updated: UPDATED,
    label: { en: "ordr Booking", ar: "ordr Booking" },
    en: {
      title: "AI Receptionist on WhatsApp for Salons, Spas & Courts in the UAE",
      description: "An AI receptionist for UAE salons, spas, padel courts and hotels. It answers on WhatsApp in Arabic and English, offers real free slots and confirms the booking.",
      land: land("en", {
        kicker: "AI receptionist · Dubai & UAE",
        h1: ["Your AI receptionist,", "on WhatsApp."],
        lead: "ordr Booking answers your customers on WhatsApp, day and night, in Arabic and English. It offers times that are really free, confirms the booking in the same chat and sends the reminders.",
        checks: ["No app for customers", "Arabic &amp; English", "No double bookings"],
        waQuestion: "Hi ordr, I have a question about ordr Booking for my business.",
        chat: {
          alt: "An example WhatsApp chat: a customer asks for a haircut tomorrow afternoon, the AI assistant offers three free times and confirms the booking",
          name: "Glow Salon", status: "online · AI assistant",
          messages: [["me", "Hi, can I book a haircut tomorrow afternoon?"], ["ai", "Of course. Sara has openings tomorrow. Which time works for you?"], ["chips", ["2:00 PM", "3:30 PM", "4:00 PM"]], ["me", "3:30"], ["ai", "Booked: haircut with Sara, tomorrow at 3:30 PM. We'll remind you before your visit."]],
          result: ["On your calendar", "Haircut · Sara · 3:30 PM"],
        },
        madeFor: ["Made for businesses that sell time", ["Salons", "Spas", "Padel &amp; sports courts", "Hotels &amp; resorts", "Academies &amp; classes"]],
        features: { label: "See it", title: "Every booking, from the first message to the reminder." },
        end: { kicker: "Free demo", h2: "Put an AI receptionist on your WhatsApp.", p: "Book a demo. We will show you a booking from the first message to the reminder, and give you a clear price.", cta: "Book a free demo" },
        form: { intro: "Hi ordr, I’m {name} from {company}. I’d like a demo of ordr Booking." },
      }),
      blocks: [
        { key: "how", id: "how", label: "How it works", title: "From a message to a confirmed booking.", numbered: true, cards: [
          ["", "A customer asks for a time", "In their own words, on WhatsApp, at any hour."],
          ["", "The AI offers real free slots", "It checks your live calendar and holds the slot while the customer decides."],
          ["", "The booking lands on your calendar", "The customer gets a confirmation with the details and your location, and a reminder before the visit."],
        ] },
        { key: "uses", id: "uses", label: "What you get", title: "The front desk work, done on WhatsApp.", cards: [
          ["chat", "Answers customers", "Replies with your services, prices and availability, in Arabic and English."],
          ["booking", "Books appointments", "Offers only times that are really free, and confirms in the same chat."],
          ["refresh", "Moves and cancels", "Customers change a booking themselves, and the freed slot goes straight back on your calendar."],
          ["clock", "Sends reminders", "24 hours and 2 hours before each booking."],
          ["users", "Hands over to your team", "When a customer needs a person, your staff step into the conversation."],
          ["checklist", "Keeps one calendar", "Every booking by person or resource, in a dashboard you can use on a laptop or a phone."],
        ] },
        { key: "why", id: "why", label: "Why ordr Booking", title: "Customers book where they already message you.", cards: [
          ["timer", "Answers after hours", "Customers get a reply when your team is busy or the business is closed."],
          ["languages", "Arabic and English", "It follows the language of the customer's latest message, including voice notes."],
          ["person", "Your team stays in charge", "Staff see the day at a glance and can step into any conversation."],
          ["connect", "No app, no form", "Customers book inside WhatsApp. There is also a web chat for people who prefer a browser."],
        ] },
      ],
      showcase: [
        { label: "Booking", h: "Only times that are really free.", p: "The customer asks in their own words. The assistant checks your live calendar and holds the slot while they decide, so nobody else can take it.", ticks: booking.en.sections[1].ticks,
          draw: { alt: "A drawing of three times offered for tomorrow, one of them held for the customer", label: "Tomorrow · Sara", cols: "1fr auto", rows: [["2:00 PM", ["Free", "file"]], ["3:30 PM", ["Held for the customer", "ok"]], ["4:00 PM", ["Free", "file"]]], caption: DRAWING.en } },
        { label: "Changes", h: "Moving and cancelling, in the same chat.", p: booking.en.sections[2].p,
          draw: { alt: "A drawing of a padel booking moved from Wednesday to Thursday", label: "Booking 31 · Padel 60 min", cols: "1fr auto", rows: [["Wednesday 7:00 PM · Court 1", ["Moved", "done"]], ["Thursday 9:00 PM · Court 1", ["Confirmed", "ok"]]], caption: DRAWING.en } },
        { label: "Reminders", h: "Reminders go out by themselves.", p: booking.en.sections[3].p,
          draw: { alt: "A drawing of two reminders for one booking: one sent, one scheduled", label: "Reminders · Booking 31", cols: "1fr auto", rows: [["24 hours before", ["Sent", "done"]], ["2 hours before", ["Scheduled", "file"]]], caption: DRAWING.en } },
        { label: "Calendar", h: "One calendar for your team.", p: booking.en.sections[4].p,
          draw: { alt: "A drawing of a day on the calendar with two bookings and one free time", label: "Thursday", cols: "auto 1fr auto", rows: [["10:00", "Haircut · Sara", ["Booked", "ok"]], ["11:30", "Colour · Maya", ["Booked", "ok"]], ["2:00", "Free", ["Open", "file"]]], caption: DRAWING.en } },
      ],
      faq: [
        ["Does it answer phone calls?", "No. ordr Booking works on WhatsApp, and there is a web chat with the same assistant. It does not answer voice calls."],
        ["What happens when a customer needs a person?", "The assistant hands the conversation to your team. It alerts your staff, and they reply from the inbox with the whole conversation in front of them."],
        ...booking.en.faq,
        ["What does it cost?", "It depends on your business and how many locations you run. Book a demo and we'll give you a clear price."],
      ],
    },
    ar: {
      title: "موظف استقبال بالذكاء الاصطناعي على واتساب للصالونات والملاعب في الإمارات",
      description: "موظف استقبال بالذكاء الاصطناعي للصالونات والسبا وملاعب البادل والفنادق في الإمارات. يرد عبر واتساب بالعربية والإنجليزية ويؤكد الحجز.",
      land: land("ar", {
        kicker: "موظف استقبال بالذكاء الاصطناعي · دبي والإمارات",
        h1: ["موظف استقبال ذكي،", "على واتساب."],
        lead: "ordr Booking يرد على عملائك عبر واتساب ليلاً ونهاراً، بالعربية والإنجليزية. يعرض الأوقات المتاحة فعلياً، ويؤكد الحجز في المحادثة نفسها، ويرسل التذكيرات.",
        checks: ["دون تطبيق للعملاء", "بالعربية والإنجليزية", "دون حجز مزدوج"],
        waQuestion: "مرحباً، لدي سؤال عن ordr Booking لنشاطي.",
        chat: {
          alt: "مثال لمحادثة واتساب: عميلة تطلب موعد قص شعر غداً بعد الظهر، والمساعد الذكي يعرض ثلاثة أوقات متاحة ويؤكد الحجز",
          name: "صالون غلو", status: "متصل · مساعد ذكي",
          messages: [["me", "مرحباً، هل يمكنني حجز قص شعر غداً بعد الظهر؟"], ["ai", "بالتأكيد. سارة متاحة غداً. أي وقت يناسبك؟"], ["chips", ["2:00 م", "3:30 م", "4:00 م"]], ["me", "3:30"], ["ai", "تم الحجز: قص شعر مع سارة، غداً الساعة 3:30 مساءً. سنذكّرك قبل موعدك."]],
          result: ["في تقويمك", "قص شعر · سارة · 3:30 م"],
        },
        madeFor: ["للأعمال التي تبيع الوقت", ["الصالونات", "السبا", "ملاعب البادل والرياضة", "الفنادق والمنتجعات", "الأكاديميات والحصص"]],
        features: { label: "شاهده", title: "كل حجز، من أول رسالة إلى التذكير." },
        end: { kicker: "عرض مجاني", h2: "ضع موظف استقبال ذكياً على واتساب.", p: "احجز عرضاً توضيحياً. نعرض لك حجزاً كاملاً من أول رسالة إلى التذكير، ونعطيك سعراً واضحاً.", cta: "احجز عرضاً مجانياً" },
        form: { intro: "مرحباً، أنا {name} من {company}. أود حجز عرض توضيحي لـ ordr Booking." },
      }),
      blocks: [
        { key: "how", id: "how", label: "كيف يعمل", title: "من رسالة إلى حجز مؤكد.", numbered: true, cards: [
          ["", "العميل يسأل عن موعد", "بأسلوبه، عبر واتساب، في أي ساعة."],
          ["", "الذكاء الاصطناعي يعرض الأوقات المتاحة", "يتحقق من تقويمك المباشر ويحتفظ بالموعد بينما يقرر العميل."],
          ["", "الحجز يظهر في تقويمك", "يصل العميل تأكيد بالتفاصيل والموقع، وتذكير قبل الموعد."],
        ] },
        { key: "uses", id: "uses", label: "ما تحصل عليه", title: "عمل الاستقبال، على واتساب.", cards: [
          ["chat", "يرد على العملاء", "يجيب بخدماتك وأسعارك ومواعيدك المتاحة، بالعربية والإنجليزية."],
          ["booking", "يحجز المواعيد", "يعرض الأوقات المتاحة فعلياً فقط، ويؤكد في المحادثة نفسها."],
          ["refresh", "يغيّر ويلغي", "يغيّر العميل حجزه بنفسه، ويعود الموعد المتاح إلى تقويمك مباشرة."],
          ["clock", "يرسل التذكيرات", "قبل كل حجز بـ 24 ساعة وبساعتين."],
          ["users", "يحوّل إلى فريقك", "عندما يحتاج العميل إلى موظف، يدخل فريقك المحادثة."],
          ["checklist", "تقويم واحد", "كل حجز بحسب الموظف أو المورد، في لوحة تحكم تعمل على الحاسوب والهاتف."],
        ] },
        { key: "why", id: "why", label: "لماذا ordr Booking", title: "يحجز عملاؤك حيث يراسلونك أصلاً.", cards: [
          ["timer", "يرد بعد ساعات العمل", "يحصل العميل على رد عندما يكون فريقك مشغولاً أو النشاط مغلقاً."],
          ["languages", "بالعربية والإنجليزية", "يتبع لغة آخر رسالة من العميل، بما فيها الرسائل الصوتية."],
          ["person", "فريقك صاحب القرار", "يرى فريقك اليوم كله بنظرة واحدة ويدخل أي محادثة متى شاء."],
          ["connect", "دون تطبيق أو نموذج", "يحجز العميل داخل واتساب. وهناك محادثة ويب لمن يفضّل المتصفح."],
        ] },
      ],
      showcase: [
        { label: "الحجز", h: "الأوقات المتاحة فعلياً فقط.", p: "يسأل العميل بأسلوبه. يتحقق المساعد من تقويمك المباشر ويحتفظ بالموعد بينما يقرر، فلا يأخذه غيره.", ticks: booking.ar.sections[1].ticks,
          draw: { alt: "رسم لثلاثة أوقات معروضة ليوم غد، أحدها محجوز مؤقتاً للعميل", label: "غداً · سارة", cols: "1fr auto", rows: [["2:00 م", ["متاح", "file"]], ["3:30 م", ["محجوز مؤقتاً للعميل", "ok"]], ["4:00 م", ["متاح", "file"]]], caption: DRAWING.ar } },
        { label: "التغييرات", h: "تغيير الموعد وإلغاؤه، في المحادثة نفسها.", p: booking.ar.sections[2].p,
          draw: { alt: "رسم لحجز بادل نُقل من الأربعاء إلى الخميس", label: "حجز 31 · بادل 60 دقيقة", cols: "1fr auto", rows: [["الأربعاء 7:00 م · الملعب 1", ["نُقل", "done"]], ["الخميس 9:00 م · الملعب 1", ["مؤكد", "ok"]]], caption: DRAWING.ar } },
        { label: "التذكيرات", h: "التذكيرات تُرسل تلقائياً.", p: booking.ar.sections[3].p,
          draw: { alt: "رسم لتذكيرين لحجز واحد: أحدهما أُرسل والآخر مجدول", label: "التذكيرات · حجز 31", cols: "1fr auto", rows: [["قبل 24 ساعة", ["أُرسل", "done"]], ["قبل ساعتين", ["مجدول", "file"]]], caption: DRAWING.ar } },
        { label: "التقويم", h: "تقويم واحد لفريقك.", p: booking.ar.sections[4].p,
          draw: { alt: "رسم ليوم في التقويم فيه حجزان ووقت متاح", label: "الخميس", cols: "auto 1fr auto", rows: [["10:00", "قص شعر · سارة", ["محجوز", "ok"]], ["11:30", "صبغة · مايا", ["محجوز", "ok"]], ["2:00", "متاح", ["مفتوح", "file"]]], caption: DRAWING.ar } },
      ],
      faq: [
        ["هل يرد على المكالمات الهاتفية؟", "لا. يعمل ordr Booking عبر واتساب، وهناك محادثة ويب بالمساعد نفسه. لا يرد على المكالمات الصوتية."],
        ["ماذا يحدث عندما يحتاج العميل إلى موظف؟", "يحوّل المساعد المحادثة إلى فريقك. ينبّه موظفيك، فيردّون من صندوق الوارد والمحادثة كلها أمامهم."],
        ...booking.ar.faq,
        ["كم التكلفة؟", "تعتمد على نشاطك وعدد فروعك. احجز عرضاً توضيحياً ونعطيك سعراً واضحاً."],
      ],
    },
  },
  {
    slug: "go-sales-crm", host: "main", path: "/go/sales-crm/", campaign: true, product: "sales-desk", icon: "sales", updated: UPDATED,
    label: { en: "ordr Sales Desk", ar: "ordr Sales Desk" },
    en: {
      title: "AI CRM & Quotation Software for Sales Teams in the UAE",
      description: "CRM software for field sales teams in the UAE. Agents send a visiting card on WhatsApp; the AI saves the lead, checks for duplicates and prepares the quotation.",
      land: land("en", {
        kicker: "AI CRM &amp; quotations · UAE sales teams",
        h1: ["Your sales CRM,", "run from WhatsApp."],
        lead: "Your field agents send a visiting card or an enquiry on WhatsApp. ordr Sales Desk checks whether the customer is already in your book, saves the lead and prepares the quotation. A manager approves any discount above the limit.",
        checks: ["AED with 5% VAT", "English &amp; Arabic", "Import from Excel"],
        waQuestion: "Hi ordr, I have a question about ordr Sales Desk for my sales team.",
        chat: {
          alt: "An example WhatsApp chat: a sales agent sends a visiting card, the AI assistant saves the new customer and prepares a quotation that waits for the manager",
          name: "Sales Desk", status: "your team's AI assistant",
          messages: [["me", "Photo: visiting card"], ["ai", "I read the card: Al Reem Contracting. This company is not in the book yet. Save it under your name?"], ["me", "Yes. Quote 300 bags TA-200 at 8% off"], ["ai", "Quotation QT-0031 is ready: AED 7,534.80 with VAT. 8% is above your 5% limit, so it is with your manager."]],
          result: ["Waiting for the manager", "QT-0031 · Al Reem Contracting"],
        },
        madeFor: ["Made for teams that sell in the field", ["Field sales teams", "Building materials", "Trading companies", "Wholesale"]],
        features: { label: "See it", title: "Real screens from ordr Sales Desk." },
        end: { kicker: "Free demo", h2: "See your sales desk at work.", p: "Book a demo. We will take a visiting card from WhatsApp to an approved quotation, and give you a clear price for your team.", cta: "Book a free demo" },
        form: { intro: "Hi ordr, I’m {name} from {company}. I’d like a demo of ordr Sales Desk." },
      }),
      blocks: [
        { key: "how", id: "how", label: "How it works", title: "From a visiting card to an approved quotation.", numbered: true, cards: [
          ["", "An agent sends a card or an enquiry", "A photo of a visiting card or a line of text on WhatsApp is enough."],
          ["", "The AI saves the lead", "It checks the book for the same customer, shows what it understood and saves once the agent says yes."],
          ["", "The quotation is prepared", "Built from your price list, with VAT and your terms. A discount above the limit waits for a manager."],
        ] },
        { key: "uses", id: "uses", label: "What you get", title: "A sales back office your agents reach on WhatsApp.", cards: [
          ...salesDesk.en.modules.map(([, line, title, icon]) => [icon, title, line]),
          ["export", "Moving from Excel", "Import your customer list and your price list from Excel or CSV. The import shows what it will add, update and skip before anything is saved."],
        ] },
        { key: "why", id: "why", label: "Why ordr Sales Desk", title: "Your agents sell. The desk does the paperwork.", cards: [
          ["chat", "Agents stay on WhatsApp", "They do their work in the app they already use, and can also sign in to the sales desk."],
          ["percent", "Discounts inside your limits", "A limit for the company, and a different one for a person where needed."],
          ["users", "Your customers are not involved", "Only the phone numbers on your team list are answered. Customers keep talking to your agents."],
          ["wallet", "Built for the UAE", "Prices in dirhams with 5% VAT, and tax numbers on customers and quotations."],
        ] },
      ],
      showcase: salesDesk.en.showcase,
      faq: salesDesk.en.faq,
    },
    ar: {
      title: "نظام إدارة عملاء وعروض أسعار بالذكاء الاصطناعي لفرق المبيعات في الإمارات",
      description: "برنامج إدارة عملاء لفرق المبيعات الميدانية في الإمارات. يرسل المندوب بطاقة العمل عبر واتساب، فيحفظ الذكاء الاصطناعي العميل ويجهّز عرض السعر.",
      land: land("ar", {
        kicker: "إدارة عملاء وعروض أسعار بالذكاء الاصطناعي · الإمارات",
        h1: ["إدارة مبيعاتك،", "من واتساب."],
        lead: "يرسل مندوبوك بطاقة عمل أو استفساراً عبر واتساب. يتحقق ordr Sales Desk من وجود العميل في سجلك، ويحفظ العميل المحتمل، ويجهّز عرض السعر. ويوافق المدير على أي خصم يتجاوز الحد.",
        checks: ["بالدرهم مع ضريبة 5%", "بالإنجليزية والعربية", "استيراد من Excel"],
        waQuestion: "مرحباً، لدي سؤال عن ordr Sales Desk لفريق المبيعات.",
        chat: {
          alt: "مثال لمحادثة واتساب: مندوب مبيعات يرسل بطاقة عمل، فيحفظ المساعد الذكي العميل الجديد ويجهّز عرض سعر ينتظر موافقة المدير",
          name: "Sales Desk", status: "المساعد الذكي لفريقك",
          messages: [["me", "صورة: بطاقة عمل"], ["ai", "قرأت البطاقة: الريم للمقاولات. هذه الشركة غير موجودة في السجل. أحفظها باسمك؟"], ["me", "نعم. عرض سعر 300 كيس TA-200 بخصم 8%"], ["ai", "عرض السعر QT-0031 جاهز: 7,534.80 درهماً شاملاً الضريبة. خصم 8% يتجاوز حدك البالغ 5%، وهو الآن عند مديرك."]],
          result: ["بانتظار موافقة المدير", "QT-0031 · الريم للمقاولات"],
        },
        madeFor: ["للفرق التي تبيع في الميدان", ["فرق المبيعات الميدانية", "مواد البناء", "الشركات التجارية", "تجارة الجملة"]],
        features: { label: "شاهده", title: "شاشات حقيقية من ordr Sales Desk." },
        end: { kicker: "عرض مجاني", h2: "شاهد مكتب مبيعاتك وهو يعمل.", p: "احجز عرضاً توضيحياً. نأخذ بطاقة عمل من واتساب إلى عرض سعر معتمد، ونعطيك سعراً واضحاً لفريقك.", cta: "احجز عرضاً مجانياً" },
        form: { intro: "مرحباً، أنا {name} من {company}. أود حجز عرض توضيحي لـ ordr Sales Desk." },
      }),
      blocks: [
        { key: "how", id: "how", label: "كيف يعمل", title: "من بطاقة عمل إلى عرض سعر معتمد.", numbered: true, cards: [
          ["", "المندوب يرسل بطاقة أو استفساراً", "تكفي صورة بطاقة عمل أو سطر نصي عبر واتساب."],
          ["", "الذكاء الاصطناعي يحفظ العميل", "يبحث في السجل عن العميل نفسه، ويعرض ما فهمه، ويحفظ بعد موافقة المندوب."],
          ["", "عرض السعر يُجهَّز", "من قائمة أسعارك، مع الضريبة وشروطك. والخصم الذي يتجاوز الحد ينتظر المدير."],
        ] },
        { key: "uses", id: "uses", label: "ما تحصل عليه", title: "مكتب مبيعات يصل إليه مندوبوك عبر واتساب.", cards: [
          ...salesDesk.ar.modules.map(([, line, title, icon]) => [icon, title, line]),
          ["export", "الانتقال من Excel", "استورد قائمة عملائك وقائمة أسعارك من Excel أو CSV. ويعرض الاستيراد ما سيضيفه ويحدّثه ويتخطاه قبل حفظ أي شيء."],
        ] },
        { key: "why", id: "why", label: "لماذا ordr Sales Desk", title: "مندوبوك يبيعون، والمكتب يتولى الأوراق.", cards: [
          ["chat", "المندوبون يبقون على واتساب", "ينجزون عملهم في التطبيق الذي يستخدمونه أصلاً، ويمكنهم أيضاً الدخول إلى مكتب المبيعات."],
          ["percent", "خصومات ضمن حدودك", "حد للشركة، وحد مختلف لشخص معيّن عند الحاجة."],
          ["users", "عملاؤك خارج المحادثة", "لا يُرَدّ إلا على أرقام فريقك. ويواصل عملاؤك التعامل مع مندوبيك."],
          ["wallet", "مصمم للإمارات", "الأسعار بالدرهم مع ضريبة 5%، والأرقام الضريبية على العملاء وعروض الأسعار."],
        ] },
      ],
      showcase: salesDesk.ar.showcase,
      faq: salesDesk.ar.faq,
    },
  },
];

// ---- The two company pages: "AI automation" and "WhatsApp chatbot" ----
// They cover more than one product, so their footer links to the home page (no `product`), and they borrow the
// booking drawings and the quotation approval screen from the pages above.
const bookingPage = campaigns.find((p) => p.slug === "go-ai-receptionist");
const approval = (lang, label) => ({ ...salesDesk[lang].showcase[2], label });
const faqOf = (lang, ...n) => n.map((i) => home[lang].faq[i]);

const ORDER_CHAT = {
  en: {
    alt: "An example WhatsApp chat: a customer orders two chicken shawarma and a karak tea, and the AI assistant confirms the total and the pickup time",
    name: "Corner Café", status: "online · AI assistant",
    messages: [["me", "Hi, 2 chicken shawarma and 1 karak for pickup please"], ["ai", "Sure. 2 chicken shawarma and 1 karak tea come to AED 39 with VAT, ready in 15 minutes. Shall I confirm?"], ["me", "Yes please"], ["ai", "Done. Your order number is 1042. Pay when you collect."]],
    result: ["On the kitchen screen", "Order 1042 · pickup · AED 39"],
  },
  ar: {
    alt: "مثال لمحادثة واتساب: عميل يطلب شاورما دجاج وكرك، والمساعد الذكي يؤكد المبلغ ووقت الاستلام",
    name: "مقهى الزاوية", status: "متصل · مساعد ذكي",
    messages: [["me", "السلام عليكم، ٢ شاورما دجاج وواحد كرك استلام من المحل"], ["ai", "وعليكم السلام. ٢ شاورما دجاج و١ شاي كرك بمبلغ ٣٩ درهماً شاملاً الضريبة، يجهز خلال ١٥ دقيقة. أؤكد الطلب؟"], ["me", "نعم"], ["ai", "تم. رقم طلبك ١٠٤٢، والدفع عند الاستلام."]],
    result: ["على شاشة المطبخ", "طلب ١٠٤٢ · استلام · ٣٩ درهماً"],
  },
};
const salesPage = campaigns.find((p) => p.slug === "go-sales-crm");

campaigns.unshift(
  {
    slug: "go-ai-automation", host: "main", path: "/go/ai-automation/", campaign: true, icon: "spark", updated: UPDATED,
    label: { en: "ordr AI automation", ar: "ordr AI automation" },
    en: {
      title: "AI Automation Company in Dubai & UAE: Orders, Bookings, Quotations",
      description: "ordr is an AI automation company in Dubai. Ready-made AI products take orders and bookings on WhatsApp, process distributor orders and prepare sales quotations.",
      land: land("en", {
        kicker: "AI automation company · Dubai &amp; UAE",
        h1: ["AI automation", "for your business."],
        lead: "ordr is an AI house in Dubai. Our ready-made AI products take orders and bookings on WhatsApp, process distributor orders and prepare sales quotations, in Arabic and English. The AI does the work, and your team makes the calls.",
        checks: ["Ready-made products", "Arabic &amp; English", "Your team approves"],
        waQuestion: "Hi ordr, I have a question about AI automation for my business.",
        chat: salesPage.en.land.chat,
        madeFor: ["AI automation for businesses across the UAE", ["Restaurants &amp; cafés", "Shops &amp; groceries", "Salons &amp; spas", "Courts &amp; hotels", "Sales teams", "Distributors"]],
        features: { label: "See it", title: "The AI's work, on your team's screens." },
        end: { kicker: "Free demo", h2: "See what AI can take off your team's desk.", p: "Book a demo. Tell us how orders, bookings or enquiries reach you today. We will show you the product that fits and give you a clear price.", cta: "Book a free demo" },
        form: { intro: "Hi ordr, I’m {name} from {company}. I’d like a demo of AI automation for my business." },
      }),
      blocks: [
        { key: "how", id: "how", label: "How it works", title: "From a message to finished work.", numbered: true, cards: [
          ["", "A message arrives", "An order, a booking request, a visiting card or a customer's purchase order, on WhatsApp or as a PDF or Excel file."],
          ["", "The AI does the routine", "It reads the message, checks it against your menu, calendar, price list or product list, and prepares the order, booking or quotation."],
          ["", "Your team decides", "Your people approve what needs approving, and step in when a customer needs a person."],
        ] },
        { key: "uses", id: "uses", label: "What we automate", title: "Four AI products, ready to set up.", cards: [
          ["restaurant", "AI ordering", "For restaurants, cafés and shops. The AI takes orders on WhatsApp and sends them to the kitchen screen."],
          ["booking", "AI booking", "For salons, spas, courts and hotels. The AI offers times that are really free, confirms the booking and sends the reminders."],
          ["sales", "AI quotations", "For field sales teams. The AI saves the lead from a visiting card and prepares the quotation. A manager approves any discount above the limit."],
          ["inbox", "AI order processing", "For distributors, in pilot. The AI reads orders from WhatsApp, PDF and Excel, matches each line to your product list and prepares the sales order for your team to approve."],
          ["chat", "AI customer replies", "Customers get an answer on WhatsApp day and night, in Arabic and English."],
          ["clock", "Reminders and follow-ups", "Booking reminders go out before each visit, and each salesperson gets the day's follow-ups in the morning."],
        ] },
        { key: "why", id: "why", label: "Why ordr", title: "Ready-made AI, with your team in charge.", cards: [
          ["spark", "Ready-made, not a project", "Four products that already work, set up around your menu, calendar, price list or product list."],
          ["approve", "Your team makes the calls", "The AI prepares the work. Your people approve it, and step in whenever they choose."],
          ["languages", "Arabic and English", "The AI follows the language of the latest message."],
          ["connect", "The official WhatsApp platform", "ordr connects to the WhatsApp Business Platform from Meta. Keep your existing number or use a new one."],
        ] },
      ],
      showcase: [
        kitchen("en", "Orders"),
        { ...bookingPage.en.showcase[0], label: "Bookings" },
        approval("en", "Quotations"),
        { label: "Distributor orders", h: "Every order line matched to your product list.", p: "Your customers order by WhatsApp, PDF and Excel. The AI reads each order, matches every line to your own product list and flags what needs a check. Your team approves, and the sales order is ready for your system. This product is in pilot.",
          draw: { alt: "A drawing of a distributor's order with three lines: two matched to the product list and one flagged for a check", label: "Order · 3 lines", cols: "1fr auto", rows: [["Cement 50 kg × 200", ["Matched", "ok"]], ["Tile adhesive TA-200 × 300", ["Matched", "ok"]], ["Grout, grey × 40", ["Needs a check", "file"]]], caption: DRAWING.en } },
      ],
      faq: [
        ...faqOf("en", 0),
        ["Do you build custom AI automation?", "Our work is the four products on this page, each set up around your own menu, calendar, price list or product list. If you need something they don't cover, tell us what it is and we will say plainly whether we can help."],
        ["Who is in charge, the AI or my team?", "Your team. The AI does the routine work: it answers, checks and prepares. Your people approve what needs approving, such as a discount above the limit or a distributor's order, and they can step into any conversation."],
        ...faqOf("en", 3, 5),
        ["How quickly can we go live?", "Contact us and we will show you a preview within 48 hours. For ordering and booking, most businesses go live within days, not weeks. For sales teams and distributors it depends on your price list and product list."],
        ...faqOf("en", 7),
      ],
    },
    ar: {
      title: "شركة أتمتة بالذكاء الاصطناعي في دبي والإمارات: طلبات وحجوزات وعروض أسعار",
      description: "ordr شركة أتمتة بالذكاء الاصطناعي في دبي. منتجات جاهزة تستقبل الطلبات والحجوزات عبر واتساب، وتعالج طلبات الموزعين، وتجهّز عروض الأسعار.",
      land: land("ar", {
        kicker: "شركة أتمتة بالذكاء الاصطناعي · دبي والإمارات",
        h1: ["أتمتة أعمالك", "بالذكاء الاصطناعي."],
        lead: "ordr بيت للذكاء الاصطناعي في دبي. منتجاتنا الجاهزة تستقبل الطلبات والحجوزات عبر واتساب، وتعالج طلبات الموزعين، وتجهّز عروض الأسعار، بالعربية والإنجليزية. الذكاء الاصطناعي ينجز العمل، والقرار لفريقك.",
        checks: ["منتجات جاهزة", "بالعربية والإنجليزية", "فريقك يوافق"],
        waQuestion: "مرحباً، لدي سؤال عن الأتمتة بالذكاء الاصطناعي لنشاطي.",
        chat: salesPage.ar.land.chat,
        madeFor: ["أتمتة بالذكاء الاصطناعي للأعمال في الإمارات", ["المطاعم والمقاهي", "المتاجر والبقالات", "الصالونات والسبا", "الملاعب والفنادق", "فرق المبيعات", "الموزعون"]],
        features: { label: "شاهده", title: "عمل الذكاء الاصطناعي، على شاشات فريقك." },
        end: { kicker: "عرض مجاني", h2: "شاهد ما يرفعه الذكاء الاصطناعي عن مكتب فريقك.", p: "احجز عرضاً توضيحياً. أخبرنا كيف تصلك الطلبات أو الحجوزات أو الاستفسارات اليوم، ونعرض لك المنتج المناسب ونعطيك سعراً واضحاً.", cta: "احجز عرضاً مجانياً" },
        form: { intro: "مرحباً، أنا {name} من {company}. أود حجز عرض توضيحي للأتمتة بالذكاء الاصطناعي." },
      }),
      blocks: [
        { key: "how", id: "how", label: "كيف يعمل", title: "من رسالة إلى عمل منجز.", numbered: true, cards: [
          ["", "تصل رسالة", "طلب، أو طلب حجز، أو بطاقة عمل، أو أمر شراء من عميل، عبر واتساب أو كملف PDF أو Excel."],
          ["", "الذكاء الاصطناعي ينجز الروتين", "يقرأ الرسالة، ويطابقها مع قائمتك أو تقويمك أو قائمة أسعارك أو منتجاتك، ويجهّز الطلب أو الحجز أو عرض السعر."],
          ["", "فريقك يقرر", "يوافق موظفوك على ما يحتاج إلى موافقة، ويتدخلون عندما يحتاج العميل إلى موظف."],
        ] },
        { key: "uses", id: "uses", label: "ما نؤتمته", title: "أربعة منتجات ذكاء اصطناعي جاهزة.", cards: [
          ["restaurant", "طلبات بالذكاء الاصطناعي", "للمطاعم والمقاهي والمتاجر. يستقبل الذكاء الاصطناعي الطلبات عبر واتساب ويرسلها إلى شاشة المطبخ."],
          ["booking", "حجوزات بالذكاء الاصطناعي", "للصالونات والسبا والملاعب والفنادق. يعرض الأوقات المتاحة فعلياً، ويؤكد الحجز، ويرسل التذكيرات."],
          ["sales", "عروض أسعار بالذكاء الاصطناعي", "لفرق المبيعات الميدانية. يحفظ العميل المحتمل من بطاقة العمل ويجهّز عرض السعر. ويوافق المدير على أي خصم يتجاوز الحد."],
          ["inbox", "معالجة الطلبات بالذكاء الاصطناعي", "للموزعين، في مرحلة تجريبية. يقرأ الطلبات من واتساب وPDF وExcel، ويطابق كل بند مع قائمة منتجاتك، ويجهّز أمر البيع ليوافق عليه فريقك."],
          ["chat", "ردود على العملاء", "يحصل العملاء على رد عبر واتساب ليلاً ونهاراً، بالعربية والإنجليزية."],
          ["clock", "تذكيرات ومتابعات", "تُرسل تذكيرات الحجز قبل كل موعد، ويصل كل مندوب مبيعات متابعات يومه في الصباح."],
        ] },
        { key: "why", id: "why", label: "لماذا ordr", title: "ذكاء اصطناعي جاهز، والقرار لفريقك.", cards: [
          ["spark", "جاهز، وليس مشروعاً", "أربعة منتجات تعمل اليوم، تُجهَّز حول قائمتك أو تقويمك أو قائمة أسعارك أو منتجاتك."],
          ["approve", "القرار لفريقك", "الذكاء الاصطناعي يجهّز العمل، وموظفوك يوافقون عليه ويتدخلون متى شاؤوا."],
          ["languages", "بالعربية والإنجليزية", "يتبع الذكاء الاصطناعي لغة آخر رسالة."],
          ["connect", "منصة واتساب الرسمية", "يتصل ordr بمنصة واتساب للأعمال من Meta. احتفظ برقمك الحالي أو استخدم رقماً جديداً."],
        ] },
      ],
      showcase: [
        kitchen("ar", "الطلبات"),
        { ...bookingPage.ar.showcase[0], label: "الحجوزات" },
        approval("ar", "عروض الأسعار"),
        { label: "طلبات الموزعين", h: "كل بند في الطلب مطابق لقائمة منتجاتك.", p: "يطلب عملاؤك عبر واتساب وPDF وExcel. يقرأ الذكاء الاصطناعي كل طلب، ويطابق كل بند مع قائمة منتجاتك، ويشير إلى ما يحتاج إلى مراجعة. يوافق فريقك، فيصبح أمر البيع جاهزاً لنظامك. هذا المنتج في مرحلة تجريبية.",
          draw: { alt: "رسم لطلب موزّع من ثلاثة بنود: بندان مطابقان لقائمة المنتجات وبند يحتاج إلى مراجعة", label: "طلب · 3 بنود", cols: "1fr auto", rows: [["أسمنت 50 كغ × 200", ["مطابق", "ok"]], ["لاصق بلاط TA-200 × 300", ["مطابق", "ok"]], ["ترويبة رمادية × 40", ["يحتاج إلى مراجعة", "file"]]], caption: DRAWING.ar } },
      ],
      faq: [
        ...faqOf("ar", 0),
        ["هل تبنون أتمتة مخصصة بالذكاء الاصطناعي؟", "عملنا هو المنتجات الأربعة في هذه الصفحة، وكل منها يُجهَّز حول قائمتك أو تقويمك أو قائمة أسعارك أو منتجاتك. وإن احتجت إلى ما لا تغطيه، أخبرنا به وسنقول لك بوضوح إن كنا نستطيع المساعدة."],
        ["من صاحب القرار، الذكاء الاصطناعي أم فريقي؟", "فريقك. الذكاء الاصطناعي ينجز العمل الروتيني: يرد ويتحقق ويجهّز. وموظفوك يوافقون على ما يحتاج إلى موافقة، مثل خصم يتجاوز الحد أو طلب موزّع، ويستطيعون دخول أي محادثة."],
        ...faqOf("ar", 3, 5),
        ["كم يستغرق بدء التشغيل؟", "تواصل معنا وسنعرض لك نسخة تجريبية خلال 48 ساعة. في الطلبات والحجوزات تبدأ معظم الأعمال خلال أيام لا أسابيع. ولفرق المبيعات والموزعين يعتمد ذلك على قائمة أسعارك ومنتجاتك."],
        ...faqOf("ar", 7),
      ],
    },
  },
  {
    slug: "go-whatsapp-chatbot", host: "main", path: "/go/whatsapp-chatbot/", campaign: true, icon: "chat", updated: UPDATED,
    label: { en: "ordr WhatsApp chatbot", ar: "ordr WhatsApp chatbot" },
    en: {
      title: "WhatsApp AI Chatbot for Business in Dubai & UAE",
      description: "A WhatsApp AI chatbot for businesses in Dubai and the UAE. It answers customers in Arabic and English, takes orders, books appointments and hands over to your team.",
      land: land("en", {
        kicker: "WhatsApp chatbot · Dubai &amp; UAE",
        h1: ["WhatsApp AI chatbot", "for your business."],
        lead: "ordr puts an AI assistant on your WhatsApp number. It answers your customers in Arabic and English, takes orders and books appointments, and hands over to your team when a customer needs a person.",
        checks: ["On your own number", "Arabic &amp; English", "No app for customers"],
        waQuestion: "Hi ordr, I have a question about a WhatsApp chatbot for my business.",
        chat: ORDER_CHAT.en,
        madeFor: ["For businesses that customers message on WhatsApp", ["Restaurants &amp; cafés", "Shops &amp; groceries", "Salons &amp; spas", "Padel &amp; sports courts", "Hotels &amp; resorts"]],
        features: { label: "See it", title: "What happens after the chat." },
        end: { kicker: "Free demo", h2: "Put an AI chatbot on your WhatsApp.", p: "Book a demo. We will show you an order and a booking from the first message, and give you a clear price.", cta: "Book a free demo" },
        form: { intro: "Hi ordr, I’m {name} from {company}. I’d like a demo of the WhatsApp AI chatbot." },
      }),
      blocks: [
        { key: "how", id: "how", label: "How it works", title: "From a customer's message to a finished order or booking.", numbered: true, cards: [
          ["", "A customer messages you", "On your WhatsApp number, in their own words, at any hour."],
          ["", "The AI answers and does the task", "It takes the order from your menu, or offers times that are really free on your calendar, and confirms with the customer."],
          ["", "Your team sees it at once", "The order lands on the kitchen screen and the booking on your calendar. Your staff step in when a customer needs a person."],
        ] },
        { key: "uses", id: "uses", label: "What you get", title: "More than answers. It finishes the job.", cards: [
          ["restaurant", "Takes orders", "From your menu, with the total in dirhams, and sends them straight to the kitchen screen."],
          ["booking", "Books appointments", "Offers only times that are really free, holds the slot and confirms in the same chat."],
          ["refresh", "Moves and cancels bookings", "Customers change a booking themselves, and the freed slot goes straight back on your calendar."],
          ["clock", "Sends reminders", "24 hours and 2 hours before each booking."],
          ["languages", "Speaks Arabic and English", "It follows the language of the customer's latest message, including voice notes."],
          ["users", "Hands over to your team", "It alerts your staff, and they reply from the inbox with the whole conversation in front of them."],
        ] },
        { key: "why", id: "why", label: "Why ordr", title: "A chatbot that understands, not a menu of buttons.", cards: [
          ["brain", "Understands plain language", "Customers write the way they talk, and the AI works out what they need."],
          ["connect", "The official WhatsApp platform", "ordr connects to the WhatsApp Business Platform from Meta. Keep your existing number or use a new one."],
          ["person", "Your team stays in charge", "Staff see the day at a glance and can step into any conversation."],
          ["timer", "Live in days", "A preview within 48 hours. Most businesses go live within days, not weeks."],
        ] },
      ],
      showcase: [
        kitchen("en", "Orders"),
        { ...bookingPage.en.showcase[0], label: "Bookings" },
        bookingPage.en.showcase[1],
        bookingPage.en.showcase[2],
      ],
      faq: [
        ["Is it a real AI or a menu of buttons?", "It is an AI assistant. Customers write in their own words, or send a voice note, and it works out what they are asking for. It answers from your own menu, services and calendar."],
        ["Does it only answer questions, or does it finish the order or booking?", "It finishes it. An order is confirmed with the customer and sent to your kitchen screen. A booking is confirmed in the chat and lands on your calendar."],
        ...faqOf("en", 4, 5),
        ["Does it answer phone calls?", "No. It works on WhatsApp, and there is a web chat with the same assistant. It does not answer voice calls."],
        ...faqOf("en", 6, 7),
      ],
    },
    ar: {
      title: "شات بوت واتساب بالذكاء الاصطناعي للأعمال في دبي والإمارات",
      description: "شات بوت واتساب بالذكاء الاصطناعي للأعمال في دبي والإمارات. يرد على العملاء بالعربية والإنجليزية، ويستقبل الطلبات، ويحجز المواعيد، ويحوّل إلى فريقك.",
      land: land("ar", {
        kicker: "شات بوت واتساب · دبي والإمارات",
        h1: ["شات بوت واتساب", "بالذكاء الاصطناعي."],
        lead: "ordr يضع مساعداً ذكياً على رقم واتساب الخاص بك. يرد على عملائك بالعربية والإنجليزية، ويستقبل الطلبات ويحجز المواعيد، ويحوّل المحادثة إلى فريقك عندما يحتاج العميل إلى موظف.",
        checks: ["على رقمك أنت", "بالعربية والإنجليزية", "دون تطبيق للعملاء"],
        waQuestion: "مرحباً، لدي سؤال عن شات بوت واتساب لنشاطي.",
        chat: ORDER_CHAT.ar,
        madeFor: ["للأعمال التي يراسلها عملاؤها عبر واتساب", ["المطاعم والمقاهي", "المتاجر والبقالات", "الصالونات والسبا", "ملاعب البادل والرياضة", "الفنادق والمنتجعات"]],
        features: { label: "شاهده", title: "ما يحدث بعد المحادثة." },
        end: { kicker: "عرض مجاني", h2: "ضع شات بوت ذكياً على واتساب.", p: "احجز عرضاً توضيحياً. نعرض لك طلباً وحجزاً من أول رسالة، ونعطيك سعراً واضحاً.", cta: "احجز عرضاً مجانياً" },
        form: { intro: "مرحباً، أنا {name} من {company}. أود حجز عرض توضيحي لشات بوت واتساب بالذكاء الاصطناعي." },
      }),
      blocks: [
        { key: "how", id: "how", label: "كيف يعمل", title: "من رسالة العميل إلى طلب أو حجز منجز.", numbered: true, cards: [
          ["", "العميل يراسلك", "على رقم واتساب الخاص بك، بأسلوبه، في أي ساعة."],
          ["", "الذكاء الاصطناعي يرد وينجز المهمة", "يستقبل الطلب من قائمتك، أو يعرض الأوقات المتاحة فعلياً في تقويمك، ويؤكد مع العميل."],
          ["", "فريقك يراه فوراً", "يظهر الطلب على شاشة المطبخ والحجز في تقويمك. ويتدخل موظفوك عندما يحتاج العميل إلى موظف."],
        ] },
        { key: "uses", id: "uses", label: "ما تحصل عليه", title: "أكثر من ردود. ينجز المهمة.", cards: [
          ["restaurant", "يستقبل الطلبات", "من قائمتك، مع المبلغ بالدرهم، ويرسلها مباشرة إلى شاشة المطبخ."],
          ["booking", "يحجز المواعيد", "يعرض الأوقات المتاحة فعلياً فقط، ويحتفظ بالموعد، ويؤكد في المحادثة نفسها."],
          ["refresh", "يغيّر الحجوزات ويلغيها", "يغيّر العميل حجزه بنفسه، ويعود الموعد المتاح إلى تقويمك مباشرة."],
          ["clock", "يرسل التذكيرات", "قبل كل حجز بـ 24 ساعة وبساعتين."],
          ["languages", "بالعربية والإنجليزية", "يتبع لغة آخر رسالة من العميل، بما فيها الرسائل الصوتية."],
          ["users", "يحوّل إلى فريقك", "ينبّه موظفيك، فيردّون من صندوق الوارد والمحادثة كلها أمامهم."],
        ] },
        { key: "why", id: "why", label: "لماذا ordr", title: "شات بوت يفهم، وليس قائمة أزرار.", cards: [
          ["brain", "يفهم الكلام العادي", "يكتب العملاء كما يتكلمون، ويفهم الذكاء الاصطناعي ما يحتاجون إليه."],
          ["connect", "منصة واتساب الرسمية", "يتصل ordr بمنصة واتساب للأعمال من Meta. احتفظ برقمك الحالي أو استخدم رقماً جديداً."],
          ["person", "فريقك صاحب القرار", "يرى فريقك اليوم كله بنظرة واحدة ويدخل أي محادثة متى شاء."],
          ["timer", "تشغيل خلال أيام", "نسخة تجريبية خلال 48 ساعة. ومعظم الأعمال تبدأ خلال أيام لا أسابيع."],
        ] },
      ],
      showcase: [
        kitchen("ar", "الطلبات"),
        { ...bookingPage.ar.showcase[0], label: "الحجوزات" },
        bookingPage.ar.showcase[1],
        bookingPage.ar.showcase[2],
      ],
      faq: [
        ["هل هو ذكاء اصطناعي حقيقي أم قائمة أزرار؟", "هو مساعد بالذكاء الاصطناعي. يكتب العملاء بأسلوبهم أو يرسلون رسالة صوتية، فيفهم ما يطلبونه. ويجيب من قائمتك وخدماتك وتقويمك."],
        ["هل يجيب عن الأسئلة فقط، أم ينجز الطلب أو الحجز؟", "ينجزه. يُؤكَّد الطلب مع العميل ويُرسل إلى شاشة المطبخ. ويُؤكَّد الحجز في المحادثة ويظهر في تقويمك."],
        ...faqOf("ar", 4, 5),
        ["هل يرد على المكالمات الهاتفية؟", "لا. يعمل عبر واتساب، وهناك محادثة ويب بالمساعد نفسه. لا يرد على المكالمات الصوتية."],
        ...faqOf("ar", 6, 7),
      ],
    },
  },
);
