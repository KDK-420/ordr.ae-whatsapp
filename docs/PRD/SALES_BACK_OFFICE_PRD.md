# Sales Desk: a sales back office on WhatsApp

Product requirements, draft 2 · 19 December 2026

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
- **Discount limits:** each agent has a limit. Above it, or below an item's minimum price, the
  quotation goes to the manager, who approves or rejects with one tap on WhatsApp.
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

Agents can also log in, but they are not required to. WhatsApp is their main screen.

### 7.7 Roles

| Role | Can do |
|---|---|
| Agent | Capture, see own accounts, draft quotations within their limit, add notes, mark won or lost. |
| Manager | Everything agents can, for all accounts. Approve discounts, reassign accounts, set rules. |
| Coordinator | Dashboard work: clean up records, edit quotations, import and export. No approvals. |
| Owner | Everything, plus team and billing. |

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
| Businesses, logins, roles, dashboard shell | Agent, manager and coordinator roles; discount limits |
| AI assistant with server-checked tools; every action logged | New tool set: find or create company, contact, enquiry; draft quotation; notes; follow-ups |
| Reading photos sent on WhatsApp; voice-note transcription | Visiting-card reading tuned and tested on real cards; shared-contact messages |
| Catalog with prices, VAT, quotes worked out by the server | Price list with units and minimum prices; quotation documents and numbering |
| Staff recognised by phone number; approve/decline buttons (events team) | Discount approval by button |
| Daily summary to the owner on WhatsApp | Agent follow-up reminders; manager sales summary |
| Media storage | PDF generation (none today) |
| — | CRM data: companies, contacts, enquiries, activities, duplicate matching |
| — | CRM connectors, import/export |
| — | Email sending (phase 2) |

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

**Assumed unless you say otherwise**

| Question | Working assumption |
|---|---|
| Quotation rules | One discount limit per agent; above it the manager approves. Minimum price per product is optional. Customer-specific prices wait until we see Minotti's price list. |
| Sending to the customer | Phase 1: the agent forwards the PDF themselves. |
| Languages | English and Arabic. Voice notes in other languages are a pilot question for Minotti's team. |
| Lead rule default | "Owner keeps it"; the manager can change it. |

**Still open**

1. **Pricing** of the product (per agent per month, with a minimum per company?). Not needed to
   start the pilot.
2. **Minotti's inputs** listed in section 3.1.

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
