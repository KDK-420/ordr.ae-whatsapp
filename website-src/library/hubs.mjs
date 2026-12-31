// Text for the library's hub pages (Guides, Blog, UAE cities), the city hub template, and the block on the home page.
// {city} is replaced with the city's name.

export const hubs = {
  en: {
    comma: ", ",
    general: "For every business",
    areasLine: "It works the same way across {city}, including",
    goLiveFaq: ["How quickly can a business in {city} go live?", "Contact us on WhatsApp or by email and we will show you a preview within 48 hours. Most businesses go live within days, not weeks."],
    cityTitle: "WhatsApp Ordering and Booking Systems in {city} | ordr.ae",
    cityDescription: "WhatsApp ordering, booking and sales systems for businesses in {city}: restaurants, cafés, groceries, shops, salons, padel courts, hotels, travel agencies.",
    cityH1: "WhatsApp ordering and booking <em>in {city}.</em>",
    cityIndex: "Choose your business type",
    guides: {
      label: "Guides",
      related: ["blog", "uae", "whatsapp-chatbot"],
      page: {
        title: "Guides: WhatsApp Ordering, Booking and Sales for UAE Businesses",
        description: "Step-by-step guides for UAE businesses: set up WhatsApp ordering, booking and sales for restaurants, cafés, groceries, shops, salons, courts, hotels and academies.",
        h1: "Guides for running your business <em>on WhatsApp.</em>",
        lead: "Practical, step-by-step guides for each kind of business in the UAE. Each one covers a single job: setting up the number, building the menu or the calendar, and handling the questions customers really ask.",
        sections: [
          { h: "How to use these guides", p: "Start with the guide for your business type. Each guide is short and covers one task from start to finish, with the same steps we follow when we set up a business on ordr. If you are new to the WhatsApp Business Platform, read the <a href=\"{{guides/whatsapp-business-api-uae}}\">guide to the WhatsApp Business API in the UAE</a> first." },
          { h: "Prefer to see it working?", p: "Reading is slower than seeing your own menu or calendar in a chat. Contact us and we will show you a preview built with your own details within 48 hours." },
        ],
        faq: [
          ["Are these guides only for ordr customers?", "No. Most of the advice applies to any WhatsApp setup. Where a step depends on ordr, the guide says so."],
          ["My business type is not listed. Where do I start?", "Start with the general guides, then look at <a href=\"{{industries}}\">all industries</a>. If you sell products or time, one of the two patterns will fit."],
        ],
      },
    },
    blog: {
      label: "Blog",
      related: ["guides", "uae", "industries"],
      page: {
        title: "ordr Blog: WhatsApp Orders, Bookings and Sales in the UAE",
        description: "Plain writing for UAE business owners about selling and serving customers on WhatsApp: restaurants, cafés, groceries, shops, salons, courts, hotels and more.",
        h1: "Notes on doing business <em>on WhatsApp.</em>",
        lead: "Short pieces for owners and managers in the UAE: what changes when orders and bookings move to WhatsApp, what customers ask, and what is worth your time.",
        sections: [
          { h: "What we write about", p: "We write about the daily work of a business that customers reach on WhatsApp: the rush hour, the late message, the question asked forty times a day. We keep to what we see in practice and avoid numbers we cannot stand behind." },
          { h: "Looking for step-by-step help?", p: "The blog is for ideas. For instructions, the guides walk through one task at a time for each business type." },
        ],
        faq: [
          ["How often do you publish?", "When we have something useful to say. The guides and blog are updated as the product and the WhatsApp rules change."],
          ["Can I suggest a topic?", "Yes. Write to us on WhatsApp or by email and tell us what you would like covered."],
        ],
      },
    },
    uae: {
      label: "UAE cities",
      related: ["guides", "blog", "industries"],
      page: {
        title: "WhatsApp Ordering and Booking Systems Across the UAE | ordr.ae",
        description: "ordr for businesses in Dubai, Abu Dhabi, Sharjah, Ajman, Ras Al Khaimah, Fujairah, Umm Al Quwain and Al Ain: WhatsApp ordering, booking and sales by city.",
        h1: "ordr in every emirate, <em>city by city.</em>",
        lead: "Customers in Dubai, Abu Dhabi and Al Ain do not order or book the same way. Pick your city and your business type to see how ordr fits the way your customers message.",
        sections: [
          { h: "One system, eight cities", p: "ordr is the same product everywhere in the UAE: an assistant on your WhatsApp number that answers in Arabic and English, takes orders or bookings, and hands over to your team when needed. What changes between cities is how customers behave, and these pages describe that for each one." },
          { h: "Based in Dubai, set up remotely", p: "Setup does not need a site visit, whichever emirate you are in. You send us your menu, services or price list, and we come back with a working preview. Contact us for a preview within 48 hours and go live within days, not weeks." },
        ],
        faq: [
          ["Do you work with businesses outside Dubai?", "Yes. ordr works anywhere in the UAE, and setup is done remotely over WhatsApp and a call."],
          ["We have branches in more than one emirate. Is that a problem?", "Tell us how your branches work when you contact us. We will show you how the numbers, menus and teams can be arranged for your case."],
        ],
      },
    },
    "whatsapp-automation": {
      label: "AI and WhatsApp automation",
      related: ["whatsapp-chatbot", "guides", "industries"],
      groups: { start: "Start here", trust: "Use AI with confidence", growth: "Gain more customers", operate: "Run it day to day", ordering: "Use cases: orders and bookings", services: "Use cases: clinics, hotels, classes and shops", sales: "Use cases: sales teams", b2b: "Use cases: logistics, property and service companies" },
      page: {
        title: "WhatsApp Automation in the AI Era: Guides for UAE Businesses",
        description: "How UAE businesses use WhatsApp automation and AI assistants to answer faster, take orders and bookings, and gain customers with confidence. Plain guides.",
        h1: "WhatsApp automation in the AI era, <em>with confidence.</em>",
        lead: "Your customers already message you. An AI assistant can now answer them properly, take the order or the booking, and pass the hard questions to your team. These guides show how to use it well, and how to stay in control while you do.",
        sections: [
          { h: "What this series covers", p: "Each guide answers one question an owner asks before trusting software with customers: what an assistant can really do, how it stays accurate, how to test it, how to bring customers to your number, and what it changes for your team. Start with <a href=\"{{guides/whatsapp-automation-in-the-ai-era}}\">WhatsApp automation in the AI era</a>, then pick the guides that match where you are." },
          { h: "Written for owners, not engineers", p: "You do not need a technical background to follow these guides. We describe what we see when we set businesses up on ordr, we name the limits as plainly as the benefits, and we leave out figures we cannot stand behind. Most of the advice applies whichever provider you choose." },
          { h: "Use cases by type of business", p: "The last four groups walk through how the same idea works in a supermarket, a restaurant, a clinic, a hotel, a salon, a trading company with a sales team, and in logistics, property and service companies. Each one says where the tool stops. If your trade is not listed, read the one closest to it, or see <a href=\"{{industries}}\">all industries</a>." },
        ],
        faq: [
          ["What is WhatsApp automation?", "It is software that answers on your WhatsApp Business number for you. With an AI assistant it can hold a normal conversation, complete an order or a booking in the chat, and hand over to your team when a person is needed."],
          ["Do I need technical staff to use it?", "No. You provide your menu, services or price list and decide what the assistant may handle. Setup is done for you, and your team replies from a shared inbox when they need to step in."],
          ["How do I see it with my own business details?", "Use the form at the end of this page or message us on WhatsApp. We will show you a preview built with your own details within 48 hours, and most businesses go live within days."],
        ],
      },
    },
    home: {
      label: "Guides and blog",
      h2: "Learn how it works for a business like yours.",
      intro: "Step-by-step guides and short articles for every business type, and a page for your city.",
      cards: [
        ["whatsapp-automation", "spark", "AI and automation", "How to use WhatsApp automation in the AI era and gain customers with confidence."],
        ["guides", "book", "Guides", "How to set up WhatsApp ordering, booking and sales, one task at a time."],
        ["blog", "pen", "Blog", "What changes when customers order and book by message."],
        ["uae", "pin", "UAE cities", "How ordr fits your business in each emirate."],
      ],
      cities: "Your city:",
    },
  },
  ar: {
    comma: "، ",
    general: "لكل الأنشطة",
    areasLine: "ويعمل بالطريقة نفسها في أنحاء {city}، ومنها",
    goLiveFaq: ["ما سرعة بدء العمل لنشاط تجاري في {city}؟", "تواصل معنا عبر واتساب أو البريد الإلكتروني وسنعرض عليك نسخة أولية خلال 48 ساعة. وتبدأ أغلب الأنشطة العمل خلال أيام لا أسابيع."],
    cityTitle: "أنظمة الطلبات والحجوزات عبر واتساب في {city} | ordr.ae",
    cityDescription: "أنظمة طلبات وحجوزات ومبيعات عبر واتساب للأنشطة التجارية في {city}: مطاعم ومقاهٍ وبقالات ومتاجر وصالونات وملاعب بادل وفنادق وأكاديميات.",
    cityH1: "الطلبات والحجوزات عبر واتساب <em>في {city}.</em>",
    cityIndex: "اختر نوع نشاطك",
    guides: {
      label: "الأدلة",
      related: ["blog", "uae", "whatsapp-chatbot"],
      page: {
        title: "أدلة الطلبات والحجوزات والمبيعات عبر واتساب لأنشطة الإمارات",
        description: "أدلة عملية خطوة بخطوة لأنشطة الإمارات: تجهيز الطلبات والحجوزات والمبيعات عبر واتساب للمطاعم والمقاهي والبقالات والمتاجر والصالونات والملاعب والفنادق.",
        h1: "أدلة لإدارة نشاطك <em>عبر واتساب.</em>",
        lead: "أدلة عملية خطوة بخطوة لكل نوع من الأنشطة في الإمارات. يغطي كل دليل مهمة واحدة: تجهيز الرقم، وبناء القائمة أو التقويم، والتعامل مع الأسئلة التي يطرحها العملاء فعلاً.",
        sections: [
          { h: "كيف تستخدم هذه الأدلة", p: "ابدأ بالدليل الخاص بنوع نشاطك. كل دليل قصير ويغطي مهمة واحدة من البداية إلى النهاية، بالخطوات نفسها التي نتبعها عند تجهيز نشاط على ordr. وإذا كنت جديداً على منصة واتساب للأعمال فاقرأ أولاً <a href=\"{{guides/whatsapp-business-api-uae}}\">دليل واجهة واتساب للأعمال في الإمارات</a>." },
          { h: "تفضل أن تراه يعمل؟", p: "القراءة أبطأ من رؤية قائمتك أو تقويمك داخل محادثة. تواصل معنا وسنعرض عليك نسخة أولية مبنية ببياناتك خلال 48 ساعة." },
        ],
        faq: [
          ["هل هذه الأدلة لعملاء ordr فقط؟", "لا. أغلب النصائح تصلح لأي إعداد على واتساب. وحين تعتمد خطوة على ordr يذكر الدليل ذلك."],
          ["نوع نشاطي غير مذكور، فمن أين أبدأ؟", "ابدأ بالأدلة العامة، ثم اطلع على <a href=\"{{industries}}\">جميع القطاعات</a>. إذا كنت تبيع منتجات أو وقتاً فأحد النمطين سيناسبك."],
        ],
      },
    },
    blog: {
      label: "المدونة",
      related: ["guides", "uae", "industries"],
      page: {
        title: "مدونة ordr: الطلبات والحجوزات والمبيعات عبر واتساب في الإمارات",
        description: "كتابات مبسطة لأصحاب الأعمال في الإمارات عن البيع وخدمة العملاء عبر واتساب: مطاعم ومقاهٍ وبقالات ومتاجر وصالونات وملاعب وفنادق وغيرها.",
        h1: "ملاحظات عن إدارة الأعمال <em>عبر واتساب.</em>",
        lead: "مقالات قصيرة للملاك والمديرين في الإمارات: ما الذي يتغير حين تنتقل الطلبات والحجوزات إلى واتساب، وماذا يسأل العملاء، وما الذي يستحق وقتك.",
        sections: [
          { h: "عمّ نكتب", p: "نكتب عن العمل اليومي لنشاط يصل إليه عملاؤه عبر واتساب: ساعة الذروة، والرسالة المتأخرة، والسؤال الذي يتكرر أربعين مرة في اليوم. نلتزم بما نراه في الواقع ونتجنب الأرقام التي لا نستطيع الوقوف وراءها." },
          { h: "تبحث عن شرح خطوة بخطوة؟", p: "المدونة للأفكار. أما التعليمات ففي الأدلة، وكل دليل يشرح مهمة واحدة لكل نوع من الأنشطة." },
        ],
        faq: [
          ["كم مرة تنشرون؟", "حين يكون لدينا ما يفيد. ونحدّث الأدلة والمدونة مع تغير المنتج وقواعد واتساب."],
          ["هل يمكن اقتراح موضوع؟", "نعم. راسلنا عبر واتساب أو البريد الإلكتروني وأخبرنا بما تود أن نكتب عنه."],
        ],
      },
    },
    uae: {
      label: "مدن الإمارات",
      related: ["guides", "blog", "industries"],
      page: {
        title: "أنظمة الطلبات والحجوزات عبر واتساب في مدن الإمارات | ordr.ae",
        description: "ordr للأنشطة التجارية في دبي وأبوظبي والشارقة وعجمان ورأس الخيمة والفجيرة وأم القيوين والعين: طلبات وحجوزات ومبيعات عبر واتساب حسب المدينة.",
        h1: "ordr في كل إمارة، <em>مدينة مدينة.</em>",
        lead: "لا يطلب العملاء في دبي وأبوظبي والعين ولا يحجزون بالطريقة نفسها. اختر مدينتك ونوع نشاطك لترى كيف يناسب ordr طريقة عملائك في المراسلة.",
        sections: [
          { h: "نظام واحد وثماني مدن", p: "ordr هو المنتج نفسه في كل أنحاء الإمارات: مساعد على رقم واتساب الخاص بك يرد بالعربية والإنجليزية، ويستقبل الطلبات أو الحجوزات، ويحوّل المحادثة إلى فريقك عند الحاجة. وما يختلف بين المدن هو سلوك العملاء، وهذه الصفحات تصفه لكل مدينة." },
          { h: "مقرنا دبي والتجهيز عن بعد", p: "لا يحتاج التجهيز إلى زيارة ميدانية أياً كانت إمارتك. ترسل إلينا قائمتك أو خدماتك أو قائمة أسعارك، ونعود إليك بنسخة أولية تعمل. تواصل معنا لتحصل على عرض أولي خلال 48 ساعة، وابدأ العمل خلال أيام لا أسابيع." },
        ],
        faq: [
          ["هل تعملون مع أنشطة خارج دبي؟", "نعم. يعمل ordr في أي مكان في الإمارات، ويتم التجهيز عن بعد عبر واتساب ومكالمة."],
          ["لدينا فروع في أكثر من إمارة، فهل في ذلك مشكلة؟", "أخبرنا كيف تعمل فروعك عند تواصلك معنا، وسنعرض عليك كيف تُرتَّب الأرقام والقوائم والفرق لحالتك."],
        ],
      },
    },
    "whatsapp-automation": {
      label: "الذكاء الاصطناعي وأتمتة واتساب",
      related: ["whatsapp-chatbot", "guides", "industries"],
      groups: { start: "ابدأ من هنا", trust: "استخدم الذكاء الاصطناعي بثقة", growth: "اكسب عملاء أكثر", operate: "التشغيل اليومي", ordering: "حالات استخدام: الطلبات والحجوزات", services: "حالات استخدام: العيادات والفنادق والحصص والمتاجر", sales: "حالات استخدام: فرق المبيعات", b2b: "حالات استخدام: الشحن والعقارات وشركات الخدمات" },
      page: {
        title: "أتمتة واتساب في عصر الذكاء الاصطناعي: أدلة لأنشطة الإمارات",
        description: "كيف تستخدم أنشطة الإمارات أتمتة واتساب والمساعد الذكي للرد أسرع واستقبال الطلبات والحجوزات وكسب العملاء بثقة. أدلة واضحة لأصحاب الأعمال.",
        h1: "أتمتة واتساب في عصر الذكاء الاصطناعي، <em>بثقة.</em>",
        lead: "عملاؤك يراسلونك أصلاً. وصار بإمكان مساعد يعمل بالذكاء الاصطناعي أن يرد عليهم رداً سليماً، وأن يستقبل الطلب أو الحجز، وأن يحيل الأسئلة الصعبة إلى فريقك. تشرح هذه الأدلة كيف تستخدمه جيداً وكيف تبقى ممسكاً بزمام الأمور.",
        sections: [
          { h: "ما الذي تغطيه هذه السلسلة", p: "يجيب كل دليل عن سؤال واحد يطرحه صاحب العمل قبل أن يأتمن برنامجاً على عملائه: ما الذي يستطيعه المساعد فعلاً، وكيف يبقى دقيقاً، وكيف تختبره، وكيف تجلب العملاء إلى رقمك، وما الذي يتغير على فريقك. ابدأ بدليل <a href=\"{{guides/whatsapp-automation-in-the-ai-era}}\">أتمتة واتساب في عصر الذكاء الاصطناعي</a>، ثم اختر ما يناسب مرحلتك." },
          { h: "مكتوبة لأصحاب الأعمال لا للمهندسين", p: "لا تحتاج إلى خلفية تقنية لتتابع هذه الأدلة. نصف ما نراه حين نجهز الأنشطة على ordr، ونذكر الحدود بالوضوح نفسه الذي نذكر به الفوائد، ونترك الأرقام التي لا نستطيع الدفاع عنها. وأغلب النصائح تصلح أياً كان المزود الذي تختاره." },
          { h: "حالات استخدام حسب نوع النشاط", p: "تشرح المجموعات الأربع الأخيرة كيف تعمل الفكرة نفسها في سوبرماركت ومطعم وعيادة وفندق وصالون وشركة تجارية لديها فريق مبيعات، وفي شركات الشحن والعقارات والخدمات. ويذكر كل دليل أين تتوقف الأداة. إذا لم تجد نشاطك فاقرأ الأقرب إليه، أو اطلع على <a href=\"{{industries}}\">جميع القطاعات</a>." },
        ],
        faq: [
          ["ما المقصود بأتمتة واتساب؟", "هي برنامج يرد عنك على رقم واتساب للأعمال. ومع مساعد يعمل بالذكاء الاصطناعي يستطيع أن يجري محادثة عادية، وأن يكمل الطلب أو الحجز داخل المحادثة، وأن يحوّلها إلى فريقك حين يلزم شخص."],
          ["هل أحتاج إلى موظفين تقنيين لاستخدامها؟", "لا. تزودنا بقائمتك أو خدماتك أو قائمة أسعارك وتحدد ما يتولاه المساعد. نتولى نحن التجهيز، ويرد فريقك من صندوق وارد مشترك حين يحتاج إلى التدخل."],
          ["كيف أراها ببيانات نشاطي؟", "استخدم النموذج في آخر هذه الصفحة أو راسلنا عبر واتساب. سنعرض عليك نسخة أولية مبنية ببياناتك خلال 48 ساعة، وتبدأ أغلب الأنشطة العمل خلال أيام."],
        ],
      },
    },
    home: {
      label: "الأدلة والمدونة",
      h2: "تعرّف كيف يعمل لنشاط مثل نشاطك.",
      intro: "أدلة خطوة بخطوة ومقالات قصيرة لكل نوع من الأنشطة، وصفحة لمدينتك.",
      cards: [
        ["whatsapp-automation", "spark", "الذكاء الاصطناعي والأتمتة", "كيف تستخدم أتمتة واتساب في عصر الذكاء الاصطناعي وتكسب العملاء بثقة."],
        ["guides", "book", "الأدلة", "كيف تجهز الطلبات والحجوزات والمبيعات عبر واتساب، مهمة بعد مهمة."],
        ["blog", "pen", "المدونة", "ما الذي يتغير حين يطلب العملاء ويحجزون بالرسائل."],
        ["uae", "pin", "مدن الإمارات", "كيف يناسب ordr نشاطك في كل إمارة."],
      ],
      cities: "مدينتك:",
    },
  },
};
