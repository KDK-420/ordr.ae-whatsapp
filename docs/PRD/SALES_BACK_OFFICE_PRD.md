# Sales Desk: a sales back office on WhatsApp

Product requirements, draft 5 · 19 December 2026

Decided so far: the product is called **Sales Desk**, it starts with its **own built-in CRM**, and
the pilot customer is **Minotti Dry Mix** (section 3.1). Open points are in section 14.

## 1. Summary

A field sales agent meets a prospect, takes a photo of the visiting card and sends it to a WhatsApp
number. A back-office assistant on that number does the desk work:

1. It reads the card (or a typed note, a voice note or a shared WhatsApp contact).
2. It checks whether the company or person is already known. If so, it tells the agent who owns
   the account and what happened last.
3. If not, it creates the company, the contact and the enquiry, and assigns them to the agent.
4. It prepares a quotation from the company's price list when the agent asks, gets a manager's
   approval if the discount needs one, and sends back a PDF.
5. It reminds the agent to follow up, and gives the sales manager a live picture of the pipeline.

The customer record lives either in a CRM built into ordr, or in the CRM the company already uses
(through a connector).

## 2. Should this be a new product?

**Recommendation: yes, a new product with its own name and website, built on the same platform and
codebase.** Not a separate codebase, and not just another vertical in the list.

Why a separate product:

- **Different buyer.** ordr today sells to cafés, salons and academies. This sells to companies
  with a field sales team: trading, distribution, building materials, contracting, B2B services.
- **Different user of the bot.** Today the person on WhatsApp is the business's *customer*. Here it
  is the business's *employee*. The promise, the wording and the pricing all change.
- **Different pricing.** Per sales agent per month fits better than per order or per conversation.
- **ordr.ae already works this way.** `pos.ordr.ae` and `booking.ordr.ae` are separate product
  sites on one platform. This becomes a third one (for example `sales.ordr.ae`).

Why the same platform:

- A large part already exists: WhatsApp numbers and webhooks, businesses and logins, the AI
  assistant with checked tools, reading photos and voice notes, the price catalog, the dashboard,
  deployment. Section 9 lists what is reused and what is new.
- One team maintains one system. A separate codebase would double that work.

What it means in the code: a new kind of business (a "sales" blueprint) plus a new module, in
which messages from registered agents go to the back-office assistant instead of the customer
assistant.

## 3. Who it is for

**Target company:** 3 to 50 field sales people in the UAE, selling to other businesses, working
mostly from their phones. Many have no CRM, or have one that the field team does not fill in.

| Person | What they want |
|---|---|
| **Field agent** | Hand over a card or an enquiry in ten seconds, with no app and no form. Get a quotation fast. Not lose a lead to a colleague. |
| **Sales manager** | See every enquiry the same day. Stop two agents chasing the same customer. Control discounts. Know which follow-ups are late. |
| **Sales coordinator** (back office) | Stop retyping cards and WhatsApp messages into the CRM. Stop building quotations by hand in Excel. |
| **Owner** | Customer data belongs to the company, not to an agent's phone. It stays when an agent leaves. |

### 3.1 Pilot customer: Minotti Dry Mix

Minotti Dry Mix (Ras Al Khaimah) makes cement and gypsum based dry mix products: plasters and
renders, masonry mortars, tile adhesives and grouts, floor screeds, repair mortars, non-shrink
grouts, insulation and special plasters, and decorative finishes. Customer records and quotations
are kept in **Excel** today. There is no CRM to connect, so the built-in CRM is the right start.

What this pilot adds to the requirements (points marked * are our assumptions about a building
materials supplier, to confirm with Minotti):

- **Import from Excel is part of the first release,** not an extra: their customer list and price
  list go in on day one, so the duplicate check works from the first card.
- **Projects.*** A contractor buys for a project or site, and one contractor has several. An
  enquiry carries the project name, location, and the consultant or main contractor if known.
- **Customer types.*** Contractor, sub-contractor, dealer or distributor, consultant, developer.
- **Units.*** Products sell by the bag (by weight), by the tonne, or in bulk by silo. The price
  list and quotations must handle each product's unit.
- **Delivery.*** A price may be ex-factory or delivered, and delivery cost can depend on the
  emirate or site. Quotations state which.
- **Terms.*** Payment terms (advance, credit days, LPO), validity and delivery lead time on the
  quotation, with defaults the agent can change within limits.
