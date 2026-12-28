# Runbook: conversational commerce and booking platform

What is real, what is mocked, how to run it, and how to verify it. Companion to
`docs/IMPLEMENTATION_PLAN.md` and the ADRs in `docs/ADRs/`.

## Run locally

```bash
pnpm install
pnpm build                       # packages first; the API resolves them from dist
# API in memory mode (no Postgres), retail demo tenant, slug "seed"
cd apps/api && STORAGE=memory SEED_BLUEPRINT_ID=retail SEED_TENANT_NAME="Demo Shop" \
  ANTHROPIC_API_KEY=sk-ant-... pnpm exec tsx src/main.ts
# Dashboard + public pages on :3001 (rewrites /merchant/* and /v1/* to the API)
cd apps/dashboard && pnpm dev
```

Open http://localhost:3001/chat/seed. `SEED_BLUEPRINT_ID=salon` gives the booking demo instead.
Without `ANTHROPIC_API_KEY` the agent is off and web chat falls back to the guided flow (for
retail that is a "team will reply" handoff), which is the documented degraded mode.

With Postgres: set `DATABASE_URL`, run `pnpm exec prisma migrate deploy` and `pnpm exec prisma db seed`
in `apps/api`, start the API (`tsx src/main.ts`) and the worker (`tsx src/worker.ts`).

## Verify

| Check | Command |
| --- | --- |
| Package tests | `pnpm -r --filter './packages/*' test` |
| Postgres locally without Docker | `pg_ctlcluster 16 main start`, `createdb ordr_test`, then `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/ordr_test?schema=public pnpm --filter @ordr/api exec prisma migrate deploy` |
| API unit + e2e (in memory) | `pnpm --filter @ordr/api test` |
| Postgres integration (row locks, holds, stock, isolation) | `DATABASE_URL=... pnpm --filter @ordr/api test:integration` |
| Typecheck everything | `pnpm typecheck` |

The acceptance list from the PRD maps to: `test/webchat.e2e.test.ts` (anonymous sessions,
idempotent client message ids, tenant isolation, memory consent and withdrawal, memory off,
handoff), `test/commerce.e2e.test.ts` (live pricing, stock reservation, signed webhooks, replay,
amount mismatch, failed and expired payments releasing stock), `src/ai/anthropic.agent.test.ts`
(hold → confirm, stale and foreign holds, commerce tools, memory tools with the sensitive-data
deny list) and `test/integration/commerce-holds.test.ts` (concurrent holds under the resource
lock, conditional stock decrements, tenant scoping of every new table).

## Public endpoints (no merchant login)

| Endpoint | Purpose |
| --- | --- |
| `POST /v1/chat/sessions` `{slug, name?, language?}` | Anonymous session for the tenant behind `slug`; returns `token` once |
| `GET /v1/chat/sessions/:id` (Bearer token) | Thread and status (`bot` or `human`) |
| `POST /v1/chat/sessions/:id/messages` `{text, clientMessageId?}` | Sends a message, returns the thread with the reply |
| `GET /v1/pay/:intent` | Checkout page data (amount, items, state) |
| `POST /v1/pay/:intent/simulate` `{outcome?: "fail"}` | Mock provider only: produces the signed webhook |
| `POST /v1/webhooks/payments/:provider` | Provider webhook, verified from the raw body |
| `/v1/shop/:slug/...` | Grocery shopping site: catalogue, basket, shopping list, checkout, tracking (see Grocery) |

Pages: `/chat/<tenant-slug>` (web chat), `/pay/<intent>` (hosted checkout).

## Sports courts (blueprint `sports`)

Courts run on the same booking engine as the salon. A court is a resource of type `asset` with
weekly hours; each sport and duration is an offering with its own price; `skills` keep padel on
the padel courts. The state machine starts at `confirmed`, so a booking needs no staff approval
and the customer's confirmation carries the address and map link. `settings.resourceNoun: "court"`
switches the wording ("on Padel Court 1", "Any free court"). Seed the demo venue with
`SEED_BLUEPRINT_ID=sports` or pick it in Admin › New merchant. Not built: peak and off-peak
prices (one price per offering), recurring bookings, player counts, deposits and split payments.

## Academies and group classes (blueprint `academy`)

An academy takes two kinds of booking. A **trial or private lesson** is an appointment with a
coach on the salon's booking engine, confirmed on the spot. A **group class** is a place in one
session of a weekly timetable, with limited places.

- **Where things live.** A class is a catalog offering of type `class` (name, price of one
  session). Its weekly times are `ClassSchedule` rows (weekday, start, length, places, coach, age
  group, level). A session is a schedule plus a local date, written `scheduleId@YYYY-MM-DD`; it has
  no row of its own. A place is a `ClassBooking`, not an order, so class places do not appear
  under Orders. The people who attend are `ClassParticipant` rows under the WhatsApp customer
  (a parent with two children has two). Code: `apps/api/src/classes`.
- **Where staff see a class place.** Under Classes (the session's list of participants and
  Participants). On the Calendar a class is a dashed block on its coach's column reading
  "Class · 4 of 12 booked"; it opens that session's list (`/classes?session=<scheduleId>@<date>`).
  The Calendar's header counts both: "2 bookings · 6 class places". A class with no coach on the
  calendar is drawn in the last column. The Calendar has two views, Day and Month: the month
  lists each day's bookings (and "3 classes" for a day with group classes); a day opens the day
  view and a booking opens its details. The view is remembered per device, and an events
  business starts on the month.
- **Did the assistant really book it?** The assistant writes its own confirmation, so check what
  it did, not what it said. Every reply records the tools it ran (`AgentRun.tools`); for the ones
  that change something (hold, confirm, book a class place, cancel, hand over) the outcome is
  kept too. The inbox shows them above the reply: "Assistant · Book a class place: Booked: a place
  in Kids Foil Beginners, Mon 7 Dec, 17:00". A confirmation with no such line above it means
  nothing was booked. Replies from before this was added show the action without its outcome.
  Code: `apps/api/src/ai/actions.ts`.
- **Capacity.** `takeSeat` locks the schedule row (`SELECT ... FOR UPDATE`), counts the seats on
  that date and inserts "booked" or "waitlisted" in one transaction. A partial unique index stops
  the same participant holding two live places in one session. When a place frees, or staff give
  the class more places, the longest waiting participant moves up and gets a WhatsApp message.
- **Demo academy.** Admin › New merchant › Academy, with "Load the demo catalog" ticked, gives the
  timetable, two coaches and three passes. The extra tick "Add sample families, passes and class
  bookings" also loads 11 made-up families (17 participants) with last week's attendance and the
  next two weeks' places, one class full with a waiting list. The sample families have no phone
  number and no reminders are queued, so nothing is ever sent to them. Untick it for a real academy.
- **One winner.** Cancelling a place, releasing it when a session is called off, attaching a pass
  and marking attendance all write "only if the place is still in the state I read"
  (`updateBooking(..., ifStatus)`). Of two callers, one gets the row and acts (refund, message);
  the other gets nothing and stops. So a session is given back at most once, however many
  cancellations and call-offs overlap, and calling a session off twice is safe.
- **Changing a class time.** Pausing a time, or narrowing its dates, releases the upcoming places
  on the sessions that no longer run: the families are told and the sessions go back on their
  passes. Moving a time to another day or hour is refused while upcoming places are booked on it
  (add the new time and pause the old one). Making a class smaller never removes anyone.
