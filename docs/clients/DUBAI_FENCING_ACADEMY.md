# Dubai Fencing Academy: onboarding plan

Status: 2026-12-04. The plan below was approved and steps 1 and 2 are **built** on the branch
`claude/academy-classes` (not merged, not deployed). Nothing is set up for the client yet. See
section 0 for what exists and what is still open.

The academy wants our WhatsApp booking product. This plan says what we know about them, what
the product can do for an academy today, what it cannot, and how to get them live.

## 0. Build status

Built, tested and pushed on `claude/academy-classes`:

| Part | What it does |
|---|---|
| Academy business type | Trial sessions and private lessons booked with a coach and confirmed on the spot. Pick "Academy classes and lessons" in Admin › New merchant; a demo fencing academy comes with it. |
| Group classes | A weekly timetable per class with places, coach, age group and level. Customers book one session at a time for a named participant (their child or themselves). |
| Waiting list | A full class offers the waiting list. When a place frees, or staff make the class bigger, the first person waiting gets it and a WhatsApp message. |
| Passes | Packs of sessions and unlimited passes. Staff record the sale; booking takes a session, cancelling in time gives it back. |
| Attendance | Each session lists its participants with the parent's number and pass. Staff tick who came. |
| Messages | Reminders a day and two hours before. Cancelling a session tells everyone booked, with the reason. |
| WhatsApp | The assistant books classes in conversation. The menu does the same step by step: class, session, who it is for. |
| Staff screens | Classes: This week, Timetable, Participants, Passes and rules. The Calendar shows a coach's classes next to their private lessons. |
| Public page | Lists classes with their weekly times and prices, with a button that opens the WhatsApp chat. |

Changed from the plan: steps 1 and 2 were built together, so the academy does not need the
interim "request a class, staff confirm by hand" stage. Step 3 (paying online) is still open.

Still open before the client goes live:

1. Merge and deploy. The database change is additive (new tables, two migrations).
2. Everything in section 4 from task 1 onwards: the discovery call, the number, Meta
   verification, their real programs and prices.
3. Submit the class message template to Meta for approval (Settings › WhatsApp templates). Until
   it is approved, "a place freed up" and "session cancelled" only reach customers who wrote in
   the last 24 hours.
4. A live test of the assistant with a real model. Here it was tested with scripted model
   answers, which proves the tools and rules but not how well it converses.
5. Have a native speaker read the Arabic menu texts.

Not built, in the order I would do them:

1. **Term enrolment.** Today each session is booked on its own. Academies usually sell a term
   ("every Monday and Wednesday until March"). Needs their answer to question 6.
2. **Paying for a pass online.** Blocked on the payment gateway decision.
3. **Closing several dates at once** (Eid, school holidays). Today staff cancel session by session.
4. **Reports**: attendance per class and per child, passes sold, no-shows, trial to member.
5. **Pass running low** message to the parent ("one session left").

## 1. What we know

From public pages only. Their Instagram profile could not be read directly (it refuses automated
visits), so the Instagram facts come from its search-result summary.

| Fact | Source |
|---|---|
| Name: Dubai Fencing Academy | Instagram, directory listings |
| Sabre, épée and foil | Instagram bio. One directory lists sabre and épée only. |
| Venue: Danube Sports World, Al Habtoor City, Dubai | DXB Sports District directory, Instagram bio |
| Phone +971 55 656 4814, email info@dubaifencing.ae | DXB Sports District directory |
| About 1,450 Instagram followers, 133 posts | Instagram |
| Described as a member of the UAE Fencing Federation, for all age groups | Sporology listing summary |
| Their website dubaifencing.ae is an empty server page | Checked directly |

Two things follow from this:

- **They have no working website.** The page we give every customer (`<name>.ordr.ae`) would be
  their first real web presence, and it is part of what we are selling them.
- **Do not confuse them with MK Fencing Academy**, an older and larger school at Hamdan Sports
  Complex that was once called Dubai Fencing Club.

We do not know their programs, timetable, prices, coaches, how they take bookings today, or how
they take payment. Section 6 lists the questions.

## 2. How an academy sells, and what the product does today

An academy sells four things. The product handles two of them well today.

| What the academy sells | Today | Notes |
|---|---|---|
| Answers: prices, ages, timetable, location, what to wear | Yes | The assistant answers from the facts and catalog we load, in Arabic and English, including voice notes. This is most of an academy's WhatsApp traffic. |
| A trial session or assessment | Yes | A bookable service with a coach, real availability, reminders a day and two hours before. |
| Private lessons with a coach | Yes | The customer picks a coach or "whoever is free", then a time. Reschedule and cancel in the chat. |
| Hire of a piste for open practice | Yes | Works like court booking, if they offer it. |
| A seat in a group class | **No** | The engine books one customer per coach per time slot. It has no class with 12 seats. |
| A term, a month or a pack of sessions | **No** | No enrolment, packages or credits. |
| Paying online, deposits | **No** | Payment is at the venue. A real payment gateway has not been chosen. |

Other gaps that matter for an academy:

- **The child is not the customer.** WhatsApp identifies the parent. The booking has a free-text
  note, but no participant record with a name, age, level or weapon, and no way to hold two
  children under one parent.
- **No attendance list** for a coach, no waiting list, no make-up classes.
- **No broadcast**, such as "tonight's class is cancelled", to everyone in a class.
- **The existing verticals are named salon and sports (courts).** An academy fits neither label:
  it books people like a salon but confirms on the spot like a court.

What already works in its favour: handover to staff with alerts when the assistant cannot help,
a shared inbox, a calendar per coach, photos in the chat, and a public page with a WhatsApp
button.