- **Technical documents.** The agent can ask for a product's data sheet with the quotation
  ("send the TDS for the tile adhesive"). Data sheets are uploaded once in the dashboard.
- **Samples and site visits.*** "Sample requested" and "technical visit" are recorded as
  activities with a follow-up date.

What we need from Minotti before building the quotation part:

1. The customer Excel file (to see the columns and how clean it is).
2. The price list, with units and any customer-specific or quantity prices.
3. Two or three real quotations (to copy the layout, terms and numbering).
4. How many sales agents and who approves discounts.
5. A handful of real visiting cards from their customers, for testing the card reading.

### 3.2 Market reference: Gallabox

Gallabox is a good product to learn from. This comparison is based on its public website and
pricing page on 19 December 2026; we have not used the product itself.

**What Gallabox is.** A platform for a company's conversations **with its customers**: a shared
team inbox for WhatsApp, Instagram and web chat; AI agents and chatbot flows that answer and
qualify inbound leads; broadcasts and drip campaigns; click-to-WhatsApp ad tracking; WhatsApp
forms, catalog and payments; a lead pipeline; and integrations (Zoho, HubSpot, Odoo, Pipedrive,
Salesforce, LeadSquared, Google Sheets, Zapier). Plans in the UAE are AED 549, 1,214 and 2,319 a
month (billed quarterly) for 3, 6 and 10 users, plus WhatsApp charges; the lead pipeline is in
the top plan only.

**The gaps, which are exactly where Sales Desk sits:**

| Need of a field sales team | Gallabox (per its website) | Sales Desk |
|---|---|---|
| The **agent** talks to the assistant | No. The assistant talks to customers; staff work in the Gallabox inbox app | Yes. Agents only need WhatsApp |
| Visiting card, voice note or shared contact into a customer record | Not offered | Core feature |
| Duplicate check and "who owns this account" | Not mentioned; contacts are per phone number | Core feature, with a lead rule |
| Company accounts with several contacts and projects | Contact and lead based | Accounts, contacts, enquiries, projects |
| Quotations from a price list, with a PDF | Not offered (catalog and payments are for consumer checkout) | Core feature |
| **Manager approval** of discounts, prices or terms | **None.** "Approval" there means Meta approving a message template; "escalation" means the bot handing a chat to a person | Core feature (section 7.8) |
| Leads that start offline (site visits, exhibitions) | Built for leads that arrive by message or ad | Built for these |

**What Gallabox does well that Sales Desk should borrow, in this order:**

1. **Assignment rules and round-robin** for leads that message the company number directly.
   ordr already has an inbox and hand-over to staff; Sales Desk adds "route to the account owner".
2. **Internal notes and tags** on a conversation, invisible to the customer.
3. **Saved views** for managers ("overdue follow-ups", "quotes awaiting approval", "my team").
4. **Agent performance reports.**
5. **Number masking and custom roles:** agents can work with customers without being able to
   copy the whole customer list. This answers the owner's "contacts leave with the agent" worry.
6. **Follow-up sequences to customers** after a quotation (phase 3; needs customer consent).
7. **WhatsApp forms** (multi-field screens inside WhatsApp). Useful for correcting a card's
   fields or for a manager's counter-offer, as an alternative to typing.

Not worth copying for this product: broadcasts, ad tracking, Instagram, voice AI. They serve
marketing teams, not field sales.

**Positioning that follows:** Sales Desk is not another shared inbox. It is the back office for
people who sell face to face. A company could use both.

## 4. The problems it solves

- Visiting cards stay in pockets, and enquiries stay in personal WhatsApp chats.
- The CRM is empty or out of date because entering data on a phone is slow.
- Two agents quote the same customer at different prices.
- Quotations take hours because the agent has to call the office.
- Nobody follows up, and nobody notices.
- When an agent leaves, their contacts leave with them.

## 5. How it works: example conversations

**New contact from a card**

> **Agent:** *(photo of a visiting card)* met him at Big 5, wants pricing for 200 safety helmets
>
> **Sales Desk:** I read the card:
> Ahmed Al Mansoori, Procurement Manager, Gulf Star Contracting LLC
> +971 50 123 4567 · ahmed@gulfstar.ae · Dubai
> Enquiry: 200 safety helmets.
> This is a new company. Save it under your name?
>
> **Agent:** yes
>
> **Sales Desk:** Saved. Enquiry ENQ-0142 is yours. Shall I prepare a quotation for the helmets?