- **Passes.** Staff record a sale on the participant (Classes › Participants). Payment is taken
  outside the system. Booking takes one session from a usable pass; cancelling before the cut-off
  gives it back; cancelling later, or not turning up, does not. Staff cancelling a whole session
  gives everyone's session back. A place that came off the waiting list inside the cut-off
  (`ClassBooking.promotedAt`) can still be cancelled without losing the session: the family did
  not choose that timing. With `requirePass` on, a freed place goes to the first person waiting
  who still has a usable pass; the others keep their spot in the queue.
- **Hiding a class** (Catalog or Classes › Timetable › Edit class) closes it to new customer
  bookings only. Its sessions still run, staff still see the rosters and can add people, and the
  coach stays blocked for private lessons at those hours. To stop a class, pause its times.
- **Rules** (`tenant.settings.classes`, edited under Classes › Passes and rules): `requirePass`
  (default off: without a pass the session is paid at the venue), `cancelCutoffMinutes` (120),
  `waitlist` (on), `bookAheadDays` (14). Customers are held to the age group and the booking
  window; staff can waive both and can add a walk-in after the class has started.
- **Messages.** Reminders one day and two hours before a class (`settings.reminderMinutes`),
  "a place freed up" and "this session is cancelled". Inside the 24 hour window they are plain
  text; outside it they need the approved templates `ordr_booking_reminder` and
  `ordr_class_update`. They are sent to Meta on their own once the business has a number (see
  Settings › WhatsApp templates, or Admin › Merchants, for where they stand). `ordr_class_update`
  is only offered to businesses with the classes module.
- **Coach time.** A coach who is teaching a class is not offered for a private lesson at that
  time, and the class shows on their Calendar column.
- **Customers book** in conversation (assistant tools `list_classes`, `class_sessions`,
  `my_participants`, `add_participant`, `book_class`, `my_class_bookings`,
  `cancel_class_booking`) or step by step from the menu (`book_class` flow; keyword "classes").
- **Try it.** `SEED_BLUEPRINT_ID=academy` seeds a demo fencing academy, or pick "Academy classes
  and lessons" in Admin › New merchant. Staff screens are under **Classes** in the dashboard.
- **Home.** A business with the classes module opens on **Home** after signing in
  (`GET /merchant/home?period=day|week|month`, `apps/api/src/home`). The owner sees money in,
  money out, what is left and who still owes (the same figures as Financials), the last six
  months side by side, then the next seven days of classes, trial and private lessons, and a
  "Needs attention" list: chats waiting for a person, passes used up, on their last session or
  ending within 7 days, full classes with a waiting list, lessons still to confirm, and money
  owed. Staff see everything except the money. The page refreshes every minute.
- **Not built:** paying for a pass online, enrolling for a whole term in one step (each session
  is booked on its own), closing several dates at once, attendance and revenue reports, and a
  public timetable page.

## Events and catering (blueprint `events`)

For a business that takes its service to the customer's venue: a mobile coffee station, a
catering team, a photo booth. The first customer is RAZAT Cafe.

- **What is sold.** Packages priced per event, each with its hours of service (Catalog). A
  station (Settings › Stations and hours) can be at one event at a time, so the number of
  stations is how many events can run at once. Hours such as 08:00 to 03:00 run past midnight.
  The gap kept between two events on one station is setup plus pack-up time (Settings › Event
  rules).
- **A request.** The customer picks a package, the date and time, the emirate, the venue and the
  kind of event, in conversation or from the menu (`book_event` flow). The request holds the
  station and is **not** a confirmed booking: the customer is told the price and the advance
  payment (50% by default) and that the team will confirm. The assistant never says an event is
  confirmed and never accepts a claim that money was sent.
- **Confirming.** The office records the advance on the event (Events › the event › Payment),
  then presses Confirm. Confirming without a recorded advance asks twice. States:
  `requested → confirmed → in_progress → completed`, or rejected / cancelled.
- **The team.** Team (in the menu) lists the people who work events, with their roles, WhatsApp
  numbers, language and days off. Event rules say how many people each package needs per role.
  Nobody can be on two events whose times overlap, including setup and pack-up. This part is
  fixed rules, never the assistant. Rules › "Putting the team on events" chooses how people get
  on an event:
  - **The owner assigns (the default for new businesses).** The office puts people on each event
    (Events › the event › Team). Nobody is asked and there are no Yes / No messages: the person
    is told on WhatsApp straight away ("You have been put on event #n") and sees it on their
    roster. Every morning (Event rules › morning hour, 07:00 Dubai time by default) each person
    working that day gets one message listing their events (`ordr_staff_daily`); it is sent
    once per person per day, and an event added after the morning message is announced when it
    is assigned.
  - **The team is asked.** The older flow: everyone who can do a needed role and is free is asked
    with Yes / No buttons, the first to say yes get the places. Used by businesses whose rules
    say `assign: "invite"`; the day-before reminder applies only here.
  - **Crew login.** Team › a person › Login creates a sign-in (an email and a temporary password
    shown once; Reset and Remove are there too). A crew member sees one page, **My roster**: their
    events by day with the time, place, package, role and who else is on it, never prices or
    customer phone numbers. Every other page and API route answers 403 to them. The people work
    events, the owner and office staff use the dashboard as before.
  The office is alerted on its handoff numbers when places stay open, and can put someone on an
  event by hand, record an answer taken by phone, or take someone off. People are told when an
  event moves or is cancelled.
- **WhatsApp templates.** Outside the 24 hour window the team is reached with `ordr_staff_invite`
  and `ordr_staff_update`. Both are sent to Meta on their own once the business has a number;
  until Meta approves them someone who has not written to the business number in the last
  day is shown as "message did not go out" on the event, so the office calls them. The
  invitation has Yes and No buttons in both forms (plain message and template): a tap carries
  the assignment, so the answer is recorded without the person typing anything. A typed "yes",
  "no 42" or "نعم" still works.
- **A demo.** Admin › New merchant › Events, with "Add an example team and sample event requests"
  ticked, gives six cup packages, two stations, eight example people and five requests at
  different stages. Example people and customers have numbers that start with 000: nothing is
  ever sent to them. Untick it for a real business, which then starts with its packages and
  stations and adds its own team. On the server the same demo is created by the VPS workflow's
  `demo_merchant` input (`node dist/cli/demo-merchant.js`); it never touches a merchant that
  already exists, and it never prints the owner's password: set one under Admin › reset password.
  The `demo_merchant_team` input (`Name=+971501234567; Name=+971501234568`) adds real people to
  that merchant's team with every role, to try the WhatsApp invitations; their numbers are kept
  out of the workflow logs.
- **A shop beside the events.** An events business can also sell coffee and food: Admin › New
  merchant › Events has "Also run a shop" (tick the modules, load the coffee demo). The same
  tenant then has the Restaurant suite: online store, point of sale, kitchen display and
  inventory. Event packages are catalog items of type *service* and stay off the menu, the till
  and the stock; coffee and food are type *product*. One tenant has one blueprint, so a second
  order flow is chosen by order kind: event requests keep `orderStates` (requested → confirmed →
  in_progress → completed), shop orders use `shopOrderStates` from the blueprint (placed →
  accepted → preparing → ready → out for delivery / completed). Orders in the menu is split in
  two for such a business: **Events** and **Shop orders** (`GET /merchant/orders?kind=events|shop`).
  The WhatsApp assistant still takes event requests only; food ordering by WhatsApp for an
  events business is not built.
- **Events tab on the public site.** `<slug>.ordr.ae/events` (also `/site/<slug>/events`): the
  packages with price and advance, the days and start times a station is free, and a request
  form. Public routes: `GET /v1/store/:slug/events`, `/events/dates?package=`,
  `/events/times?package=&date=` and `POST /v1/store/:slug/events/requests` (5 requests per hour
  per address). It makes a *request*: nothing is charged and the office confirms it as above.
  Needs the business to have the Online store module.
