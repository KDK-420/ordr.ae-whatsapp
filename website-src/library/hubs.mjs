// Text for the library's hub pages (Guides, Blog, UAE cities), the city hub template, and the block on the home page.
// {city} is replaced with the city's name.

export const hubs = {
  en: {
    comma: ", ",
    general: "For every business",
    areasLine: "It works the same way across {city}, including",
    goLiveFaq: ["How quickly can a business in {city} go live?", "Contact us on WhatsApp or by email and we will show you a preview within 48 hours. Most businesses go live within days, not weeks."],
    cityTitle: "WhatsApp Ordering and Booking Systems in {city} | ordr.ae",
    cityDescription: "WhatsApp ordering, booking and sales systems for businesses in {city}: restaurants, cafés, groceries, shops, salons, padel courts, hotels and academies.",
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
    home: {
      label: "Guides and blog",
      h2: "Learn how it works for a business like yours.",
      intro: "Step-by-step guides and short articles for every business type, and a page for your city.",
      cards: [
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
    home: {
      label: "الأدلة والمدونة",
      h2: "تعرّف كيف يعمل لنشاط مثل نشاطك.",
      intro: "أدلة خطوة بخطوة ومقالات قصيرة لكل نوع من الأنشطة، وصفحة لمدينتك.",
      cards: [
        ["guides", "book", "الأدلة", "كيف تجهز الطلبات والحجوزات والمبيعات عبر واتساب، مهمة بعد مهمة."],
        ["blog", "pen", "المدونة", "ما الذي يتغير حين يطلب العملاء ويحجزون بالرسائل."],
        ["uae", "pin", "مدن الإمارات", "كيف يناسب ordr نشاطك في كل إمارة."],
      ],
      cities: "مدينتك:",
    },
  },
};