**The customer already exists**

> **Agent:** *(photo of a card)*
>
> **Sales Desk:** Gulf Star Contracting is already with us. Account owner: Priya. Last activity:
> quotation Q-0087 for AED 18,400, sent 3 December, still open.
> Ahmed Al Mansoori is a new contact there. I can add him to the account and tell Priya you met
> him. Shall I?

**Quotation**

> **Agent:** quote Gulf Star 200 helmets model H2 and 50 vests, 10% discount
>
> **Sales Desk:** Draft for Gulf Star Contracting:
> 200 × Safety Helmet H2 at AED 28.00 = AED 5,600.00
> 50 × Hi-vis Vest at AED 15.00 = AED 750.00
> Discount 10%: −AED 635.00 · VAT 5%: AED 285.75 · **Total AED 6,000.75**
> Valid 15 days. Your discount limit is 5%, so this needs Omar's approval. Send it to him?
>
> **Agent:** yes
>
> *(Omar gets the summary with Approve and Reject buttons, and approves.)*
>
> **Sales Desk:** Approved. Here is quotation Q-0143. *(PDF)* I'll remind you to follow up on Thursday.

## 6. Scope

### Phase 1: capture, built-in CRM, quotations (the first release)

- Agents registered by phone number; the assistant only serves registered agents.
- Capture from a card photo, typed text, a voice note, or a shared WhatsApp contact.
- Duplicate check and a clear answer about who owns an existing account.
- Built-in CRM: companies, contacts, enquiries, a simple pipeline, notes, follow-ups.
- Quotations from the price list: draft in chat, discount limits, manager approval, numbered PDF.
- Follow-up reminders to agents; a daily summary to the manager.
- Dashboard for the manager and coordinator: enquiries, accounts, quotations, team activity.
- Import of existing customers and price list from Excel/CSV; export of everything.
- Projects on enquiries, units per product, delivery and payment terms on quotations (pilot needs).
- Product data sheets sent on request.
- English and Arabic.

### Phase 2: connectors and sending to the customer

- Connector to one external CRM (chosen with the first customer, see section 8).
- Send the quotation straight to the customer, by WhatsApp from the company number or by email.
- Quotation revisions, and "won" or "lost" with a reason.
- Reports: conversion by agent, time to quote, late follow-ups.

### Phase 3: later

- More connectors. Sales order after a won quotation. Visit check-ins. Targets and commissions.
- Customer-facing side: the customer accepts the quotation on WhatsApp.

### Not in scope

- A full CRM to compete with Salesforce or HubSpot (no marketing campaigns, no email sequences).
- Accounting, invoicing and stock (a link to the existing inventory module can come later).
- Reading the agents' personal WhatsApp chats. The assistant only sees what agents send it.
- WhatsApp groups. The assistant works in one-to-one chats.

## 7. Features in detail

### 7.1 Capture

| The agent sends | What the assistant does |
|---|---|
| Photo of a visiting card (front, or front and back) | Reads name, title, company, phones, email, website, address. English and Arabic cards. |
| Typed text ("Met Rashid from Al Noor Trading, 0501234567, needs 20 pallets") | Pulls out the same fields and the enquiry. |
| Voice note | Transcribes it, then treats it as text. |
| Shared WhatsApp contact | Takes the name and number from the contact card. |
| Forwarded customer message | Takes the enquiry text. **Limit:** WhatsApp does not pass on who originally sent a forwarded message, so the assistant asks the agent to share the contact or type the number. |
| Photo of a handwritten note, RFQ or LPO | Reads what it can and asks about the rest. |

Rules:

- The assistant always shows what it understood and asks for a "yes" before saving. The agent can
  correct it in plain words ("the mobile ends in 68, not 67").
- Anything it could not read is shown as missing, never guessed.
- The original photo is kept on the contact record.
- Several cards can be sent in a row (after an exhibition); each one is confirmed separately.

### 7.2 Duplicate check

Checked before anything is saved, in this order:

1. Same mobile number or same email address: the same person.
2. Same email domain or website (not gmail, hotmail and the like): the same company.
3. Company name that is nearly the same ("Gulf Star Contracting LLC" and "Gulfstar Contracting"):
   the assistant asks the agent "Is this the same company?".