- **Not built:** paying the advance online, a second price list, standby staff, travel time
  between venues, payroll, events entered by staff from the dashboard, food ordering on WhatsApp
  for events businesses. Changing a live business (for example RAZAT Cafe) to owner-assigns is
  done by setting its event rules; nothing is migrated for it.

## Customer pages (`<tenant slug>.ordr.ae`)

Every tenant can have a public page built from its catalog, properties and business details.
Settings › Website publishes it and sets the headline, description and main photo
(`tenant.settings.site`); until `published` is true the page, its API and its certificate all
answer 404. `GET /v1/sites/:slug?lang=en|ar` is the public read model, built field by field in
`SiteService` so tokens and staff numbers cannot ride along. `apps/dashboard/proxy.ts` maps the
host to `/site/<slug>`, sends signed-out dashboard paths on customer hosts to `/login`, and reserves `app`, `www`, `api`,
`admin`, `mail`, `staging`, `demo`, `pos`, `booking` and `sales`. Test locally at `http://<slug>.localhost:3001`.

Production needs one wildcard DNS record, `*.ordr.ae` A `<server ip>`. Caddy then gets a
certificate per subdomain on its first visit (on-demand TLS), after asking
`GET /v1/sites/tls-check?domain=<host>`, which allows the host of every existing company on
`SITE_BASE_DOMAIN` (each one has a sign-in page there, published page or not) and nothing else.
The subdomain is the tenant's slug.

## Restaurant suite (`<slug>.ordr.ae` and `<slug>.ordr.ae/admin`)

Built on branch `claude/restaurant-suite`; see `docs/MODULES_PLAN.md` section 0 for the status.

- **Modules** are per restaurant, in `tenant.settings.modules`: `storefront`, `pos`, `kds`,
  `inventory`, `whatsapp`. The operator sets them in the Admin console (New merchant, or Admin > Store setup
  (`/admin/stores`) > Set up on the business), which calls `PATCH /merchant/admin/tenants/:id/suite`.
  A tenant without the key has `whatsapp` only.
- **Theme** is `tenant.settings.theme`: a swatch (`espresso`, `olive_grove`, `chili`, `ocean`,
  `midnight`, `custom`), optional custom colours, `tagline`, `logoUrl`.
- **Hosts**: `apps/dashboard/proxy.ts` rewrites `<slug>.<base>/admin/*` to `/r/*` and
  `/menu`, `/checkout`, `/o/*` to `/site/<slug>/...`. Caddy needs no change: restaurant hosts
  already send `/merchant/*` and `/v1/*` to the API, and the certificate check
  (`GET /v1/sites/tls-check`) accepts any existing company.
- **Sessions** are per host (the cookie is host-only). Staff sign in at `<slug>.ordr.ae/admin/login`
  and land in the staff apps; the team signs in to the dashboard at `<slug>.ordr.ae/login`. A session
  of another restaurant on that host is shown a notice instead of the wrong shop.
- **Live updates**: `GET /merchant/suite/stream` (server-sent events). It sends "something
  changed" and screens refetch. In memory mode and on one API instance this is complete. With
  several API instances a screen connected to another instance learns of a change at its next
  30 second poll, and so does a change made by the worker (a stock deduction); add Redis pub/sub
  to `RealtimeHub` before scaling out.
- **Stock**: `InventoryService` listens to `order.placed` and to cancellations. In Postgres mode
  those handlers run in the worker, so stock moves a moment after the sale; the worker must be
  running. Deduction is idempotent per order.
- **Public order limit**: `RateLimiter` allows 12 online orders per visitor per restaurant per
  10 minutes and 120 quotes per minute, per API process. `main.ts` trusts one proxy hop (Caddy)
  so the visitor's address is used.
- **Search engines**: a store is "noindex" until `tenant.settings.listInSearch` is true. The
  operator sets it in the Admin console ("Show this restaurant's site in Google"). Store pages
  always name `https://<slug>.<base>/...` as canonical. `robots.txt` and `sitemap.xml` are
  answered per host by `apps/dashboard/app/robots.txt/route.ts` and `app/sitemap.xml/route.ts`;
  the sitemap exists only for listed stores. The front page carries Restaurant data and the
  menu page Menu data (`lib/store-server.ts`).
- **Demo**: `SEED_DEMO=coffee` with `SEED_TENANT_SLUG=daybreak` seeds Daybreak Coffee: 14 menu
  items with options, a branch with Bar and Bakery stations, 16 stock items, 60 recipe lines,
  3 suppliers. The same demo can be loaded for any new restaurant from the Admin console
  (`POST /merchant/admin/tenants` with `demoSet: "coffee"`); `AdminService.seedSuite` copies it
  under the new tenant's own ids.

### Store look and table ordering

- **Look**: store pages (`app/site/[slug]/*`) are wrapped in `.store-modern` (Poppins, bold uppercase
  headings, pill buttons, dark "Order in three steps" band, floating item pills on the home hero).
  The tenant's own colours (`--suite-*`) still apply; only the shape and type changed. Staff and
  Admin screens are untouched. The page background is always white; the theme `background` is not used.
- **Table QR ordering (dine-in)**: a restaurant whose blueprint lists `dine_in` in `fulfillmentTypes`
  (events does) sets `PublicStore.dineIn`. A guest who opens `<slug>.ordr.ae/menu?table=T4` has the table
  remembered for the visit (sessionStorage), sees a "Table T4" chip, and checkout needs no address or
  pickup choice: it posts `fulfillmentType: "dine_in"` with `tableLabel` (1-20 letters, digits, space, `. _ -`).
  The API refuses `dine_in` without a table or for a shop that does not offer it. The order shows
  "Table T4" on the tracking page. Payment is at the table (cash or card with staff).
- **Printing codes**: Settings > "Table QR codes" (`/settings/tables`, shown when the storefront module is
  on). Staff pick a count (T1..Tn) or type their own names and print; the page prints without the app header.
- **Homepage**: Platform admins open Admin > Store setup > Set up > Edit homepage for a store
  with Online store enabled. Save module and theme changes first. Preview mobile or desktop,
  then Publish homepage to update that store only. Closing discards unpublished edits.
  Headline, description and hero URL share Settings > Website fields. Button labels, template,
  section order and up to four product IDs live in `tenant.settings.homepage`. Clearing picks
  restores automatic selection. Unconfigured stores use Classic except `razat-cafe`, which
  starts with Premium Café. To switch back, select Classic and publish; section order is independent.
- **Editorial Café**: In Store setup, search by merchant or subdomain and choose Edit homepage.
  Pick Editorial Café for a full-width banner, store or plum colours, typography, mobile
  artwork and an optional coffee-station photo. Event prices come from current packages.
  On `razat-cafe`, Try RAZAT editorial preset prepares a draft with the bundled hero and
  station images and matching active menu items. Check the preview before publishing.
  It does not replace catalog photos or alter menu prices. Closing a changed draft prompts
  for confirmation. Existing published templates remain unchanged until the operator publishes.
- **Social previews**: Public storefronts publish Open Graph and X cards for the homepage,
  menu and events. Use a publicly reachable banner and optional station image (1200 x 630
  JPEG recommended). RAZAT uses JPEG crops of its bundled banners by default. Social apps
  can cache an older preview after publication.
