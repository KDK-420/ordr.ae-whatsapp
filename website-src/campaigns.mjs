// The campaign landing pages: one per product, where adverts land. Rendered by campaign.mjs into website/go/.
// They are kept out of search results and the sitemap (build.mjs), so they do not compete with the product pages.
//
// The wording follows what people in the UAE search for (research of December 2026): they type the category and
// a place ("restaurant pos system dubai", "crm software in uae") far more than an AI phrase, so each page names
// the category first and the AI second. The one AI phrase with local demand is "AI receptionist", so the booking
// page leads with it and says plainly that it works on WhatsApp and not on phone calls.
//
// Every claim is taken from the product pages (pages.mjs, sales.mjs); the screens, the questions and their answers
// are reused from them so the two never disagree. The chats in the hero are made-up examples. No prices, no
// results, no customer names, no competitor names.
import { pages } from "./pages.mjs";
import { salesDesk } from "./sales.mjs";

const UPDATED = "2026-12-30";
const pos = pages.find((p) => p.slug === "whatsapp-ordering-system");
const booking = pages.find((p) => p.slug === "whatsapp-booking-system");

// The wording every campaign page shares.
const COMMON = {
  en: {
    nav: ["How it works", "What you get", "See it", "FAQs"], menu: "Menu", waUs: "WhatsApp us", watch: "See how it works", cta: "Book a free demo",
    faq: { kicker: "FAQs", h2: "Before you book a demo", p: "Have another question? Speak to our Dubai team." },
    contact: {
      nav: "Contact", kicker: "Contact us", h2: "Talk to our team.", p: "Ask a question, book a demo or ask for a price. Our team is in Dubai.", float: "Chat with us",
      ways: { wa: ["WhatsApp", "Chat with us now"], call: ["Call us", "Speak to the team"], email: ["Email", "Send us the details"] },
    },
    place: "Dubai, United Arab Emirates", allProducts: "All ordr products", fullPage: "Full product page",
    form: {
      close: "Close", kicker: "Free demo", h2: "Book your demo", p: "Tell us who you are. Our Dubai team will contact you to arrange a time.",
      name: "Your name", company: "Business name", phone: "WhatsApp or phone number", whatsapp: "Continue on WhatsApp", send: "Send without WhatsApp",
      note: "On WhatsApp you review the message and send it yourself. Without WhatsApp, we receive your request by email.",
      sendWa: "Send the message in WhatsApp to finish. If it didn’t open,", retry: "try again", orCall: "or call", sending: "Sending…",
      busy: "Too many requests from here. Please try again in a few minutes, or use WhatsApp.", sent: "Sent. Our Dubai team will contact you about your demo.",
    },
  },
  ar: {
    nav: ["كيف يعمل", "ما تحصل عليه", "شاهده", "الأسئلة الشائعة"], menu: "القائمة", waUs: "تواصل عبر واتساب", watch: "شاهد كيف يعمل", cta: "احجز عرضاً مجانياً",
    faq: { kicker: "الأسئلة الشائعة", h2: "قبل أن تحجز العرض", p: "لديك سؤال آخر؟ تواصل مباشرة مع فريقنا في دبي." },
    contact: {
      nav: "تواصل معنا", kicker: "تواصل معنا", h2: "تحدّث مع فريقنا.", p: "اطرح سؤالاً، أو احجز عرضاً توضيحياً، أو اطلب السعر. فريقنا في دبي.", float: "تحدّث معنا",
      ways: { wa: ["واتساب", "تحدّث معنا الآن"], call: ["اتصل بنا", "تحدّث مع الفريق"], email: ["البريد الإلكتروني", "أرسل لنا التفاصيل"] },
    },
    place: "دبي، الإمارات العربية المتحدة", allProducts: "كل منتجات ordr", fullPage: "صفحة المنتج الكاملة",
    form: {
      close: "إغلاق", kicker: "عرض مجاني", h2: "احجز عرضك التوضيحي", p: "عرّفنا بنفسك، وسيتواصل معك فريقنا في دبي لتحديد الموعد.",
      name: "اسمك", company: "اسم النشاط", phone: "رقم واتساب أو الهاتف", whatsapp: "المتابعة عبر واتساب", send: "أرسل دون واتساب",
      note: "في واتساب تراجع الرسالة وترسلها بنفسك. ودون واتساب يصلنا طلبك بالبريد الإلكتروني.",
      sendWa: "أرسل الرسالة في واتساب لإكمال الطلب. إن لم يُفتح،", retry: "حاول مرة أخرى", orCall: "أو اتصل على", sending: "جارٍ الإرسال…",
      busy: "طلبات كثيرة من هذا الجهاز. حاول بعد دقائق أو استخدم واتساب.", sent: "تم الإرسال. سيتواصل معك فريقنا في دبي بخصوص العرض.",
    },
  },
};
// A page's own wording on top of the shared wording; `form.intro` is the WhatsApp message the visitor sends.
const land = (lang, own) => ({ ...COMMON[lang], ...own, form: { ...COMMON[lang].form, ...own.form } });