When a match is found, the assistant tells the agent the account owner, the last activity and any
open quotation. What happens next follows the company's **lead rule**, set by the manager:

- **Owner keeps it** (default): the new contact or enquiry is added to the account, and the owner
  is told. The agent who brought it is recorded.
- **Open after N days:** an account with no activity for N days can be claimed by another agent.
- **Manager decides:** the manager gets a message and picks.

### 7.3 Built-in CRM

- **Company** (account): name, industry, address, emirate/country, website, TRN, owner, tags.
- **Contact:** name, title, phones, email, language, the card photo, which company.
- **Enquiry** (lead): what they need, source (visit, exhibition, referral, call), value estimate,
  stage, owner, next follow-up.
- **Stages:** New → Contacted → Quoted → Negotiating → Won / Lost. The company can rename them.
- **Activity log:** every note, quotation and stage change, with who and when. Agents add notes by
  message: "note for Gulf Star: they want delivery before Ramadan".
- **Questions in chat:** "what's open with Gulf Star?", "my follow-ups today", "who handles Al Noor?".
- **Visibility:** an agent sees their own accounts in full. For other accounts they see only that
  the account exists and who owns it. Managers see everything.

### 7.4 Quotations

- **Price list:** products and services with unit, price, VAT treatment, and an optional minimum
  price. Imported from Excel; edited in the dashboard. The existing catalog is reused.
- **Drafting in chat:** the agent names the customer and items in plain words. The assistant
  matches items to the price list and asks when unsure ("H2 white or H2 yellow?"). Items not on
  the list need a manager's price.
- **Prices come from the price list only.** The assistant never invents a price. All sums are done
  by the server, not by the AI.
- **Discount limits and approvals:** each agent has a limit. A quotation outside the rules goes
  to a manager before any PDF exists. Section 7.8 describes the approval flows in full.
- **The document:** numbered PDF with the company's logo, address and TRN, the customer's details,
  items, discount, VAT at 5%, total, validity, payment and delivery terms, and the agent's name
  and number. English, or English and Arabic.
- **Delivery in phase 1:** the PDF comes back to the agent in the chat, and the agent forwards it
  to the customer. Direct sending to the customer is phase 2 (it needs the customer's consent and
  an approved WhatsApp template).
- **Afterwards:** status Draft → Awaiting approval → Sent → Won / Lost / Expired. A change makes a
  new revision (Q-0143 rev 2); old ones are kept.

### 7.5 Follow-ups and summaries

- Every enquiry and sent quotation gets a follow-up date (a default, or "remind me Sunday").
- The agent gets a morning message: today's follow-ups and anything overdue.
- The manager gets a daily summary: new enquiries, quotations sent and their value, overdue
  follow-ups by agent, deals won and lost.
- Quotations close to expiry are flagged.

### 7.6 Dashboard

For managers and coordinators, on the existing dashboard:

- **Enquiries board** by stage, with filters by agent and date.
- **Accounts and contacts**, with search, the activity log and the card photos.
- **Quotations:** list, PDF, approve or reject, revise.
- **Team:** agents, their phone numbers, discount limits, activity.
- **Set-up:** price list, quotation template and terms, stages, lead rule, numbering.
- **Import and export** (Excel/CSV).

Agents can also log in, but they are not required to. WhatsApp is their main screen. An agent's
login opens the sales desk pages only (enquiries, customers, quotations, their password); the rest
of the dashboard is closed to it.

### 7.7 Roles

| Role | Can do |
|---|---|
| Agent | Capture, see own accounts, draft quotations within their limit, add notes, mark won or lost. |
| Manager | Everything agents can, for all accounts. Approve discounts, reassign accounts, set rules. |
| Coordinator | Dashboard work: clean up records, edit quotations, import and export customers. No approvals, and no changes to the price list (prices decide what needs approval, so they stay with the owner and the managers). |
| Owner | Everything, plus team and billing. |

### 7.8 Manager approvals

**Principle: the server decides whether approval is needed, a person decides the answer, and no
quotation PDF exists until the answer is yes.** The AI never approves anything.

**What needs approval.** Rules the manager switches on and sets in the dashboard:

| Rule | Example setting |
|---|---|
| Discount above the agent's limit | Agent limit 5% |
| A price below the product's minimum price | Minimum set per product |
| Quotation total above a value | Above AED 100,000 |
| Terms outside the defaults | Credit longer than 30 days, validity longer than 15 days, free delivery |
| An item that is not on the price list | Any custom item or price |
| Taking over an account owned by another agent | Always |

**Who approves (decided for the first release).**

- **One level.** A manager approves. There is no second level for now.
- **Only a manager can approve.** Agents and coordinators cannot.
- **Nobody approves their own quotation.** A manager's own exception goes to another manager (or
  the owner).
- **These are settings, not fixed rules.** In Set-up › Approvals the owner can change who may
  approve (managers only, or managers and the owner), whether a person may approve their own
  quotation, and each rule and its limit. A second level can be added later as another setting.
- **Stand-in:** a manager who is away names a stand-in for those dates.

**The flow.**

1. The agent drafts the quotation in chat. The server checks the rules.
2. If approval is needed, the assistant says **which rule** and **who decides**, and asks the agent
   for a reason ("competitor quoted AED 26"). The reason is required.
3. The approver gets a WhatsApp message: customer and project, items, list total, the discount or
   term asked for, how far below minimum price (if at all), the agent's reason, and the last
   price this customer was quoted. Three buttons: **Approve**, **Reject**, **Change**.
4. The approver taps a button or simply writes ("ok but 8% max").
   - **Approve:** the quotation is numbered, the PDF is made and sent to the agent.
   - **Change (counter-offer):** the agent is told the new terms. If the agent accepts, the
     quotation is issued at those terms with no second request.
   - **Reject:** a reason is required and goes to the agent.
5. The same queue is on the dashboard ("Waiting for me"), for managers at a desk.

> **Sales Desk → Omar:** Approval needed · Priya · Gulf Star Contracting, Marina Tower project
> 200 × Safety Helmet H2, 50 × Hi-vis Vest · list total AED 6,350
> Asked: **10% discount** (her limit is 5%). Reason: competitor quoted AED 26 per helmet.
> Last quote to this customer: 5% on 3 December.
> [Approve] [Reject] [Change]
>
> **Omar:** 8% and payment in advance
>
> **Sales Desk → Priya:** Omar offers 8% with payment in advance instead of 10%. Issue the
> quotation on those terms?

**When nobody answers.**

- A reminder to the approver after 2 working hours (the time is a setting).
- After 1 working day, the request also goes to the stand-in, or to the other managers.
- The agent always sees the status ("waiting for Omar since 10:40") and can send a nudge or
  withdraw the request.

**After approval.**

- Approval covers **that exact quotation**. A revision that stays inside what was approved (same
  or smaller discount, same terms) needs no new approval. Anything beyond it goes back for one.
- Every request keeps its record: who asked, why, who decided, when, and what was changed. It is
  shown on the quotation in the dashboard and never printed on the customer's PDF.

**Safety.**

- An approver is recognised by their registered phone number. A forwarded approval message does
  nothing when someone else taps it.
- Approval requests to a manager who has not written in the last 24 hours go out as an approved
  WhatsApp template with the three buttons (a WhatsApp rule, see section 10).

**Reports for the owner:** average time to approve, how often each agent asks, and the average
discount given by agent and by product.

**Quotation statuses with approvals:** Draft → Awaiting approval → Approved →
Sent → Won / Lost / Expired. Side exits: Changes offered, Rejected, Withdrawn.

## 8. CRM connectors

Two ways to run it. The company picks one:

- **Built-in CRM** (phase 1, decided). ordr holds the records. Best for companies with no CRM
  today, like the pilot, which works in Excel.
- **Connected CRM** (phase 2). The company's own CRM is the master for companies, contacts and
  deals. The duplicate check runs against it. New records and notes are written into it.
  Quotations are made in ordr and attached to the deal as a PDF. ordr keeps the chat history and
  the card photos.

Candidates for the first connector, to be chosen with the first paying customer:

| CRM | Why consider it |
|---|---|
| Zoho CRM | Widely used by UAE small and mid-size companies. |
| Odoo | Common with trading and distribution; it also holds the price list and stock. |
| HubSpot | Popular with service companies; good API. |
| Salesforce | Larger companies; longest sales cycle for us. |
| Google Sheets / Excel export | Not a real connector, but enough for very small teams. |