- **RAZAT Cafe's own menu**: Admin > Store setup > RAZAT Cafe > Set up > "Use RAZAT Cafe's menu" calls
  `POST /merchant/admin/tenants/:id/menu` `{ menu: "razat" }` (`AdminService.loadRazatMenu`, data in
  `apps/api/src/actions/menu-razat.ts`). 52 items in Hot Coffee, Cold Coffee, Sweets, Drinks and Soft Drinks,
  copied from the cafe's Talabat page at its regular prices (not the struck-through discount), with photos
  (the cafe photos ship in `apps/dashboard/public/art/razat`; the cover image from Talabat was a stock pasta photo and is not used; the logo becomes the theme logo). It sets the shop up first if the business has none, switches the example
  items and their categories off (not deleted), and points the Bar station at the drinks and the Bakery
  station at Sweets. A second call is refused. VAT is added on top, like the rest of the shop.
- **Not built**: online card payment and payment links. Only `MockPaymentProvider` exists
  (`PAYMENT_PROVIDER` is `mock`); a real provider (Stripe, Telr, Network International...) and a merchant
  account are needed first.

### Admin and sign-in pages

- **Admin** (`/admin`, platform operators only) holds the essentials: merchants (owners, password
  reset, template status), New merchant, WhatsApp numbers (the add form opens from "Add number") and
  sales by merchant. **Store setup** (`/admin/stores`) lists restaurants and events businesses only and
  opens the store drawer: modules, theme and logo, the example shop, RAZAT's menu, search listing.