## 3. Recommended approach

Go live in two steps instead of waiting for everything.

### Step 1: live in about one to two weeks, mostly setup

The assistant becomes the academy's front desk on WhatsApp:

- Answers every routine question from their real programs, prices and timetable.
- Books trial sessions and private lessons into the coaches' calendars.
- For group class enrolment, collects the child's name, age, experience and preferred days,
  then hands the conversation to staff with a WhatsApp alert. Staff confirm and take payment
  as they do today.
- Gives them a public page at their own `ordr.ae` address, and a QR code and Instagram link
  that open the WhatsApp chat.

One small build is needed: an **academy vertical**. It is the existing booking engine with the
right words ("coach", "lesson", "trial") and bookings confirmed on the spot. About two days
including a demo academy and tests.

This step is honest with the client: group classes are requested through the assistant and
confirmed by a person.

### Step 2: group classes, about two to three weeks of build

This is the real product gap, and it would serve every academy, gym and studio after this one.

- **Class timetable**: a program (Kids Foil Beginners), its weekly sessions, the coach and the
  number of seats.
- **Participants**: children or adults under one WhatsApp number, with name, birth year, level
  and weapon.
- **Booking a seat**, with a waiting list when the class is full.
- **Packs and terms**: ten sessions, a month, a term, with what is left visible to parent and
  staff.
- **Attendance**: a list per class that the coach ticks on a phone.
- **Class messages**: a cancellation or change sent to everyone booked.

### Step 3: online payment

Blocked on choosing a payment gateway, which is still open from earlier work. Until then
parents pay at the venue or by the academy's own bank transfer or payment link.

## 4. Getting them live: the checklist

| # | Task | Who | Notes |
|---|---|---|---|
| 1 | Discovery call using section 6 | You | 30 to 45 minutes |
| 2 | Decide the WhatsApp number | Client | See the warning below |
| 3 | Meta business verification and display name | Client, with our help | Can take days. Start first. |
| 4 | Create the academy in Admin | Us | Academy vertical, a number from our pool or theirs |
| 5 | Load programs, prices, coaches and their hours | Us, from their material | They can edit it afterwards |
| 6 | Load the facts: address, map link, parking, what to wear, age rules, policies | Us | |
| 7 | Submit the reminder and alert message templates to Meta | Us | Needs approval before reminders work after 24 hours |
| 8 | Staff logins and the numbers to alert on handover | Us and client | Up to five alert numbers |
| 9 | Publish their page and make the QR code and Instagram link | Us | |
| 10 | Test with scripted conversations in both languages | Us, then client | Trial booking, private lesson, reschedule, cancel, class enquiry, complaint |
| 11 | Soft launch on the QR code only, then the Instagram link | Client | One week |
| 12 | Review the first two weeks | Both | See section 5 |

**The number warning.** If they want to keep their current WhatsApp number, it has to move to
the WhatsApp Business Platform. It then stops working in the WhatsApp app on their phone, and
staff reply from our inbox instead. Their chat history does not come across. Many businesses
prefer a new number for the assistant and keep the old one for staff. They must choose knowing
this.

## 5. How we will know it works

Measured over the first two weeks after launch:

- Share of conversations the assistant finishes without a person.
- Trial sessions booked through WhatsApp, and how many turned up.
- Median time to first reply, including evenings and weekends.
- Number of handovers, and how long staff took to answer them.
- Questions the assistant could not answer, to add to its facts.

## 6. Questions for the client

Programs and timetable:

1. Which programs do you run, for which ages and levels, and which weapons?
2. What is the weekly timetable, and how many students fit in each class?
3. Do you offer trial sessions? Free or paid, how long, with which coach?
4. Do you offer private lessons? With which coaches, at what times and price?
5. Do you run camps, competitions squads, school programs or birthday parties?

Selling and paying:

6. How do you sell: per session, packs, monthly, per term? What are the prices?
7. Is there a registration fee? Is equipment included, hired or sold?
8. How do parents pay today: cash, card at the venue, bank transfer, a payment link?
9. What are the rules for cancelling, missing a class and making one up?

Operations:

10. How do people reach you today, and who answers? How many messages a day?
11. Which WhatsApp number do you use now, and is it WhatsApp Business?
12. Who are the coaches, and what hours does each work?
13. Do you have one venue or more? Do your hours change in Ramadan or summer?
14. What do you use to track students and attendance now: a spreadsheet, an app, paper?
15. Which languages do parents write in?

Data and brand:

16. Do you have a Meta Business account and a trade licence for verification?
17. What do you need to know about a child before a first class? Any medical question?
18. Do you have a logo, photos and a short description we can use on your page?

## 7. Decisions for us

1. **Sell step 1 now, or wait for group classes?** Recommended: sell step 1 now and tell them
   plainly that class seats are confirmed by staff until step 2.
2. **Build the academy vertical?** Recommended: yes. It is two days and reusable.
3. **Build group classes as a product?** Recommended: yes, after the discovery call confirms
   what they need. It opens gyms, studios, swim schools and tutoring centres.
4. **What we charge them.** No price list exists yet for any product.
5. **Children's data.** We would hold names and ages of minors. Recommended: collect the least
   we need, from the parent, with the consent wording reviewed before launch.

## 8. Risks

- **Expectations.** "Booking system" may mean class management to them. The discovery call
  must settle this before a price is quoted.
- **Meta verification** can delay the launch by a week or more. Start it on day one.
- **The 24-hour rule.** WhatsApp only allows free-form replies within 24 hours of the
  customer's last message. Reminders outside that window need approved templates.
- **Thin public information.** Everything in section 1 should be confirmed on the call.