const POS_LABELS = {
  en: { "restaurant-pos-system": "Point of sale", "kitchen-display-system": "Kitchen display", "restaurant-inventory": "Inventory", "online-ordering-system": "Online ordering" },
  ar: { "restaurant-pos-system": "نقطة البيع", "kitchen-display-system": "شاشة المطبخ", "restaurant-inventory": "المخزون", "online-ordering-system": "الطلبات الإلكترونية" },
};
const posScreens = (lang) => pos[lang].showcase.map((s) => ({ ...s, label: POS_LABELS[lang][s.slug] }));
const DRAWING = { en: "A drawing, not a screenshot.", ar: "رسم توضيحي، وليس لقطة شاشة." };

export const campaigns = [
  {
    slug: "go-restaurant-pos", host: "main", path: "/go/restaurant-pos-system/", campaign: true, product: "whatsapp-ordering-system", icon: "till", updated: UPDATED,
    label: { en: "ordr POS", ar: "ordr POS" },
    en: {
      title: "Restaurant POS System in Dubai & UAE with AI WhatsApp Ordering",
      description: "Restaurant POS system for Dubai and the UAE: till, kitchen display, inventory and your own ordering website, with an AI assistant that takes orders on WhatsApp.",
      land: land("en", {
        kicker: "Restaurant POS system · Dubai & UAE",
        h1: ["Restaurant POS,", "with AI ordering."],
        lead: "ordr POS runs your till, kitchen screen, stock and your own ordering website as one system. Its AI assistant takes orders on WhatsApp in Arabic and English and sends them straight to the kitchen.",
        checks: ["Prices in AED with VAT", "Arabic &amp; English", "Nothing to install"],
        waQuestion: "Hi ordr, I have a question about ordr POS for my restaurant.",
        chat: {
          alt: "An example WhatsApp chat: a customer orders two chicken shawarma and a karak tea, and the AI assistant confirms the total and the pickup time",
          name: "Corner Café", status: "online · AI assistant",
          messages: [["me", "Hi, 2 chicken shawarma and 1 karak for pickup please"], ["ai", "Sure. 2 chicken shawarma and 1 karak tea come to AED 39 with VAT, ready in 15 minutes. Shall I confirm?"], ["me", "Yes please"], ["ai", "Done. Your order number is 1042. Pay when you collect."]],
          result: ["On the kitchen screen", "Order 1042 · pickup · AED 39"],
        },
        madeFor: ["Made for food and retail businesses across the UAE", ["Restaurants", "Cafés", "Coffee shops", "Grocery stores", "Shops"]],
        features: { label: "See it", title: "Real screens from ordr POS.", intro: "Set up for a coffee shop. An order from any of them reaches the kitchen and comes out of stock by itself." },
        end: { kicker: "Free demo", h2: "See ordr POS running.", p: "Book a demo. We will walk you through the till, the kitchen screen and AI ordering on WhatsApp, and give you a clear price for your branches.", cta: "Book a free demo" },
        form: { intro: "Hi ordr, I’m {name} from {company}. I’d like a demo of ordr POS." },
      }),
      blocks: [
        { key: "how", id: "how", label: "How it works", title: "From a WhatsApp message to the kitchen screen.", numbered: true, cards: [
          ["", "A customer orders", "At the counter, on your ordering website or on WhatsApp, where the AI assistant takes the order in Arabic or English."],
          ["", "The kitchen sees it at once", "Every order lands on the kitchen screen as a ticket, by station, with a clock on each."],
          ["", "Stock and sales update themselves", "Each sale comes out of stock and goes into the day's numbers, without anyone typing it in again."],
        ] },
        { key: "uses", id: "uses", label: "What you get", title: "One system for the whole restaurant.", cards: [
          ["connect", "AI ordering on WhatsApp", "An assistant that takes orders on your WhatsApp number, in Arabic and English, and hands over to your team when a person is needed."],
          ["till", "Point of sale", "Ring up dine-in, takeaway and delivery. Cash and card, held orders, and the day's numbers when you close."],
          ["kitchen", "Kitchen display", "Tickets from every channel on one screen, by station, with a clock on each."],
          ["stock", "Inventory", "Stock that counts itself down with each sale, from coffee beans to cups and lids."],
          ["web", "Your own ordering website", "For pickup and delivery, in your colours. Your own site, not a marketplace listing."],
          ["grocery", "Grocery stores and shops", "WhatsApp ordering with a product catalog and stock, for grocery stores and shops."],
        ] },
        { key: "why", id: "why", label: "Why ordr POS", title: "Built for how UAE restaurants work.", cards: [
          ["wallet", "Prices in dirhams", "With the 5% VAT included or added on top, as you choose."],
          ["languages", "Arabic and English", "WhatsApp ordering answers in the language of the customer's latest message."],
          ["server", "Runs on what you have", "Any tablet, laptop or wall screen with a modern browser. Card payments are taken on your own card machine."],
          ["grid", "Start small", "Begin with the till and the kitchen screen, and add the ordering website or stock later."],
        ] },
      ],
      showcase: posScreens("en"),
      faq: [
        ["Does the AI take orders by itself?", "On WhatsApp, yes. The assistant takes the order, confirms the items and the total with the customer and sends it to the kitchen screen. When a customer needs a person, it hands the conversation to your team."],
        ...pos.en.faq.slice(0, 6),
      ],
    },
    ar: {
      title: "نظام كاشير للمطاعم في دبي والإمارات مع طلبات واتساب بالذكاء الاصطناعي",
      description: "نظام نقاط بيع للمطاعم في دبي والإمارات: كاشير وشاشة مطبخ ومخزون وموقع طلبات خاص بك، مع مساعد ذكي يستقبل الطلبات عبر واتساب.",
      land: land("ar", {
        kicker: "نظام كاشير للمطاعم · دبي والإمارات",
        h1: ["كاشير المطعم،", "مع طلبات ذكية."],
        lead: "ordr POS يدير الكاشير وشاشة المطبخ والمخزون وموقع الطلبات الخاص بك كنظام واحد. ومساعده الذكي يستقبل الطلبات عبر واتساب بالعربية والإنجليزية ويرسلها مباشرة إلى المطبخ.",
        checks: ["الأسعار بالدرهم مع الضريبة", "بالعربية والإنجليزية", "دون تثبيت أي برنامج"],
        waQuestion: "مرحباً، لدي سؤال عن ordr POS لمطعمي.",
        chat: {
          alt: "مثال لمحادثة واتساب: عميل يطلب شاورما دجاج وكرك، والمساعد الذكي يؤكد المبلغ ووقت الاستلام",
          name: "مقهى الزاوية", status: "متصل · مساعد ذكي",
          messages: [["me", "السلام عليكم، ٢ شاورما دجاج وواحد كرك استلام من المحل"], ["ai", "وعليكم السلام. ٢ شاورما دجاج و١ شاي كرك بمبلغ ٣٩ درهماً شاملاً الضريبة، يجهز خلال ١٥ دقيقة. أؤكد الطلب؟"], ["me", "نعم"], ["ai", "تم. رقم طلبك ١٠٤٢، والدفع عند الاستلام."]],
          result: ["على شاشة المطبخ", "طلب ١٠٤٢ · استلام · ٣٩ درهماً"],
        },
        madeFor: ["لأعمال الأغذية والتجزئة في الإمارات", ["المطاعم", "المقاهي", "محلات القهوة", "البقالات", "المتاجر"]],
        features: { label: "شاهده", title: "شاشات حقيقية من ordr POS.", intro: "مُعدّة لمحل قهوة. أي طلب من أي منها يصل إلى المطبخ ويُخصم من المخزون تلقائياً." },
        end: { kicker: "عرض مجاني", h2: "شاهد ordr POS وهو يعمل.", p: "احجز عرضاً توضيحياً. نعرض لك الكاشير وشاشة المطبخ وطلبات واتساب بالذكاء الاصطناعي، ونعطيك سعراً واضحاً لفروعك.", cta: "احجز عرضاً مجانياً" },
        form: { intro: "مرحباً، أنا {name} من {company}. أود حجز عرض توضيحي لـ ordr POS." },
      }),
      blocks: [
        { key: "how", id: "how", label: "كيف يعمل", title: "من رسالة واتساب إلى شاشة المطبخ.", numbered: true, cards: [
          ["", "العميل يطلب", "عند الكاشير، أو من موقع طلباتك، أو عبر واتساب حيث يستقبل المساعد الذكي الطلب بالعربية أو الإنجليزية."],
          ["", "المطبخ يراه فوراً", "يظهر كل طلب على شاشة المطبخ كتذكرة، بحسب المحطة، مع مؤقت على كل تذكرة."],
          ["", "المخزون والمبيعات يتحدثان تلقائياً", "كل عملية بيع تُخصم من المخزون وتدخل في أرقام اليوم، دون أن يعيد أحد إدخالها."],
        ] },
        { key: "uses", id: "uses", label: "ما تحصل عليه", title: "نظام واحد للمطعم كله.", cards: [
          ["connect", "طلبات واتساب بالذكاء الاصطناعي", "مساعد يستقبل الطلبات على رقم واتساب الخاص بك، بالعربية والإنجليزية، ويحوّل المحادثة إلى فريقك عند الحاجة إلى موظف."],
          ["till", "نقطة البيع", "سجّل طلبات الصالة والسفري والتوصيل. نقداً وبالبطاقة، مع تعليق الطلبات وأرقام اليوم عند الإغلاق."],
          ["kitchen", "شاشة المطبخ", "تذاكر من كل القنوات على شاشة واحدة، بحسب المحطة، مع مؤقت على كل تذكرة."],
          ["stock", "المخزون", "مخزون ينقص تلقائياً مع كل عملية بيع، من حبوب القهوة إلى الأكواب والأغطية."],
          ["web", "موقع طلبات خاص بك", "للاستلام والتوصيل، بألوانك. موقعك أنت، وليس صفحة في تطبيق توصيل."],
          ["grocery", "البقالات والمتاجر", "طلبات واتساب مع كتالوج منتجات ومخزون، للبقالات والمتاجر."],
        ] },
        { key: "why", id: "why", label: "لماذا ordr POS", title: "مصمم لطريقة عمل مطاعم الإمارات.", cards: [
          ["wallet", "الأسعار بالدرهم", "مع ضريبة القيمة المضافة 5% مشمولة أو مضافة، كما تختار."],
          ["languages", "بالعربية والإنجليزية", "طلبات واتساب ترد بلغة آخر رسالة من العميل."],
          ["server", "يعمل على أجهزتك", "أي جهاز لوحي أو حاسوب أو شاشة بمتصفح حديث. وتُؤخذ مدفوعات البطاقة على جهاز البطاقات الخاص بك."],
          ["grid", "ابدأ صغيراً", "ابدأ بالكاشير وشاشة المطبخ، وأضف موقع الطلبات أو المخزون لاحقاً."],
        ] },
      ],
      showcase: posScreens("ar"),
      faq: [
        ["هل يستقبل الذكاء الاصطناعي الطلبات بنفسه؟", "عبر واتساب، نعم. يستقبل المساعد الطلب، ويؤكد الأصناف والمبلغ مع العميل، ويرسله إلى شاشة المطبخ. وعندما يحتاج العميل إلى موظف، يحوّل المحادثة إلى فريقك."],
        ...pos.ar.faq.slice(0, 6),
      ],
    },
  },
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