Each connector is a real piece of work (login, field mapping, limits, error handling). The plan is
one connector done well, behind a common interface so the next ones are cheaper.

## 9. What exists already and what is new

| Already in ordr | New for this product |
|---|---|
| WhatsApp numbers, webhooks, message sending, templates | Routing: messages from registered agents go to the back-office assistant |
| Businesses, logins, roles, dashboard shell | Sales roles (agent, manager, coordinator) and discount limits, kept in a sales profile |
| AI assistant with server-checked tools; every action logged | New tool set: find or create company, contact, enquiry; draft quotation; notes; follow-ups |
| Reading photos sent on WhatsApp; voice-note transcription | Visiting-card reading tuned and tested on real cards; shared-contact messages |
| Catalog with prices, VAT, quotes worked out by the server | Price list with units and minimum prices; quotation documents and numbering |
| Staff recognised by phone number; approve/decline buttons (events team) | Approval rules, levels, counter-offers, reminders and stand-ins (section 7.8) |
| Daily summary to the owner on WhatsApp | Agent follow-up reminders; manager sales summary |
| Media storage (public pictures) | PDF generation (none today); private files for cards and quotations |
| — | CRM data: companies, contacts, enquiries, activities, duplicate matching |
| — | CRM connectors, import/export |
| — | Email sending (phase 2) |

### 9.1 Data model

**Principle: Sales Desk gets its own tables. Nothing that cafés, salons and academies use today is
renamed, removed or given a new meaning.** Every change to the database is an addition.

New tables (each record carries the id of the business it belongs to):

| Table | Holds | Notes |
|---|---|---|
| **Account** | A customer company: name, type (contractor, dealer, consultant…), address, emirate, website, TRN, owner (agent), tags | Also stores a cleaned-up name and the email domain, used by the duplicate check |
| **Contact** | A person at an account: name, title, phones, email, language, the card photo | Phone and email are stored in one standard form so the same number always matches |
| **Enquiry** | What the customer needs: summary, project and site, source, stage, estimated value, owner, next follow-up, lost reason | Numbered per business (ENQ-0142) |
| **Activity** | The log: notes, cards captured, stage changes, samples, visits, quotations sent | Who did it and when; never edited |
| **Quotation** | Header: number and revision, account, contact, enquiry, agent, status, totals, validity, payment and delivery terms, approval (who, when, decision), the PDF | Numbered per business (Q-0143 rev 2) |
| **Quotation line** | Item, unit, quantity, unit price, discount, line total | Keeps a **copy** of the item name and price at the time, so a later price change never alters an old quotation |
| **Sales member** | Each person on the sales team: name, WhatsApp number, sales role (agent, manager, coordinator), own discount limit, stand-in and away dates, language | As built: its own table, not an extension of the staff record. A dashboard login is optional and linked to it |

How they connect:

```
Business
 ├─ Team member ── Sales profile (role, discount limit)
 ├─ Price list item (existing product table + unit, minimum price)
 └─ Account ──┬─ Contact (card photo)
              ├─ Enquiry ──── Quotation ── Quotation lines ── Price list item
              └─ Activity (also linked to the enquiry or quotation it is about)
```

Existing tables, reused with small additions:

| Existing table | How Sales Desk uses it | Change |
|---|---|---|
| Product (the catalog) | The price list | Two optional fields: **unit** (bag, tonne, bulk) and **minimum price** |
| Team member (phone, name, language) | Recognises an agent by their WhatsApp number | None; the sales settings sit in the new Sales profile |
| Logins (owner, staff, crew) | Dashboard access | **None.** The sales role is checked only by Sales Desk screens, so the 15 existing role checks are not touched |
| Conversations and messages | Stores each agent's chat with the assistant, for the audit trail | Shown as "team chat", not as a customer |
| Business settings | Stages, lead rule, numbering, quotation template and terms | New settings keys only |

Existing tables Sales Desk does **not** use: Customer (the person chatting with a customer bot),
Order, payments, bookings, kitchen, inventory. A quotation is not stored as an order.

Rules for the data:

- Money is stored as whole fils, as everywhere in ordr. Totals and VAT are worked out by the
  server.
- Records are archived, not deleted, so the history stays complete.
- **Card photos and quotation PDFs are private files.** Today's picture storage is public (menu
  photos). Sales Desk adds private storage: a file opens only for a signed-in user of that
  business, or through a link that expires.