- **Sign-in** has three pages, all sharing `components/auth/sign-in-form.tsx`:
  - `app.ordr.ae/login` is neutral (`components/auth/platform-login.tsx`): it names no trade, because
    every kind of business signs in there. Any account works on it.
  - `<slug>.ordr.ae/login` is the company's own page (`components/auth/company-login.tsx`): its name,
    logo or brand text, and its colours when Settings > Branding says "Shop's colours". The name and
    colours come from `GET /merchant/auth/company/:slug` (public; name, brand and colours only). The
    form sends `slug`, so accounts of other companies get the ordinary 401. After sign-in the dashboard
    runs on that host; signed out, dashboard paths there go back to `/login`. A company with no public
    page sends `/` to `/login`. The address is shown in Settings > Branding and in Admin after
    "Create merchant".
  - `<slug>.ordr.ae/admin/login` is for shop staff (shop's colours and logo) and lands in the staff apps.

  Wide screens get a brand panel beside the form; phones get the form only. `/login` follows the saved
  light/dark theme (boot script), not the language.

## Money and financial reports (every business type)

Owners (and platform admins) get **Financials** in the dashboard menu (`/financials`; the old `/reports` address redirects there). Staff do not see it and the API refuses them. It has four tabs, all for the period chosen at the top:

- **Overview**: sales, money collected, still unpaid and profit; sales and money collected by day; rings for how customers paid, where sales came from and expenses by type; top items and the business type's own lists (coach, station, branch, classes, stays).
- **Payments**: every payment and refund with the customer, the method and the note, a filter by method and a search.
- **Expenses**: what the business spent, entered by the owner.
- **Accounting**: profit and loss, money in and out, the VAT summary, what customers still owe, and the spreadsheets for the accountant.

**The rules the numbers follow**

- A sale counts on the day it was ordered or booked, in the business's own timezone. Amounts include VAT.
- Cancelled, rejected, failed, no-show, refunded and expired orders are not sales (they are counted as cancelled). An order waiting for an online payment is neither.
- Sales are orders, bookings, appointments and stays, plus class passes (the price on the pass) and single classes (a class place booked without a pass, at the program's current price).
- Money counts on the day it was received or given back, by method (cash, card, online, bank transfer, other). A paid online checkout counts as "online" even when no one wrote it down. An order marked paid with nothing written down is trusted as paid in full.
- "Still unpaid" is the sale total less everything received. Money given back does not make a sale owed again; it comes off the profit and the VAT on the day it was returned.
- Profit = sales without VAT, less money given back without VAT, less expenses without VAT. It is only as complete as the expenses the owner enters.
- The VAT card is a summary to check a return against, not a filing: VAT in the sales, less VAT in refunds, less VAT entered on expenses.

**Recording money** (`/merchant/money`, any staff for payments; refunds and expenses are owner-only)

- Orders, bookings, stays: the order drawer on the Orders board has a Payment section (`POST orders/:id/payments`, `POST orders/:id/refunds`).
- Class passes: Classes, People, on the pass (`passes/:id/payments|refunds`). Adding a pass records the sale; the payment is recorded separately.
- A single class without a pass: on the session roster (`places/:id/payments|refunds`).
- Body: `{ method, amountMinor?, reference?, note? }`. Without an amount, a payment takes what is owed and a refund gives back everything received. A payment is refused above what is owed; a refund above what was received.
- **Refunds only write down what happened.** Nothing is sent to a card or a bank: staff give the money back themselves.
- Expenses: Financials, Expenses tab (`GET|POST expenses`, `PUT|DELETE expenses/:id`): date, what it was for, amount paid including VAT, and the VAT inside it when the supplier charged it.

**Reports API**

- `GET /merchant/reports/financial?from=YYYY-MM-DD&to=YYYY-MM-DD[&branchId=]`: totals, the same totals for the period before, sales by day, by source, by type, by payment method, top items, and per business type: by branch, by delivery/pickup/dine-in, by staff member/court/coach, classes, stays; expenses by type, the VAT summary and the largest unpaid sales. At most 366 days; the default is this month so far. With a branch filter, class sales and passes are left out (they belong to no branch).
- `GET /merchant/reports/payments?from=&to=[&branchId=]`: every payment and refund of the period, newest first, with the order number or "Pass"/"Class", the customer, method, amount, reference and note, plus the totals received and given back.
- `GET /merchant/reports/export?kind=sales|payments|expenses&from=&to=`: a CSV file for the accountant (opens in Excel; text that looks like a formula is neutralised).
- `GET /merchant/reports/merchants?from=&to=` (platform admins): one line of totals per merchant, shown in Admin under "Sales by merchant".

**Daily summary on WhatsApp**

Settings, Daily summary: on or off, the local time, and up to 3 WhatsApp numbers (`PATCH /merchant/settings` with `dailySummary: { enabled, time: "HH:MM", numbers }`). The maintenance tick sends the day so far once the time has passed: plain text when that number messaged the business in the last 24 hours, otherwise the `ordr_daily_summary` template, which must be approved by Meta first (WhatsApp templates screen). It is marked as sent before sending, so a failure is not retried all day.

**Data** (migration `20261207090000_money_ledger_expenses`): `OrderPayment` is now the ledger for everything (an order, a pass or a class place; `kind` payment or refund; `note`), and `Expense` is new. Existing passes with a price get one payment line (method "other") so old pass sales do not show as unpaid.

## Product website (`ordr.ae`, `pos.ordr.ae`, `booking.ordr.ae`, `sales.ordr.ae`, `distributors.ordr.ae`)

The marketing site is the static files in `website/`, served by Caddy straight from the checkout
on the server (`/opt/ordr/website`, mounted at `/srv/website`); `www` redirects to it. The product
sites are `website/pos`, `website/booking`, `website/sales` (Sales Desk) and `website/distributors` (the landing page of ordr for Distributors, in pilot), on their own hosts, reached through the `*.ordr.ae` record.
A new product host needs its block in `deploy/caddy/Caddyfile` and an app deploy first, because only the app deploy reloads Caddy. DNS: `@` and
`www` are A records to the server. A push to `main` that changes `website/` runs
`.github/workflows/website.yml`, which updates only that folder on the server, so no container
restarts. The old WordPress install on Hostinger is no longer public; pointing `@` back at Hostinger
restores it.

The library (`website-src/library/`, see `website/README.md`) adds a page per business type in each of eight
UAE cities, guides and blog posts, all in English and Arabic and all listed in `https://ordr.ae/sitemap.xml`.
Google reads that sitemap on its own schedule; to ask it to look sooner, open Search Console for `ordr.ae`,
Sitemaps, and submit `sitemap.xml` again. There is no API for requesting indexing of ordinary pages.

The marketing pages in the dashboard (`/`, `/for/*`) now only show locally: on `app.ordr.ae`,
`proxy.ts` sends them to the matching website page with a 301, and a signed-in `/` goes to `/orders`.

## What is mocked and how to replace it

- **Payments.** `MockPaymentProvider` (`apps/api/src/payments/payment-provider.ts`) implements
  the `PaymentProvider` port: `createCheckout` returns a page in this app, `verifyWebhook`
  checks an HMAC-SHA256 over the raw body with `PAYMENT_WEBHOOK_SECRET`. A real adapter
  (Stripe, Telr, Ziina) implements the same two methods and is selected with
  `PAYMENT_PROVIDER`; `CommerceService` and the webhook controller do not change. Orders become
  `paid` only through `applyPaymentEvent`, which dedupes on the provider's event id
  (`WebhookReceipt`) and refuses amounts that differ from the intent.
- **Model.** The agent is Claude through the official SDK (`AnthropicAgent`). Tests use a
  scripted fake that speaks the same wire format (`fakeApi` in the agent test) or a
  `ScriptedAgent` implementing `ConversationAgent`.
- **WhatsApp.** Real adapter; `WHATSAPP_SENDER=log` prints instead of sending. Web chat
  customers (`web:` ids) and demo customers (`000` ids) never reach Meta. Every inbound message
  is marked read; when the bot is going to answer, the read receipt carries Meta's typing
  indicator, so the customer sees "typing…" until the reply lands (Meta clears it after 25 s).
  Outbound notifications, reminders and inbox replies go out on the channel the customer's
  conversation is on; a tenant's newest active number is used only when there is no thread.
- **Identity linking.** Web visitors are anonymous (`web:<random>` per session). Linking a web
  visitor to a verified WhatsApp identity is Phase 2 (OTP); until then memories consented in
  web chat belong to that anonymous identity only.
- **Handoff alerts.** When the agent calls `hand_over_to_human` (or a guided flow hands off),
  `ConversationService` pauses the thread and emits `conversation.handed_over` through the
  outbox (payload: conversation and customer ids, name, `waId`, the last inbound text or media
  preview, the agent's reason). `HandoffNotifier` (worker on Postgres; in process in memory
  mode) sends a WhatsApp message from the number the customer wrote on to every number in the
  tenant setting `handoffNumbers` (Settings › Conversation › "Who to alert on WhatsApp when the
  bot hands over"; E.164 digits, at most 5). A staff number that wrote to the business within
  24 hours gets a plain text with the reason; otherwise the `ordr_handoff_alert` utility
  template (`{{1}}` customer, `{{2}}` preview, `{{3}}` inbox link), submitted with the other
  defaults from Settings › WhatsApp templates and skipped with a warning until it is approved.
  The link is `PUBLIC_BASE_URL/inbox`. The dashboard shows the number of threads waiting for a
  person next to "Inbox"; on the inbox page a new handoff plays a short chime (the "Sound on/off"
  button mutes it, remembered per browser in localStorage; browsers only play it after the first
  click or key on the page) and, once "Notify me" has been allowed there, a browser notification.
  Web chat and demo customers' own ids are never alerted; staff numbers are always real.
- **While a customer waits for a person.** A handoff (the agent's `hand_over_to_human`, or the
  guided talk-to-us flow) is not a mode: it opens a `HandoffRequest` on the thread, alerts staff
  and leaves the thread with the bot, which keeps answering everything else. The agent's prompt
  carries the open request (reason, minutes waiting) so it does not escalate the same thing again,
  says "still with the team" when asked, and nudges staff by calling the tool again when the
  customer chases; `ConversationService.requestPerson` re-alerts at most once per 10 minutes and
  puts "still waiting, N min" in the alert. A reply from the inbox resolves the request
  (`resolvedBy user:<email>`); the inbox also has a Resolve button for questions handled by phone.
  The only automatic pause is live: the dashboard composer sends `POST
  /merchant/conversations/:id/typing` every 3 s while it holds text, which sets
  `Conversation.staffTypingUntil` 8 s ahead; a customer message that arrives meanwhile is held
  for up to a minute, dropped from the bot if staff reply in that time, answered by the bot
  otherwise. "Take over" in the inbox still silences the bot until "Hand back to bot" or a
  `menu`/`hi` keyword; a plain reply never does. There is no inactivity timer and no
  "your message reached the team" note in either style.
- **Reply to a specific message.** The inbox's reply arrow on a bubble quotes it: the API sends
  the text with WhatsApp's `context.message_id` (the quoted bubble shows on the customer's phone)
  and stores `{ quoted: { id, direction, preview } }` next to the payload, which the inbox and web
  chat render. Web chat and demo messages have no Meta id, so for them the quote is shown but not
  sent to Meta. `POST /merchant/conversations/:id/messages` takes `replyToMessageId` (stored
  message id); an id outside the thread is a 404.
- **Catalog photos.** `POST /merchant/media` takes `{ dataUrl }` (base64 JPEG or PNG, 5 MB; the
  API's JSON body limit is 8 MB for this) and stores the bytes in `MediaAsset`; `GET
  /v1/media/:id` serves them with a one-year immutable cache header, so `PUBLIC_BASE_URL/v1/media/<id>`
  is a link Meta can fetch. `Offering.imageUrl` and `Property.imageUrls` hold such links (or any
  public https image). The agent gets `send_photos` whenever a catalog repository is wired
  (always, in the module); photos go out as image messages right after the reply text, caption
  `*Name* · price` plus one line of description. Guided flows send them through the `images` node
  (`from` a context path holding `{ link, caption? }[]`, filled by `catalog.photos`).
- **Resorts.** A resort tenant (`blueprintId: "resort"`) runs any number of properties from one
  number. `StayService.search` returns every room type that sleeps the party with free units over
  the whole range and the total (nightly × nights, VAT inclusive by default); `hold` reserves one
  unit for `HOLD_MINUTES`; `confirmHold` creates the stay through `OrderService.placeThrough`
  (publishes `order.placed`, queues the day-before reminder). Check-in/check-out instants come
  from the property's `checkInTime`/`checkOutTime` in the tenant zone; a check-out at 12:00 and a
  check-in at 15:00 on the same day do not collide. `maxNights` (30) and `maxAdvanceDays` (365)
  come from the blueprint and can be overridden in `tenant.settings`. Payment is at the property
  (`paymentMethods: ["at_property"]`); the agent hands over for payment questions. Merchant API:
  `GET/POST/PATCH /merchant/properties` (owner-only writes); room types are catalog offerings
  with `type: "stay"`, `propertyId`, `maxGuests`, `units`. Try it: `SEED_BLUEPRINT_ID=resort`
  then web chat `/chat/seed` with `ANTHROPIC_API_KEY` set; without the key the guided fallback
  hands over and `photos` still works.
- **Push notifications (phones).** `HandoffPushNotifier` also handles `conversation.handed_over`:
  it sends a Web Push ("<customer> needs a person", the preview, opens `/inbox`) to every device
  the tenant's users registered, and deletes subscriptions the push service answers 404/410 for.
  Setup: run `pnpm --filter @ordr/api push:keys` once, put the pair in `WEB_PUSH_PUBLIC_KEY` and
  `WEB_PUSH_PRIVATE_KEY` (GitHub secrets of the same name reach `deploy/.env` on the next deploy;
  `WEB_PUSH_SUBJECT` is a `mailto:` push services may contact, default `mailto:hello@ordr.ae`) and
  restart the API and worker. Without both keys `GET /merchant/push/public-key` answers 503 and the
  toggle says push is not set up. Rotating the keys invalidates every stored subscription; staff
  turn the toggle off and on again. Each person turns it on per device under Settings › "Notify me
  on this device": the page registers `public/sw.js`, asks for permission, subscribes with the
  public key and `POST`s it to `/merchant/push/subscribe` (`DELETE` removes it); rows live in
  `PushSubscription` and die with the user. **iPhone and iPad:** Apple delivers Web Push only to a
  web app on the home screen, so staff first open the dashboard in Safari, Share › Add to Home
  Screen (the manifest at `/manifest.webmanifest` names it "ordr.ae"), open it from there, sign in
  and then turn the toggle on; the toggle explains this when it detects an iPhone in the browser.
- **Housekeeping.** Expired holds and unpaid checkouts are released by `MaintenanceService`
  (worker process on Postgres; the API itself in memory mode), every minute.

## Inbound media (images, voice notes, documents)

What a customer sends besides text now reaches the conversation engine instead of silently
dropping them into the guided menu.

| Sent | Natural style | Guided style | Stored payload (`handling`) |
| --- | --- | --- | --- |
| Image with caption | Caption is the message text; the photo goes to Claude as an image block (JPEG, PNG, GIF, WebP, up to 5 MB) | Caption ignored, flow continues | `image_attached`, `too_large`, `download_failed` or `skipped` |
| Image, no caption | `[sent an image]` plus the image block | Flow continues | as above |
| Voice note | Transcribed when `TRANSCRIPTION_PROVIDER` is set, else the agent reads `[sent a voice note]` and asks the customer to type | Flow continues | `transcribed` (with `transcript`) or `not_transcribed` |
| Video, sticker, document | Caption, or `[sent a video]`, `[sent a sticker]`, `[sent a document: name]`; nothing downloaded | Flow continues | `skipped` |

The pieces:

- `textOf` / `describeMedia` (`apps/api/src/conversation/inbound-text.ts`) turn content into the
  words the agent sees. The system prompt tells the agent what a bracketed note means.
- `InboundMediaService` (`apps/api/src/conversation/inbound-media.service.ts`) downloads and
  transcribes before the message is stored; it never throws, a failed fetch degrades to the
  caption or note so the customer still gets an answer.
- `downloadMedia(mediaId, accessToken)` on the `MessageSender` port (`@ordr/whatsapp`). The Cloud
  API client does Meta's two steps (`GET /{media-id}` for a short-lived URL, then the URL with the
  same bearer token) and enforces `maxBytes` before and after fetching. `WHATSAPP_SENDER=log`
  refuses with `MediaError("unavailable")`; `FakeSender.media` serves bytes in tests.
- The stored inbound payload is the parsed content plus `text` (what the engine read), `handling`,
  `transcript`, `sizeBytes` and `error`. The inbox preview reads "Image: <caption>",
  "Voice note: <transcript>", "<filename>"; agent history uses `text`, so a photo turn stays
  meaningful in later messages.
- `GET /merchant/conversations/:id/media/:messageId` streams the bytes of an inbound media message
  (fetched from Meta on demand, nothing stored on our side; Meta keeps media about 30 days). The
  inbox renders inbound images through it.

Still mocked or missing:

- **Transcription.** Claude's API has no audio input (`@anthropic-ai/sdk` 0.135.0 has no audio
  content block), so voice notes go through a speech-to-text provider first.
  `TRANSCRIPTION_PROVIDER=openai` with `TRANSCRIPTION_API_KEY` (an OpenAI key) sends each note to
  OpenAI's transcription endpoint (`TRANSCRIPTION_MODEL`, default `gpt-4o-mini-transcribe`, Arabic
  and English); `none` describes the note to the agent instead. The VPS workflow turns it on when
  the `TRANSCRIPTION_API_KEY` (or `OPENAI_KEY`) secret exists. Another provider implements
  `Transcriber` (`apps/api/src/ai/transcriber.ts`) and gets a case in `createTranscriber`.
  `FakeTranscriber` stands in for it in `test/media.e2e.test.ts`.
- **Documents** are described, not read. PDFs could go to Claude as document blocks behind the same
  service once there is a reason to.
- **Images in guided style** are never downloaded; the flows cannot use them.
- Media is downloaded even when a human owns the thread, so the inbox shows the transcript.

## Configuration added this round

| Variable | Default | Meaning |
| --- | --- | --- |
| `PUBLIC_BASE_URL` | `http://localhost:3001` | Where customers reach the web pages; used in payment links |
| `PAYMENT_PROVIDER` | `mock` | Payment adapter |
| `PAYMENT_WEBHOOK_SECRET` | falls back to `AUTH_SECRET`, then `META_APP_SECRET` | Signs and verifies payment webhooks |
| `HOLD_MINUTES` | 10 | How long a held slot stays reserved |
| `CHECKOUT_MINUTES` | 30 | How long a payment link stays valid and stock stays reserved |
| `MEMORY_RETENTION_DAYS` | 365 | Expiry of remembered preferences |
| `TRANSCRIPTION_PROVIDER` | `none` | Speech to text for voice notes; `none` describes them to the agent instead |
| `TRANSCRIPTION_API_KEY` | empty | Key for the transcription provider, unused with `none` |
| `DEMO_CHAT_SLUG` (dashboard) | empty | Tenant slug behind the landing page's "Try the demo in web chat" button |

Per tenant, in `tenant.settings`: `memoryEnabled` (default true; false disables memory tools
and recall), `conversationStyle` (`natural` or `guided`), `facts`, `profile`, `handoffNumbers`
(staff WhatsApp numbers alerted on a bot-to-human handoff, see above), and for resorts
`maxNights`, `maxAdvanceDays`.

## Data model additions (migration `20261027090000_handoff_requests_typing`)

`HandoffRequest` (a customer's open question for a person: reason, preview, alerts, resolved by
whom) and `Conversation.staffTypingUntil` (the typing hold).

## Data model additions (migration `20261024090000_handoff_media_properties_stays`)

`Conversation.handedOverAt`, `Conversation.lastStaffReplyAt`; `Offering.propertyId`, `.maxGuests`,
`.units` (room types, `type = "stay"`); `Order.checkOutAt`, `.guests`, `.propertyId` (kind `stay`);
`Property` (resorts: address, map link, phone, check-in/out times, amenities, photos);
`MediaAsset` (uploaded catalog photos, served at `/v1/media/:id`). Stay holds live in `BookingHold`
with the room type id as `resourceId`.

## Data model additions (migration `20261020090000_commerce_holds_memory_webchat`)

`ProductVariant`, `Offering.stock`, `Cart`, `PaymentIntent`, `WebhookReceipt`, `BookingHold`,
`WebSession` (token stored hashed), `CustomerConsent`, `Memory` (soft delete, expiry, source
message ids), `AgentRun` (tools, memory ids, tokens, duration, outcome). `Channel.provider`
gains `web` for the per-tenant virtual web channel.

## Known limits

- One API instance: the per-customer inbound queue is in process. Behind a load balancer, move
  it to BullMQ (the `InboundQueue` interface is the seam).
- Memory extraction is model-driven through the `remember` tool, gated by consent and a deny
  list for sensitive categories. There is no background extraction pass yet.
- Web chat polls only while a person has taken over; everything else is request/response.
- The retail guided fallback is a plain handoff; the vertical is meant to run in the natural
  style.

## Dashboard look and branding

- The dashboard has a sidebar (a drawer on phones) and uses the ordr.ae faces: DM Sans for text, Manrope for headings. The colours are set once in `apps/dashboard/app/globals.css`: cool greys in the light theme, graphite in the dark theme, and the ordr green (bright green with dark text in the dark theme).
- **Settings › Branding** (owners): upload a logo (JPEG or PNG, up to 5 MB) or show text instead (the business name, or a short text up to 40 characters). The logo is also the store's `theme.logoUrl`, so the public store and the staff sign-in page show it too. Choosing text removes the logo from the store; the upload is remembered, so switching back needs no new upload.
- Apps on the dashboard (`/r`) keeps the dashboard sidebar, language and theme. On the restaurant host (`/admin`) the launcher uses the staff sidebar.
- The staff apps (POS, KDS, Inventory and the staff sign-in page) use the same ordr look: a light sidebar, graphite and the ordr green (`ORDR_STAFF_THEME` in `apps/dashboard/lib/suite.ts`); the kitchen screen stays dark. A shop's own colours (Admin › Store setup) paint its customer pages; under **Staff apps** the operator can pick **Shop's colours** so its POS, kitchen screen and inventory keep them too (RAZAT Cafe keeps its brown this way). The staff apps always show in light, even when the dashboard is set to dark.

## Mobile apps (developer API)

- Each business can have its own app (RAZAT Cafe first). `GET /v1/apps/<slug>` returns the
  business's name, logo, colours and features from Store setup › Theme and Settings › Branding.
  A business with neither the Storefront module nor a published page answers 404.
- Staff sign in with `slug` in the login body; logins from other businesses get the same 401 as
  a wrong password. Tokens last `AUTH_TOKEN_TTL_SECONDS` (7 days) and apps renew them with
  `POST /merchant/auth/refresh`.
- The reference lives at https://api.ordr.ae/docs and is generated from
  `apps/api/src/developer/endpoints/*.ts`. When you add or change a route an app uses, update
  its entry there; `test/developer.e2e.test.ts` fails if a documented route does not exist.
- Not available yet: push notifications to phones (APNs/FCM), customer accounts (customers order
  as guests), card payments in the app.

## Sales Desk (blueprint `sales`)

A back office on WhatsApp for a field sales team. The company's WhatsApp number belongs to the
team, not to customers: agents send visiting cards and enquiries, the desk keeps the customer book,
checks for duplicates, prepares quotations, asks a manager when a quotation goes beyond the limits
and reminds people of follow-ups. Product description: `docs/PRD/SALES_BACK_OFFICE_PRD.md`.

**Create one**: Admin › New merchant, business type "Sales desk". Tick "Add an example sales team,
customers, enquiries and quotations" for a demo (14 dry-mix products, five team members with
example numbers starting `000`, nine customers at different stages, one quotation waiting for
approval). Example numbers never reach WhatsApp.

**Who can write to the number**
- A person on Sales team (matched by phone number, active) talks to the back-office assistant.
- Anyone else gets one fixed polite line, at most once every six hours; the assistant never answers them.
- With `ANTHROPIC_API_KEY` set the assistant is Claude with the sales tools (`src/sales/tools.ts`,
  `anthropic.backoffice.ts`). Without it, `BasicBackOffice` answers fixed words only (due, enquiries,
  quotations, waiting, find <name>). The Claude-backed assistant has been tested with a scripted
  stand-in, not yet with live model calls: try it on staging before the pilot.

**Roles and logins**
- Sales roles live on `SalesMember`: agent, manager, coordinator. The business owner is above them.
- Agents see their own and unassigned customers, enquiries and quotations. Managers, coordinators
  and the owner see everything.
- Dashboard logins are created from Sales team › Login (owner only). An agent gets the login role
  `agent`: it opens the sales desk pages and "Your password" only; every other route answers 403
  (`@AgentAllowed()` in `auth.guard.ts`). Managers and coordinators get a normal `staff` login.
  Changing a member's sales role changes the login role with it. A switched-off member's login is refused.
- In a sales company only the owner and sales managers can change the price list (by hand or by
  import) and use the Demo page, because prices decide what needs approval and the Demo page can
  write as any team member.

**Whose customer is it** (Settings › Sales rules)
- `first_owner` (default): a customer stays with whoever registered it; another agent who brings the
  same company is told who has it. After 90 quiet days it can be taken over.
- `shared`: anyone can add enquiries to any customer.
- Duplicates: the same phone, email, tax number, website or name is "same"; a similar name is "likely".

**Approvals** (one level, all in Settings › Sales rules)
- A quotation waits for a manager when a discount is above the limit (the person's own limit, else
  the company's, default 5%), a price is below the product's lowest price, the total is above a
  figure, or the terms were changed. Each rule can be switched off.
- Approvers: sales managers (default), or managers and the owner. The person who prepared a
  quotation cannot approve it unless "A manager may approve their own quotation" is on; when no
  other manager can decide, it goes to the owner.
- The manager gets the request on WhatsApp with Approve / Reject / Change buttons
  (`sq:ok|no|chg:<quotationId>`) and can also decide on the Quotations page. A reminder goes out
  after 2 working hours and the other managers are asked after 8 (both configurable).
- Statuses: draft → awaiting_approval → approved → sent → won / lost / expired; side exits
  changes_offered, rejected, withdrawn. A revision is a new quotation linked to the old one.

**Quotation PDF**: `src/sales/pdf.ts` (pdfkit, Latin text only). Stamped DRAFT until approved. The
company's address and phone come from Settings › Business profile; tax number, email, website,
terms, validity and the footer note from Settings › Sales rules. On WhatsApp it is sent as a
document through a signed link (`/v1/sales/files/:id`, valid 15 minutes). The layout is a sensible
default; adjust it when the pilot customer's own quotation samples arrive.

**Dashboard**: Enquiries (list or board, history, note/call/visit), Customers (duplicate check while
typing, contacts, card photos, Excel/CSV import and export), Quotations (editor, approval, PDF,
revise, won/lost), Sales team, Price list (code, unit, lowest price; import from Excel), Settings ›
Sales rules. Arabic and dark theme are supported; names, notes and server messages stay as typed.

**API** (all under `/merchant/sales`, see `sales.controller.ts`): `me`, `overview`, `settings`,
`team`, `accounts`, `duplicates`, `leads`, `enquiries`, `follow-ups`, `notes`, `products`,
`quotations` (+ `submit`, `decide`, `accept-offer`, `send`, `revise`, `close`, `withdraw`, `pdf`),
`files/:id`, `import/customers`, `import/products`, `export/<customers|enquiries|quotations>.csv`.

**WhatsApp templates** to register before going live (used outside the 24-hour window):
`ordr_sales_approval`, `ordr_sales_update`, `ordr_sales_daily`.

**Data**: migration `20261219090000_sales_desk` adds `SalesMember`, `SalesAccount`, `SalesContact`,
`SalesEnquiry`, `SalesActivity`, `SalesQuotation`, `SalesDraft`, `SalesFile`, `SalesCounter`, and
three columns on the product table (`unit`, `code`, `minPriceMinor`). Nothing existing is changed.

**Tests**: `src/sales/*.test.ts`, `test/sales.e2e.test.ts`, `test/integration/sales.test.ts`
(Postgres), and the sales case in `test/admin.e2e.test.ts`.

**Not built or not proven yet**: CRM connectors, sending the quotation to the customer from the
desk's number, sales reports, Arabic text in the PDF. Reading real visiting-card photos and voice
notes goes through the same media handling as the other business types and the Claude-backed
assistant; neither has been tried with real cards or recordings.

## Grocery and supermarket (blueprint `grocery`)

A shop with a long catalogue that takes orders in the chat and is paid on delivery.

- **Conversation.** The blueprint runs in the natural style: there are no menus of buttons, because
  a supermarket has hundreds of products. The customer sends a shopping list (text, a photo of a
  list, a voice note) and the assistant builds the basket with the grocery tools in
  `anthropic.agent.ts` (`groceryTools`): `find_items` looks up every line of the list in one call,
  `add_to_basket` adds several products at once, `place_order` places the order. The rules the
  assistant follows are `GROCERY_RULES` in the same file. Without `ANTHROPIC_API_KEY` the shop
  cannot take orders in the chat: the fallback flow hands the conversation to the team.
- **Search** is `CommerceService.searchMany`: one read of the catalog for all lines, plural and
  singular treated alike, a whole-word match in the name ranked above a partial one, and among
  equal matches the shortest name first (so "potato" finds potatoes before potato chips). The
  catalog is searched in the language it is written in; the assistant is told to search in English.
- **Orders** are placed by `CommerceService.placeCashOrder` through `OrderService.place`, so they
  use the restaurant's states (placed, accepted, preparing, ready, out for delivery, delivered) and
  the same Orders board. Payment is cash, on delivery or at pickup; there is no payment link.
  Delivery needs an address or a shared location. A typed address is stored with latitude and
  longitude 0, which the board shows without a map link.
- **Delivery fee** is `deliveryFeeMinor` in the tenant settings (0 = free). There is no minimum
  order and no free-delivery threshold yet.
- **Products** are sold in packs; the pack size is part of the product name ("Tomato Jordan 500 g").
  The assistant converts what the customer asks for into packs. There is no sale by loose weight.
- **Demo data** (`apps/api/src/actions/demo-grocery.ts`): the plain demo is a made-up shop of 41
  items with an AED 10 delivery fee. The demo set `asas` is the real catalogue of ASAS Al Madina
  Supermarket (`catalog-asas.ts`: 518 products in 26 categories, copied from
  asasalmadinasupermarket.shop on 21 December 2026, free delivery). Its photos are links to that
  website, so they disappear if the shop removes them. Admin > New merchant offers both for the
  Grocery vertical. Product names of that catalogue are in English only; categories have Arabic names.
- **Not built for groceries yet:** the till and stock screens (those belong to the restaurant
  suite), substitutions as a recorded step, a picking list, delivery time slots (the customer's
  wish goes into the order notes), a minimum order, and a guided fallback that can take an order
  in the chat without the assistant.

### Shopping website (`<slug>.ordr.ae`)

Every grocery tenant has a shopping site at its own address; nothing has to be switched on, and
Admin > Store setup (the restaurant suite) does not list it. Other business types get 404 from
this API, so their pages are unchanged.

- **API** (`apps/api/src/shop`, all public, rate limited per address and shop):

  | Endpoint | Purpose |
  | --- | --- |
  | `GET /v1/shop/:slug?lang=en|ar` | Name, colours, delivery fee, categories and every product that can be sold (cached 30 s per shop) |
  | `POST /v1/shop/:slug/session` | Anonymous visitor; returns the `token` once (20 per 10 minutes) |
  | `GET /v1/shop/:slug/basket` | The visitor's basket (Bearer token, as all routes below) |
  | `PUT /v1/shop/:slug/basket/items/:productId` `{quantity}` | Sets a quantity, 0 removes, 50 at most |
  | `POST /v1/shop/:slug/basket/items` `{lines}` | Adds several products; lines that fail come back in `skipped` |
  | `DELETE /v1/shop/:slug/basket` | Empties the basket |
  | `POST /v1/shop/:slug/list` `{text?, photo?}` | Reads a shopping list and returns a match per line with alternatives; changes nothing (15 per 10 minutes) |
  | `POST /v1/shop/:slug/checkout` | Places the order: name, phone, delivery (address or pin) or pickup, notes (12 per 10 minutes) |
  | `GET /v1/shop/:slug/orders/:token` | Order tracking by the order's public token, no login |

- **One basket.** The visitor is a web chat session (`WebChatService.start`), and the basket is
  the same server-side cart the assistant fills. The page, the pasted list and the chat bubble
  therefore show the same basket. On the website the assistant has no `place_order` tool
  (`GROCERY_WEB_RULES` in `anthropic.agent.ts`): it fills the basket and the customer taps Checkout.
- **Checkout** places a cash order through `CommerceService.placeCashOrder` with `source: "web"`.
  The order belongs to the customer found or created by the phone number (UAE numbers are
  normalised, 05x becomes 9715x), so it appears on the Orders board with the customer's name and
  number, and the same person's WhatsApp orders sit under the same customer. Web visitors who
  never wrote in the chat are left out of the Inbox.
- **Shopping list** is the `ListReader` port (`TOKENS.ListReader`, `shop/list-reader.ts`). With
  `ANTHROPIC_API_KEY` it is `AnthropicListReader`: one structured request with the catalogue in
  the cached system prompt (up to 2,500 products) and the photo, if any, as an image; it handles
  Arabic, brands and handwriting. When it finds nothing that fits, the line is shown as not found
  and the shop's search is not asked for the nearest name. Any failure, and a shop without a key, falls back to
  `parseList` plus the catalogue search, which reads typed English lists only and makes obvious
  mistakes on snack-heavy shelves ("onions" can become onion crisps). Voice uses the browser's
  speech recognition, so the button appears only where the browser offers it.
- **Offers.** A product whose English description says "was AED 9.00" (any "was <amount>") shows
  that price struck through, a discount badge, and a place in the Offers row.
- **Look.** The logo is the one uploaded in Settings > Branding (`theme.logoUrl`); without one the
  shop shows its first letter. The colour is green `#1E8A4C` until the shop has a colour swatch of
  its own (`theme.swatch`), so uploading a logo alone does not change it. There is no screen yet
  where a grocery picks its colour. English and Arabic; product names
  show in the language the catalogue has.
- **"Continue on WhatsApp"** opens the shop's WhatsApp number with the basket written out as a
  message; it is hidden when the number is a test number (starts with 000).
- **Pages** (`apps/dashboard/components/grocery`): one client app, `GroceryShop`, with the view
  in the query string (`?c=<category>`, `?q=`, `?view=offers|again|categories|checkout`,
  `?p=<product>` for a product's own sheet, `?lang=ar`). `shop.tsx` holds the header (facts strip,
  search, department bar with the all-categories menu), the phone tab bar, the home page (list
  box, offer and WhatsApp tiles, category tiles, offers panel, shelves with category banners
  between them), the listings and the product sheet; `parts.tsx` holds the product card and the
  small pieces. The design is in the code: there is no template to choose. The
  visitor's token, "buy again" products and checkout details stay in the browser's local storage.
  Order tracking is `/o/<token>` and refreshes every 15 seconds.
- **Try it locally:** start the API with `SEED_BLUEPRINT_ID=grocery SEED_DEMO=asas
  SEED_TENANT_SLUG=asas-al-madina` and open `http://localhost:3001/site/asas-al-madina`.
- **Limits:** no card payment, no delivery slots, no minimum order, no customer account (the
  browser remembers the visitor), and stock is the plain in-stock switch on the product.