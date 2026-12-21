// One entry per UAE city in the library. `areas` are real neighbourhoods, used in example chats and area lists.
// `kinds` holds one paragraph per way of selling (ordering, booking, sales) and `faq` one question for each.
// Keep these to what is commonly known about a city: no figures, no claims about laws or licences.

export const cities = [
  {
    id: "dubai",
    en: {
      name: "Dubai",
      areas: ["Deira", "Bur Dubai", "Al Karama", "Business Bay", "Dubai Marina", "JLT", "Al Barsha", "Jumeirah", "Mirdif", "Dubai Silicon Oasis"],
      intro: "Dubai customers are used to getting an answer in minutes, at any hour, in whichever language they write. These pages show how ordr handles WhatsApp orders, bookings and sales enquiries for each kind of business in the city.",
      kinds: {
        ordering: { h: "Ordering in Dubai", p: "Dubai orders come late, in many languages, and from people who expect a reply before they open a delivery app instead. A shop in Al Karama and a kitchen in Business Bay serve very different crowds, but both get the same question all evening: are you open, and can you deliver to my building? ordr answers that from your real hours and delivery fee, so the order arrives complete." },
        booking: { h: "Booking in Dubai", p: "Dubai residents book around long working days and heavy traffic, so most requests arrive in the evening or at the last minute. Visitors add another stream, and they often write in a language your front desk does not speak. ordr checks your real availability at any hour and confirms in the same chat, so a late message still becomes a booking." },
        sales: { h: "Selling to businesses in Dubai", p: "Dubai trade moves through Deira, Al Quoz, Ras Al Khor and Jebel Ali, and a field agent may visit sites in several of them in one day. Enquiries get lost between the visit and the office. With ordr the agent sends the visiting card or a voice note on WhatsApp from the car, and the customer record and the quotation are started before the next stop." },
      },
      faq: {
        ordering: ["Can I set different delivery fees for different parts of Dubai?", "Today you set one delivery fee for the shop, and customers choose delivery or pickup. If you need a fee per area, tell us when you contact us and we will show you the options."],
        booking: ["Can tourists in Dubai book in other languages?", "The assistant answers in Arabic and English and follows the language of the customer's last message. For other languages it does its best with what the customer writes, and your team can step in from the inbox at any time."],
        sales: ["Our agents cover all of Dubai. Can each one see only their own customers?", "Yes. Field agents see their own customers and quotations, and managers see the whole team. You set who is a manager in Settings."],
      },
    },
    ar: {
      name: "دبي",
      areas: ["ديرة", "بر دبي", "الكرامة", "الخليج التجاري", "دبي مارينا", "أبراج بحيرات جميرا", "البرشاء", "جميرا", "مردف", "واحة دبي للسيليكون"],
      intro: "اعتاد العملاء في دبي أن يصلهم الرد خلال دقائق، في أي ساعة، وباللغة التي يكتبون بها. تعرض هذه الصفحات كيف يتعامل ordr مع طلبات واتساب والحجوزات واستفسارات المبيعات لكل نوع من الأنشطة في المدينة.",
      kinds: {
        ordering: { h: "الطلبات في دبي", p: "تصل الطلبات في دبي في وقت متأخر وبلغات كثيرة، ومن عملاء ينتظرون الرد قبل أن يفتحوا تطبيق توصيل بدلاً منك. محل في الكرامة ومطبخ في الخليج التجاري يخدمان جمهورين مختلفين، لكن السؤال نفسه يتكرر طوال المساء: هل أنتم فاتحون؟ وهل توصلون إلى بنايتي؟ يجيب ordr من ساعات عملك ورسوم توصيلك الفعلية، فيصل الطلب مكتملاً." },
        booking: { h: "الحجوزات في دبي", p: "يحجز سكان دبي بين ساعات عمل طويلة وزحام مروري، فتصل أغلب الطلبات مساءً أو في اللحظة الأخيرة. ويضيف الزوار سيلاً آخر من الرسائل، وكثيراً ما يكتبون بلغة لا يتحدثها موظف الاستقبال. يتحقق ordr من التوفر الفعلي لديك في أي ساعة ويؤكد الحجز في المحادثة نفسها، فتتحول الرسالة المتأخرة إلى حجز." },
        sales: { h: "البيع للشركات في دبي", p: "تمر التجارة في دبي عبر ديرة والقوز ورأس الخور وجبل علي، وقد يزور المندوب مواقع في أكثر من منطقة في اليوم الواحد. وتضيع الاستفسارات بين الزيارة والمكتب. مع ordr يرسل المندوب بطاقة العمل أو رسالة صوتية عبر واتساب من سيارته، فيبدأ ملف العميل وعرض السعر قبل المحطة التالية." },
      },
      faq: {
        ordering: ["هل يمكن تحديد رسوم توصيل مختلفة لمناطق دبي؟", "حالياً تحدد رسوم توصيل واحدة للمتجر، ويختار العميل التوصيل أو الاستلام. إذا كنت تحتاج رسوماً لكل منطقة فأخبرنا عند تواصلك معنا لنعرض عليك الخيارات."],
        booking: ["هل يستطيع السياح في دبي الحجز بلغات أخرى؟", "يرد المساعد بالعربية والإنجليزية ويتبع لغة آخر رسالة من العميل. وفي اللغات الأخرى يبذل ما في وسعه مع ما يكتبه العميل، ويستطيع فريقك التدخل من صندوق الوارد في أي وقت."],
        sales: ["مندوبونا يغطون دبي كلها، فهل يرى كل مندوب عملاءه فقط؟", "نعم. يرى المندوب عملاءه وعروض أسعاره، ويرى المديرون الفريق كله. وتحدد من هو المدير من الإعدادات."],
      },
    },
  },
  {
    id: "abu-dhabi",
    en: {
      name: "Abu Dhabi",
      areas: ["Al Khalidiyah", "Al Reem Island", "Khalifa City", "Mohammed Bin Zayed City", "Al Raha Beach", "Yas Island", "Corniche", "Al Mushrif"],
      intro: "Abu Dhabi is spread across the island and a ring of mainland suburbs, so customers plan ahead and want a clear answer before they drive. These pages show how ordr handles WhatsApp orders, bookings and sales enquiries for each kind of business in the capital.",
      kinds: {
        ordering: { h: "Ordering in Abu Dhabi", p: "Distances shape ordering in Abu Dhabi. A family in Khalifa City or Mohammed Bin Zayed City wants to know whether you deliver that far before they choose anything, and island customers ask the same about pickup and parking. ordr answers from your own details, takes the full order with the address, and keeps the customer updated so nobody has to call to ask where it is." },
        booking: { h: "Booking in Abu Dhabi", p: "Abu Dhabi customers tend to book ahead, often for the family and often for the weekend. Many work government hours, so messages arrive in the early afternoon and again late in the evening, when your front desk is busiest or closed. ordr answers both waves from your live availability and confirms every booking in writing, which matters when the drive is long." },
        sales: { h: "Selling to businesses in Abu Dhabi", p: "Business customers in Abu Dhabi are spread between the island, Mussafah and the newer mainland districts, and agents spend much of the day on the road between them. ordr lets an agent log an enquiry on WhatsApp straight after the meeting, warns them if the company is already a customer, and has the quotation waiting for approval before they are back at the office." },
      },
      faq: {
        ordering: ["We deliver to the mainland suburbs only on some days. Can the assistant explain that?", "Yes. Put it in your business details and the assistant tells customers the same thing. If a customer asks for something outside those details, the conversation is passed to your team."],
        booking: ["Can customers in Abu Dhabi book for several family members at once?", "A customer can make more than one booking in the same conversation, one after another, and each one gets its own confirmation."],
        sales: ["Can managers in Abu Dhabi approve discounts from their phone?", "Yes. When a quotation needs approval, the manager gets it on WhatsApp and in the dashboard, and can approve or reject it from either."],
      },
    },
    ar: {
      name: "أبوظبي",
      areas: ["الخالدية", "جزيرة الريم", "مدينة خليفة", "مدينة محمد بن زايد", "شاطئ الراحة", "جزيرة ياس", "الكورنيش", "المشرف"],
      intro: "تمتد أبوظبي بين الجزيرة وحزام من الضواحي في البر الرئيسي، فيخطط العملاء مسبقاً ويريدون إجابة واضحة قبل أن يقودوا سياراتهم. تعرض هذه الصفحات كيف يتعامل ordr مع طلبات واتساب والحجوزات واستفسارات المبيعات لكل نوع من الأنشطة في العاصمة.",
      kinds: {
        ordering: { h: "الطلبات في أبوظبي", p: "المسافات تحدد شكل الطلب في أبوظبي. تريد العائلة في مدينة خليفة أو مدينة محمد بن زايد أن تعرف هل توصل إليها قبل أن تختار شيئاً، ويسأل سكان الجزيرة السؤال نفسه عن الاستلام والمواقف. يجيب ordr من بياناتك أنت، ويأخذ الطلب كاملاً مع العنوان، ويبقي العميل على اطلاع فلا يتصل أحد ليسأل أين طلبه." },
        booking: { h: "الحجوزات في أبوظبي", p: "يميل العملاء في أبوظبي إلى الحجز المسبق، وغالباً للعائلة ولعطلة نهاية الأسبوع. ويعمل كثيرون بدوام حكومي، فتصل الرسائل بعد الظهر ثم في وقت متأخر من المساء، حين يكون الاستقبال في ذروة انشغاله أو مغلقاً. يرد ordr على الموجتين من التوفر الفعلي لديك ويؤكد كل حجز كتابةً، وهذا مهم حين تكون المسافة طويلة." },
        sales: { h: "البيع للشركات في أبوظبي", p: "يتوزع عملاء الشركات في أبوظبي بين الجزيرة ومصفح والمناطق الجديدة في البر الرئيسي، ويقضي المندوبون جزءاً كبيراً من يومهم على الطريق بينها. يتيح ordr للمندوب تسجيل الاستفسار عبر واتساب بعد الاجتماع مباشرة، وينبهه إذا كانت الشركة عميلاً مسجلاً، ويجهز عرض السعر للموافقة قبل عودته إلى المكتب." },
      },
      faq: {
        ordering: ["نوصل إلى ضواحي البر الرئيسي في أيام محددة فقط، فهل يوضح المساعد ذلك؟", "نعم. اكتب ذلك في بيانات نشاطك وسيخبر المساعد العملاء به. وإذا طلب العميل شيئاً خارج هذه البيانات تُحوَّل المحادثة إلى فريقك."],
        booking: ["هل يستطيع العميل في أبوظبي الحجز لعدة أفراد من العائلة؟", "يستطيع العميل إجراء أكثر من حجز في المحادثة نفسها، واحداً بعد الآخر، ولكل حجز تأكيده."],
        sales: ["هل يستطيع المديرون في أبوظبي الموافقة على الخصومات من الهاتف؟", "نعم. حين يحتاج عرض السعر إلى موافقة يصل إلى المدير عبر واتساب وفي لوحة التحكم، ويستطيع الموافقة أو الرفض من أي منهما."],
      },
    },
  },
  {
    id: "sharjah",
    en: {
      name: "Sharjah",
      areas: ["Al Nahda", "Al Majaz", "Al Khan", "Muwaileh", "Al Taawun", "Al Qasimia", "Rolla", "University City"],
      intro: "Sharjah is a city of families, students and commuters, and most of them message a business before they visit. These pages show how ordr handles WhatsApp orders, bookings and sales enquiries for each kind of business in Sharjah.",
      kinds: {
        ordering: { h: "Ordering in Sharjah", p: "Sharjah households order for the whole family, and many customers reach home late after the drive back from work. Around Muwaileh and University City the orders are smaller and come from students. In both cases the customer writes a list in one message and expects you to sort it out. ordr reads the message, finds each item in your catalogue and confirms the order with the total." },
        booking: { h: "Booking in Sharjah", p: "In Sharjah a booking is often a family decision: a mother books for her daughters, a father for his sons' training. Customers ask about ladies-only times, prices and location before they decide, and they ask in Arabic as often as in English. ordr answers those questions from your details and then makes the booking, so the conversation does not stall waiting for staff." },
        sales: { h: "Selling to businesses in Sharjah", p: "Sharjah's industrial areas hold thousands of workshops, traders and small factories, and they buy on relationships and quick prices. An agent who walks a row of units collects a pocketful of visiting cards by noon. ordr turns each card into a customer record from a WhatsApp photo and reminds the agent to follow up, so yesterday's visits are not forgotten." },
      },
      faq: {
        ordering: ["Many of our Sharjah customers send the order as a voice note. Does that work?", "Voice notes can be turned into text and answered like a typed message when speech to text is switched on for your number. We set that up with you."],
        booking: ["Can we show ladies-only hours to customers in Sharjah?", "Yes. Describe them in your business details or name the service accordingly, and the assistant explains them when a customer asks."],
        sales: ["Can agents add customers from the Sharjah industrial areas by photo?", "Yes. The agent sends a photo of the visiting card on WhatsApp and the assistant reads the name, company and phone number and checks whether the customer already exists."],
      },
    },
    ar: {
      name: "الشارقة",
      areas: ["النهدة", "المجاز", "الخان", "مويلح", "التعاون", "القاسمية", "الرولة", "المدينة الجامعية"],
      intro: "الشارقة مدينة العائلات والطلاب والموظفين المتنقلين، وأغلبهم يراسل النشاط التجاري قبل زيارته. تعرض هذه الصفحات كيف يتعامل ordr مع طلبات واتساب والحجوزات واستفسارات المبيعات لكل نوع من الأنشطة في الشارقة.",
      kinds: {
        ordering: { h: "الطلبات في الشارقة", p: "تطلب الأسر في الشارقة للعائلة كلها، ويصل كثير من العملاء إلى بيوتهم متأخرين بعد طريق العودة من العمل. وحول مويلح والمدينة الجامعية تكون الطلبات أصغر وتأتي من الطلاب. وفي الحالتين يكتب العميل قائمته في رسالة واحدة وينتظر منك أن ترتبها. يقرأ ordr الرسالة، ويجد كل صنف في الكتالوج، ويؤكد الطلب مع الإجمالي." },
        booking: { h: "الحجوزات في الشارقة", p: "الحجز في الشارقة قرار عائلي في أحيان كثيرة: أم تحجز لبناتها، وأب يحجز لتدريب أبنائه. يسأل العملاء عن أوقات السيدات والأسعار والموقع قبل أن يقرروا، ويسألون بالعربية بقدر ما يسألون بالإنجليزية. يجيب ordr عن هذه الأسئلة من بياناتك ثم يتم الحجز، فلا تتوقف المحادثة بانتظار موظف." },
        sales: { h: "البيع للشركات في الشارقة", p: "في المناطق الصناعية بالشارقة آلاف الورش والتجار والمصانع الصغيرة، وهم يشترون بالعلاقة وبالسعر السريع. والمندوب الذي يمر على صف من المحلات يجمع حفنة من بطاقات العمل قبل الظهر. يحوّل ordr كل بطاقة إلى ملف عميل من صورة على واتساب ويذكّر المندوب بالمتابعة، فلا تُنسى زيارات الأمس." },
      },
      faq: {
        ordering: ["كثير من عملائنا في الشارقة يرسلون الطلب برسالة صوتية، فهل يعمل ذلك؟", "يمكن تحويل الرسائل الصوتية إلى نص والرد عليها كالرسائل المكتوبة عند تفعيل تحويل الكلام إلى نص لرقمك. ونجهز ذلك معك."],
        booking: ["هل يمكن توضيح أوقات السيدات للعملاء في الشارقة؟", "نعم. اكتبها في بيانات نشاطك أو سمِّ الخدمة بما يدل عليها، وسيشرحها المساعد حين يسأل العميل."],
        sales: ["هل يستطيع المندوبون إضافة عملاء المناطق الصناعية في الشارقة بالصورة؟", "نعم. يرسل المندوب صورة بطاقة العمل عبر واتساب فيقرأ المساعد الاسم والشركة ورقم الهاتف ويتحقق هل العميل مسجل من قبل."],
      },
    },
  },
  {
    id: "ajman",
    en: {
      name: "Ajman",
      areas: ["Al Nuaimiya", "Al Rashidiya", "Al Rawda", "Ajman Corniche", "Al Mowaihat", "Al Hamidiya", "Al Jurf"],
      intro: "Ajman is compact and personal: customers know the shop, the shop knows the customers, and nearly everything is arranged on WhatsApp. These pages show how ordr handles orders, bookings and sales enquiries for each kind of business in Ajman.",
      kinds: {
        ordering: { h: "Ordering in Ajman", p: "In Ajman the neighbourhood shop is still the first choice, and regulars order by message without thinking of it as online shopping. That works until one phone is holding forty chats at dinner time. ordr keeps the personal feel of the number your customers already have, answers every chat at once, and puts each order on a board your team can work through." },
        booking: { h: "Booking in Ajman", p: "Ajman businesses run on regulars who come back every few weeks, and on families who arrange everything in one chat. A missed message usually means the customer walks to the next place down the road. ordr replies straight away with what is really available and confirms the booking in writing, so regulars keep coming back to you." },
        sales: { h: "Selling to businesses in Ajman", p: "Ajman's workshops and traders around Al Jurf buy from the supplier who answers first with a clear price. Small sales teams there rarely have a back office to prepare quotations. ordr gives them one: the agent asks for a quotation on WhatsApp, the price list fills it in, and the manager approves any discount before it reaches the customer." },
      },
      faq: {
        ordering: ["We are a small shop in Ajman. Is this too much system for us?", "No. You can start with WhatsApp ordering alone: your catalogue, the assistant and one orders board that your team works from."],
        booking: ["Do our regular customers in Ajman need to install anything?", "No. They keep writing to your WhatsApp number as they do today. There is no app and no form."],
        sales: ["We have only two salespeople in Ajman. Does the approval step still make sense?", "It is a setting. You can require a manager's approval for discounts above a limit you choose, or switch the rule off."],
      },
    },
    ar: {
      name: "عجمان",
      areas: ["النعيمية", "الراشدية", "الروضة", "كورنيش عجمان", "المويهات", "الحميدية", "الجرف"],
      intro: "عجمان مدينة متقاربة وعلاقاتها شخصية: العميل يعرف المحل والمحل يعرف عملاءه، وكل شيء تقريباً يُرتَّب عبر واتساب. تعرض هذه الصفحات كيف يتعامل ordr مع الطلبات والحجوزات واستفسارات المبيعات لكل نوع من الأنشطة في عجمان.",
      kinds: {
        ordering: { h: "الطلبات في عجمان", p: "ما زال محل الحي هو الخيار الأول في عجمان، ويطلب الزبائن الدائمون برسالة دون أن يعدّوا ذلك تسوقاً إلكترونياً. وينجح ذلك إلى أن يحمل هاتف واحد أربعين محادثة وقت العشاء. يحافظ ordr على الطابع الشخصي للرقم الذي يعرفه عملاؤك، ويرد على كل المحادثات في وقت واحد، ويضع كل طلب على لوحة يتابعها فريقك." },
        booking: { h: "الحجوزات في عجمان", p: "تعتمد الأنشطة في عجمان على زبائن دائمين يعودون كل بضعة أسابيع، وعلى عائلات ترتب كل شيء في محادثة واحدة. والرسالة التي لا يُرد عليها تعني غالباً أن العميل ذهب إلى المحل المجاور. يرد ordr فوراً بما هو متاح فعلاً ويؤكد الحجز كتابةً، فيبقى زبائنك الدائمون معك." },
        sales: { h: "البيع للشركات في عجمان", p: "تشتري الورش والتجار حول الجرف في عجمان من المورد الذي يرد أولاً بسعر واضح. وفرق المبيعات الصغيرة هناك قلّما يكون لديها مكتب خلفي يجهز عروض الأسعار. يمنحها ordr هذا المكتب: يطلب المندوب عرض السعر عبر واتساب، فتُملأ بنوده من قائمة الأسعار، ويوافق المدير على أي خصم قبل وصوله إلى العميل." },
      },
      faq: {
        ordering: ["نحن محل صغير في عجمان، فهل هذا النظام أكبر من حاجتنا؟", "لا. يمكنك البدء بطلبات واتساب وحدها: الكتالوج والمساعد ولوحة طلبات واحدة يعمل منها فريقك."],
        booking: ["هل يحتاج زبائننا الدائمون في عجمان إلى تثبيت شيء؟", "لا. يواصلون الكتابة إلى رقم واتساب الخاص بك كما يفعلون اليوم. لا تطبيق ولا نموذج."],
        sales: ["لدينا مندوبان فقط في عجمان، فهل لخطوة الموافقة معنى؟", "هي إعداد تتحكم به. يمكنك اشتراط موافقة المدير على الخصومات التي تتجاوز حداً تختاره، أو إيقاف القاعدة."],
      },
    },
  },
  {
    id: "ras-al-khaimah",
    en: {
      name: "Ras Al Khaimah",
      areas: ["Al Nakheel", "Al Hamra", "Mina Al Arab", "Al Dhait", "Khuzam", "Al Marjan Island", "Julphar"],
      intro: "Ras Al Khaimah mixes a settled local community with a growing number of resort guests and new residents along the coast. These pages show how ordr handles WhatsApp orders, bookings and sales enquiries for each kind of business in the emirate.",
      kinds: {
        ordering: { h: "Ordering in Ras Al Khaimah", p: "Ras Al Khaimah has two kinds of customer: families in Al Dhait and Khuzam who have ordered from the same places for years, and newer residents and guests around Al Hamra and Mina Al Arab who are still finding where to buy. Both ask on WhatsApp first. ordr shows them what you sell and what it costs, in Arabic or English, and takes the order." },
        booking: { h: "Booking in Ras Al Khaimah", p: "Weekends bring visitors from the other emirates to the beaches and the mountains, and they book from the road. During the week the customers are residents with regular slots. ordr handles both without extra staff: it checks what is free, confirms on the spot, and keeps every booking in one place your team can see." },
        sales: { h: "Selling to businesses in Ras Al Khaimah", p: "Ras Al Khaimah has a long-standing building materials and manufacturing base, and its suppliers sell to contractors across the northern emirates. Agents cover long routes and many small accounts. ordr keeps every customer, visit and quotation in one place, and follow-up reminders reach the agent on WhatsApp, so a quotation sent on Monday is chased on Thursday." },
      },
      faq: {
        ordering: ["Can residents in the coastal communities of Ras Al Khaimah order in English while locals order in Arabic?", "Yes. The assistant follows each customer's language, and your catalogue can carry both Arabic and English names."],
        booking: ["Most of our Ras Al Khaimah bookings are at the weekend. Can the assistant cope with the rush?", "Yes. It answers every conversation at the same time and checks availability before it confirms, so the same time or room is not given to two customers."],
        sales: ["Our agents drive between emirates from Ras Al Khaimah. Does it work on the road?", "Yes. Everything the agent needs is in WhatsApp: adding a customer, asking for a quotation and getting follow-up reminders."],
      },
    },
    ar: {
      name: "رأس الخيمة",
      areas: ["النخيل", "الحمرا", "ميناء العرب", "الظيت", "خزام", "جزيرة المرجان", "جلفار"],
      intro: "تجمع رأس الخيمة بين مجتمع محلي مستقر وعدد متزايد من نزلاء المنتجعات والسكان الجدد على الساحل. تعرض هذه الصفحات كيف يتعامل ordr مع طلبات واتساب والحجوزات واستفسارات المبيعات لكل نوع من الأنشطة في الإمارة.",
      kinds: {
        ordering: { h: "الطلبات في رأس الخيمة", p: "في رأس الخيمة نوعان من العملاء: عائلات في الظيت وخزام تطلب من الأماكن نفسها منذ سنوات، وسكان جدد ونزلاء حول الحمرا وميناء العرب ما زالوا يبحثون أين يشترون. وكلاهما يسأل عبر واتساب أولاً. يعرض ordr عليهم ما تبيعه وأسعاره، بالعربية أو الإنجليزية، ويأخذ الطلب." },
        booking: { h: "الحجوزات في رأس الخيمة", p: "تجلب عطلة نهاية الأسبوع زواراً من الإمارات الأخرى إلى الشواطئ والجبال، وهم يحجزون وهم على الطريق. وفي أيام الأسبوع يكون العملاء من السكان أصحاب المواعيد الثابتة. يتعامل ordr مع الفئتين دون موظفين إضافيين: يتحقق مما هو متاح، ويؤكد فوراً، ويحفظ كل الحجوزات في مكان واحد يراه فريقك." },
        sales: { h: "البيع للشركات في رأس الخيمة", p: "في رأس الخيمة قاعدة عريقة لمواد البناء والصناعة، ويبيع موردوها للمقاولين في الإمارات الشمالية كلها. يغطي المندوبون مسارات طويلة وحسابات صغيرة كثيرة. يحفظ ordr كل عميل وزيارة وعرض سعر في مكان واحد، وتصل تذكيرات المتابعة إلى المندوب عبر واتساب، فعرض السعر المرسل يوم الاثنين يُتابَع يوم الخميس." },
      },
      faq: {
        ordering: ["هل يستطيع سكان المجمعات الساحلية في رأس الخيمة الطلب بالإنجليزية والسكان المحليون بالعربية؟", "نعم. يتبع المساعد لغة كل عميل، ويمكن أن يحمل الكتالوج الأسماء بالعربية والإنجليزية."],
        booking: ["أغلب حجوزاتنا في رأس الخيمة في عطلة نهاية الأسبوع، فهل يتحمل المساعد الضغط؟", "نعم. يرد على كل المحادثات في وقت واحد ويتحقق من التوفر قبل التأكيد، فلا يُعطى الوقت نفسه أو الغرفة نفسها لعميلين."],
        sales: ["مندوبونا يتنقلون بين الإمارات انطلاقاً من رأس الخيمة، فهل يعمل النظام على الطريق؟", "نعم. كل ما يحتاجه المندوب موجود في واتساب: إضافة عميل وطلب عرض سعر واستلام تذكيرات المتابعة."],
      },
    },
  },
  {
    id: "fujairah",
    en: {
      name: "Fujairah",
      areas: ["Al Faseel", "Merashid", "Sakamkam", "Dibba Al Fujairah", "Al Aqah", "Mirbah"],
      intro: "Fujairah sits on the east coast, with a close-knit local community and a steady flow of weekend visitors to its beaches. These pages show how ordr handles WhatsApp orders, bookings and sales enquiries for each kind of business in Fujairah.",
      kinds: {
        ordering: { h: "Ordering in Fujairah", p: "Fujairah businesses serve a town where people know each other, plus visitors who arrive on Friday and leave on Sunday. Regulars message their order as they always have. Visitors ask what you sell, where you are and whether you deliver to a hotel in Al Aqah. ordr answers both from your details and takes the order, so weekend volume does not swamp your team." },
        booking: { h: "Booking in Fujairah", p: "Much of Fujairah's booked business is leisure: a day at the beach, a dive, a treatment, a court, a room. Visitors decide late and message several places at once, and the first clear answer usually wins. ordr replies in seconds with real availability and confirms the booking in the chat, including messages that arrive while your team is with customers." },
        sales: { h: "Selling to businesses in Fujairah", p: "Suppliers in Fujairah often cover the whole east coast with a very small team, and the owner is frequently the sales manager too. ordr takes the paperwork off them: customers are created from a WhatsApp message, quotations come from the price list, and a short summary of the team's day reaches the manager on WhatsApp." },
      },
      faq: {
        ordering: ["Can hotel guests in Fujairah order from us on WhatsApp?", "Yes. Anyone can write to your number. The assistant shows your catalogue, takes the order and asks for the delivery details or offers pickup."],
        booking: ["Do weekend visitors to Fujairah get a written confirmation?", "Yes. Every booking is confirmed in the chat with its details and a booking number, whether the customer is a regular or a visitor."],
        sales: ["We are a small team in Fujairah. Do we need a separate CRM?", "No. Sales Desk has its own customer records built in, so you can stop keeping them in a spreadsheet."],
      },
    },
    ar: {
      name: "الفجيرة",
      areas: ["الفصيل", "مريشيد", "سكمكم", "دبا الفجيرة", "العقة", "مربح"],
      intro: "تقع الفجيرة على الساحل الشرقي، بمجتمع محلي مترابط وحركة مستمرة من زوار عطلة نهاية الأسبوع إلى شواطئها. تعرض هذه الصفحات كيف يتعامل ordr مع طلبات واتساب والحجوزات واستفسارات المبيعات لكل نوع من الأنشطة في الفجيرة.",
      kinds: {
        ordering: { h: "الطلبات في الفجيرة", p: "تخدم الأنشطة في الفجيرة مدينة يعرف أهلها بعضهم بعضاً، إضافة إلى زوار يصلون يوم الجمعة ويغادرون يوم الأحد. يرسل الزبائن الدائمون طلباتهم كما اعتادوا. أما الزوار فيسألون ماذا تبيع وأين موقعك وهل توصل إلى فندق في العقة. يجيب ordr الفئتين من بياناتك ويأخذ الطلب، فلا يغرق فريقك في ضغط نهاية الأسبوع." },
        booking: { h: "الحجوزات في الفجيرة", p: "أغلب الحجوزات في الفجيرة ترفيهية: يوم على الشاطئ، أو رحلة غوص، أو جلسة علاج، أو ملعب، أو غرفة. يقرر الزوار في وقت متأخر ويراسلون أكثر من مكان في آن واحد، ويفوز عادة صاحب أول إجابة واضحة. يرد ordr خلال ثوانٍ بالتوفر الفعلي ويؤكد الحجز في المحادثة، حتى للرسائل التي تصل وفريقك مشغول مع العملاء." },
        sales: { h: "البيع للشركات في الفجيرة", p: "يغطي الموردون في الفجيرة الساحل الشرقي كله بفريق صغير جداً في الغالب، وكثيراً ما يكون المالك هو مدير المبيعات أيضاً. يرفع ordr عنهم العمل الورقي: يُنشأ ملف العميل من رسالة واتساب، وتُبنى عروض الأسعار من قائمة الأسعار، ويصل ملخص قصير ليوم الفريق إلى المدير عبر واتساب." },
      },
      faq: {
        ordering: ["هل يستطيع نزلاء الفنادق في الفجيرة الطلب منا عبر واتساب؟", "نعم. يستطيع أي شخص مراسلة رقمك. يعرض المساعد الكتالوج ويأخذ الطلب ويسأل عن تفاصيل التوصيل أو يعرض الاستلام."],
        booking: ["هل يحصل زوار عطلة نهاية الأسبوع في الفجيرة على تأكيد مكتوب؟", "نعم. يُؤكَّد كل حجز في المحادثة بتفاصيله ورقم الحجز، سواء كان العميل زبوناً دائماً أو زائراً."],
        sales: ["نحن فريق صغير في الفجيرة، فهل نحتاج إلى نظام عملاء منفصل؟", "لا. يتضمن Sales Desk سجلات العملاء، فيمكنك الاستغناء عن جدول البيانات."],
      },
    },
  },
  {
    id: "umm-al-quwain",
    en: {
      name: "Umm Al Quwain",
      areas: ["Al Salamah", "Al Raas", "Old Town", "Al Ramlah", "Falaj Al Mualla"],
      intro: "Umm Al Quwain is the quietest of the emirates, and its businesses live on repeat customers and word of mouth. These pages show how ordr handles WhatsApp orders, bookings and sales enquiries for each kind of business in Umm Al Quwain.",
      kinds: {
        ordering: { h: "Ordering in Umm Al Quwain", p: "In Umm Al Quwain a business may be the only one of its kind for some distance, and the same customers order every week. Owners usually answer WhatsApp themselves, between serving people at the counter. ordr takes over the routine part: it knows the catalogue and the prices, takes the order and the address, and leaves the owner to deal with the people in front of them." },
        booking: { h: "Booking in Umm Al Quwain", p: "Bookings in Umm Al Quwain come from residents of Al Salamah and Al Raas and from day visitors heading to the coast. Teams are small, so the person who takes bookings is often the person doing the work. ordr answers while they are busy, offers only what is really free, and records the booking for the team." },
        sales: { h: "Selling to businesses in Umm Al Quwain", p: "A supplier in Umm Al Quwain typically sells across Ajman, Sharjah and Ras Al Khaimah as well, with one or two people on the road. ordr keeps their customers and quotations out of personal phones and notebooks. If an agent leaves, the customer history stays with the company, and the manager can see what was promised to whom." },
      },
      faq: {
        ordering: ["I run the shop in Umm Al Quwain alone. Who handles the orders the assistant takes?", "You do, from one orders board on your phone or computer. The assistant takes the order while you are busy and you accept it when you are ready."],
        booking: ["What happens in Umm Al Quwain when the assistant cannot answer a question?", "It tells the customer a person will reply, alerts your team on WhatsApp, and keeps answering other customers in the meantime."],
        sales: ["Can we import our existing Umm Al Quwain customer list from Excel?", "Yes. You can import customers from a spreadsheet when you start and export them again whenever you like."],
      },
    },
    ar: {
      name: "أم القيوين",
      areas: ["السلمة", "الراس", "المدينة القديمة", "الرملة", "فلج المعلا"],
      intro: "أم القيوين أهدأ الإمارات، وتعيش أنشطتها على الزبائن الدائمين وعلى السمعة الطيبة. تعرض هذه الصفحات كيف يتعامل ordr مع طلبات واتساب والحجوزات واستفسارات المبيعات لكل نوع من الأنشطة في أم القيوين.",
      kinds: {
        ordering: { h: "الطلبات في أم القيوين", p: "قد يكون النشاط في أم القيوين الوحيد من نوعه على مسافة بعيدة، ويطلب منه العملاء أنفسهم كل أسبوع. ويرد أصحاب المحلات على واتساب بأنفسهم غالباً، بين زبون وآخر عند المحاسبة. يتولى ordr الجزء المتكرر: يعرف الكتالوج والأسعار، ويأخذ الطلب والعنوان، ويترك صاحب المحل لمن يقف أمامه." },
        booking: { h: "الحجوزات في أم القيوين", p: "تأتي الحجوزات في أم القيوين من سكان السلمة والراس ومن زوار اليوم الواحد المتجهين إلى الساحل. والفرق صغيرة، فمن يستقبل الحجوزات هو غالباً من ينفذ العمل. يرد ordr وهم مشغولون، ويعرض المتاح فعلاً فقط، ويسجل الحجز للفريق." },
        sales: { h: "البيع للشركات في أم القيوين", p: "يبيع المورد في أم القيوين عادة في عجمان والشارقة ورأس الخيمة أيضاً، بمندوب أو مندوبين على الطريق. يُبقي ordr عملاءهم وعروض أسعارهم خارج الهواتف الشخصية والدفاتر. فإذا غادر مندوب بقي سجل العميل لدى الشركة، ويستطيع المدير أن يرى ما وُعد به كل عميل." },
      },
      faq: {
        ordering: ["أدير المحل في أم القيوين وحدي، فمن يتابع الطلبات التي يأخذها المساعد؟", "أنت، من لوحة طلبات واحدة على هاتفك أو حاسوبك. يأخذ المساعد الطلب وأنت مشغول، وتقبله حين تكون جاهزاً."],
        booking: ["ماذا يحدث في أم القيوين حين لا يعرف المساعد إجابة سؤال؟", "يخبر العميل أن موظفاً سيرد عليه، وينبه فريقك عبر واتساب، ويواصل الرد على بقية العملاء في الأثناء."],
        sales: ["هل يمكن استيراد قائمة عملائنا في أم القيوين من إكسل؟", "نعم. يمكنك استيراد العملاء من جدول بيانات عند البدء وتصديرهم متى شئت."],
      },
    },
  },
  {
    id: "al-ain",
    en: {
      name: "Al Ain",
      areas: ["Al Jimi", "Al Mutarad", "Al Towayya", "Hili", "Zakher", "Al Maqam", "Town Centre"],
      intro: "Al Ain is a city of large family homes spread over wide, green neighbourhoods, and of students around its universities. These pages show how ordr handles WhatsApp orders, bookings and sales enquiries for each kind of business in Al Ain.",
      kinds: {
        ordering: { h: "Ordering in Al Ain", p: "Al Ain orders are large and Arabic first. A household in Al Towayya or Zakher orders for many people at once, often by voice note, and the drive to the shop is long enough that delivery is the default. ordr understands Arabic messages, builds the whole order in the chat, and confirms the address and the total before your team starts." },
        booking: { h: "Booking in Al Ain", p: "Al Ain customers are loyal and book the same services again and again, usually in Arabic and usually for more than one family member. Evenings are the busy time, after the heat and after work. ordr answers in Arabic from your live availability, books each person in turn, and confirms each booking in writing, so your team is not on the phone all evening." },
        sales: { h: "Selling to businesses in Al Ain", p: "Selling in Al Ain means long drives between farms, workshops, contractors and offices, and relationships that last for years. Customers expect the agent to remember what was agreed last time. ordr keeps that history against the customer, so any agent can see earlier quotations and notes before a visit, and can raise the next quotation on WhatsApp." },
      },
      faq: {
        ordering: ["Most of our Al Ain customers write in Gulf Arabic. Does the assistant understand it?", "It understands everyday Arabic as customers write it, replies in Arabic, and hands the conversation to your team if it is unsure what was meant."],
        booking: ["Can a customer in Al Ain cancel a booking by message?", "Yes. A customer can ask about a booking or cancel it in the same chat, and the time or room becomes available again straight away."],
        sales: ["Can an agent in Al Ain see a customer's earlier quotations before a visit?", "Yes. Each customer record holds its quotations, notes and follow-ups, and the agent can open it from the dashboard on a phone."],
      },
    },
    ar: {
      name: "العين",
      areas: ["الجيمي", "المطارد", "الطوية", "هيلي", "زاخر", "المقام", "وسط المدينة"],
      intro: "العين مدينة البيوت العائلية الواسعة والأحياء الخضراء الممتدة، ومدينة الطلاب حول جامعاتها. تعرض هذه الصفحات كيف يتعامل ordr مع طلبات واتساب والحجوزات واستفسارات المبيعات لكل نوع من الأنشطة في العين.",
      kinds: {
        ordering: { h: "الطلبات في العين", p: "الطلبات في العين كبيرة وبالعربية أولاً. يطلب البيت في الطوية أو زاخر لعدد كبير من الأفراد دفعة واحدة، وكثيراً برسالة صوتية، والمسافة إلى المحل طويلة فيصبح التوصيل هو الأصل. يفهم ordr الرسائل العربية، ويبني الطلب كاملاً في المحادثة، ويؤكد العنوان والإجمالي قبل أن يبدأ فريقك." },
        booking: { h: "الحجوزات في العين", p: "عملاء العين أوفياء ويحجزون الخدمات نفسها مرة بعد مرة، بالعربية غالباً ولأكثر من فرد في العائلة. والمساء هو وقت الذروة، بعد الحر وبعد الدوام. يرد ordr بالعربية من التوفر الفعلي لديك، ويحجز لكل فرد بدوره، ويؤكد كل حجز كتابةً، فلا يقضي فريقك المساء كله على الهاتف." },
        sales: { h: "البيع للشركات في العين", p: "البيع في العين يعني مسافات طويلة بين المزارع والورش والمقاولين والمكاتب، وعلاقات تدوم سنوات. وينتظر العميل من المندوب أن يتذكر ما اتُّفق عليه في المرة السابقة. يحفظ ordr هذا السجل في ملف العميل، فيرى أي مندوب عروض الأسعار والملاحظات السابقة قبل الزيارة، ويطلب العرض التالي عبر واتساب." },
      },
      faq: {
        ordering: ["أغلب عملائنا في العين يكتبون باللهجة الخليجية، فهل يفهمها المساعد؟", "يفهم العربية اليومية كما يكتبها العملاء ويرد بالعربية، ويحوّل المحادثة إلى فريقك إذا لم يتأكد من المقصود."],
        booking: ["هل يستطيع العميل في العين إلغاء حجزه برسالة؟", "نعم. يستطيع العميل السؤال عن حجزه أو إلغاءه في المحادثة نفسها، ويعود الوقت أو الغرفة متاحاً فوراً."],
        sales: ["هل يرى المندوب في العين عروض الأسعار السابقة للعميل قبل الزيارة؟", "نعم. يحمل ملف كل عميل عروض أسعاره وملاحظاته ومتابعاته، ويفتحه المندوب من لوحة التحكم على الهاتف."],
      },
    },
  },
];