### 9.2 Web addresses

| Address | What it is |
|---|---|
| **sales.ordr.ae** | The product website for Sales Desk, like `pos.ordr.ae` and `booking.ordr.ae` |
| **app.ordr.ae** | Where managers and coordinators sign in. It is the same dashboard as today; a sales company sees the Sales Desk menu instead of orders and bookings |
| **A WhatsApp number per company** | Where agents send cards and ask for quotations. This is the agents' "address" |
| **api.ordr.ae** | The API, for connectors in phase 2 |
| `<company>.ordr.ae` (for example `minotti.ordr.ae`) | Not used in phase 1. Kept for later: a page where a customer views and accepts a quotation, or a sign-in page with the company's logo |

"sales" joins the list of names no business can take as its address (with app, api, pos, booking).

### 9.3 How companies are kept apart (multi-tenancy)

Sales Desk uses the same model that already separates RAZAT Cafe from every other business on
ordr. One system and one database serve all companies; each company is a **business** with its own
id.

- **Setting up a company.** The platform operator creates it in Admin › New merchant with the
  business type "Sales", and assigns it a WhatsApp number. Minotti is one business.
- **Every record belongs to one business.** Accounts, contacts, enquiries, quotations, price
  lists, team members and files all carry the business id, and every lookup is limited to it.
- **Signed-in users.** The login decides the business. The system never takes the business from
  what the browser or app sends, so a user cannot ask for another company's data.
- **WhatsApp.** A message is matched to a business by **the number it was sent to**, then the
  sender's number is checked against that business's team. Someone who is not on the team gets a
  short "this number is for the sales team" reply and nothing else. One person can be an agent at
  two companies without their data mixing.
- **The AI assistant.** For each message, its tools are tied to that business and that agent. It
  cannot name or reach another business, even if asked to.
- **Duplicate check and numbering** run inside one business only. Two companies can both have a
  customer called "Gulf Star" and a quotation Q-0001.
- **Settings per business:** stages, lead rule, discount limits, quotation template, terms.

What to know about this model:

- The separation is enforced by the application, not by separate databases. Each Sales Desk
  feature gets an automated test that one business cannot read another's records, as existing
  features have.
- The platform operator (you) can see the list of businesses and manage them.
- A large customer that demands its own database or server can be given a separate installation
  later. It is not needed for the pilot.

## 10. WhatsApp rules that shape the design

- **Agents message first, so replies are free-form.** WhatsApp allows free replies for 24 hours
  after a person's last message. Agents message the assistant all day, so normal work fits.
- **Reminders and summaries need approved templates** when the agent has not written for 24
  hours. This is the same mechanism ordr already uses for order updates and the daily summary.
- **Sending a quotation to a customer who has never messaged the number** needs an approved
  template and the customer's agreement to be contacted. This is why it is in phase 2.
- **A dedicated number per company for the back office** is recommended. Mixing the customer bot
  and the back-office bot on one number is possible later, by telling agents and customers apart
  by phone number.
- **Agents use their own phones.** Only their number is registered; nothing is installed.

## 11. Data, privacy and trust

- Visiting cards hold personal data. The company is the owner of that data; ordr processes it for
  the company. The UAE data protection law (PDPL) applies. Terms and a privacy notice need a legal
  review before launch.
- Data is kept per company and never shared between companies.
- When an agent is removed from the team, the assistant stops answering their number at once.
  Their accounts stay with the company and can be reassigned.
- Everything the assistant does is logged: who sent what, what was saved, who approved.
- The AI reads cards and messages to do the work. It does not decide prices or approvals.
- Full export at any time, so a company is never locked in.

## 12. How we will know it works

| Measure | Target for the pilot |
|---|---|
| Time from card photo to saved record | Under 1 minute |
| Card fields read correctly without correction | 9 in 10 cards |
| Enquiries captured per agent per week | Rising after week 2 (shows the habit formed) |
| Duplicates caught before saving | Every exact phone or email match |
| Time from request to quotation PDF (within limit) | Under 5 minutes |
| Follow-ups done on time | 70% or more |
| Agents active weekly | 80% of registered agents |

## 13. Risks

| Risk | What we do about it |
|---|---|
| Cards read wrongly (stylised fonts, Arabic, bad photos) | Always confirm before saving; never guess; test on a real set of UAE cards before the pilot. |
| Agents do not adopt it | It must be faster than doing nothing: one photo, one "yes". The manager's daily summary creates the pull. |
| Wrong match in the duplicate check | Exact matches are automatic; near matches are always a question to the agent. |
| A wrong price on a quotation | Prices only from the price list; sums by the server; limits and approval; nothing is sent to a customer without a person choosing to. |
| Connector work is larger than expected | Built-in CRM first; one connector, chosen with a paying customer. |
| Lead ownership disputes | A clear lead rule set by the manager, and a log of who registered what and when. |
| ordr's focus is split across products | Reuse the platform; keep phase 1 small; a pilot customer before phase 2. |

## 14. Decisions

**Decided**

| Question | Decision |
|---|---|
| Name and brand | **Sales Desk**, at `sales.ordr.ae` |
| Pilot customer | **Minotti Dry Mix** (dry mix building materials, Ras Al Khaimah) |
| CRM first step | **Built-in CRM first.** The pilot uses Excel, so data comes in by import. Connectors stay in phase 2. |
| Approvals | **One level; only a manager approves; nobody approves their own.** All three are settings the owner can change (section 7.8). |
| Dashboard design | Follow the layout patterns of mature inbox products such as Gallabox (left menu, list and detail side by side, pipeline board, saved views), in ordr's own colours and wording. |

**Assumed unless you say otherwise**

| Question | Working assumption |
|---|---|
| Quotation rules | Customer-specific prices wait until we see Minotti's price list. Minimum price per product is optional. |
| Sending to the customer | Phase 1: the agent forwards the PDF themselves. |
| Languages | English and Arabic. Voice notes in other languages are a pilot question for Minotti's team. |
| Lead rule default | "Owner keeps it"; the manager can change it. |

**Still open**

1. **Pricing** of the product (per agent per month, with a minimum per company?). Not needed to
   start the pilot. For reference, Gallabox charges AED 549 to 2,319 a month for 3 to 10 users.
2. **Minotti's inputs** listed in section 3.1.
3. **Minotti's approval rules:** who approves, the discount limits, and whether a second level
   (owner or general manager) is needed.

## 15. Suggested order of work

| Step | What | Size |
|---|---|---|
| 1 | Sales business type, agent registration, routing of agent messages to the back-office assistant | Medium |
| 2 | CRM data (companies, contacts, enquiries, activity), duplicate check, capture from card, text, voice and shared contact | Large |
| 3 | Dashboard: enquiries board, accounts, team, import/export | Large |
| 4 | Price list, quotation drafting, limits and approval, PDF | Large |
| 5 | Follow-up reminders, manager summary, WhatsApp templates | Medium |
| 6 | Pilot with one company; fix what real cards and real agents show | Medium |
| 7 | First connector; direct sending to customers; reports | Large |

Steps 1 to 5 are phase 1. Each step ends with something that can be shown working.

## 16. Status of the build (20 December 2026)

Steps 1 to 5 are built on the branch `claude/sales-desk`. Nothing is deployed.

**Built and tested**

- Sales business type, team with roles, own discount limits, stand-in while away, and Settings › Sales rules.
- Customer book with contacts, card photos, enquiries, history, the duplicate check and the "whose customer" rule.
- Price list with code, unit and lowest price; Excel/CSV import for customers and products; CSV export.
- Quotations: editor, numbering, one-level approval with every rule configurable, WhatsApp buttons for the manager, reminders and escalation, PDF, revise, won and lost.
- Follow-up reminders, the daily list for each person and the manager's summary.
- Dashboard in the inbox-style layout (list, history, side cards), in English and Arabic, light and dark, desktop and phone.
- Limited login for agents; price list and Demo page reserved for the owner and the managers.

**Built, not yet proven with real use**

- The Claude-backed assistant: tested with a scripted stand-in only. It needs a run with a real API key, real visiting cards and real voice notes.
- The quotation PDF layout: a clean default. It should be matched to the pilot customer's own quotations.
- The three WhatsApp templates are defined but not yet submitted to Meta.

**Needed from the pilot customer**

- The customer Excel file and the price list (for the import).
- Two or three real quotations (for the PDF layout and the terms).
- Who approves, and the discount limits per person.
- A few real visiting cards to test reading.

**Not started**: step 6 (pilot) and step 7 (connectors, sending to the customer, reports).
