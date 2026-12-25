# Handover — ordr.ae platform

Last updated: 25 Dec 2026, overnight.

## Done overnight (25 Dec)

Two branches, both pushed, **neither deployed**. Nothing on ordr.ae has changed.

### `claude/demo-tenant-flag` — demo shops

A demo shop carries a real business owner's name and products, so without saying
otherwise it reads as their real site. Two things were missing and both are now built.

- **A notice on every public page.** Amber strip across the top: "Concept / demo by
  KDK420 — not the official site" in English and Arabic at once, not dismissible, no
  JavaScript needed. Under it the KDK420 line and contact block (contact@kdk420.ae,
  WhatsApp +971 50 11 22 420), per Khaleel's "KDK420 line + contact block".
- **A real off switch.** The four public surfaces each had a different gate and **two
  had none at all** — a grocery shop and the web chat were public from the moment the
  tenant existed. All four now go off together on one `retired` flag. The storefront
  editor still opens afterwards, so a retired demo can be read and revived.
- Set at creation (`isDemo` on `POST /admin/tenants`) or after
  (`POST /admin/tenants/:id/demo`, platform admin only). A missing or malformed
  `settings.demo` reads as "not a demo" — the safe reading for merchants already live.
- Tested: 6 unit + 13 end to end. Removing the grocery gate fails two of them. Checked
  in a browser at 375px and full width.

### `claude/staff-signin` — the shop's employees

- **A till that stays signed in.** A sign-in lasted 7 days from issue and nothing
  renewed it; `auth/refresh` existed and no page had ever called it. An open page now
  renews on load, every 6 hours, and when it returns to the front. A till in daily use
  never expires; a device untouched for a week still falls out. New test on the
  **cookie** path (the one a browser uses, never covered): shortening the cookie's life
  fails it.
- **A password page staff can find.** `/settings/password` already worked on a shop's
  own address and `me/password` is open to every role — but the staff apps live under
  `/admin` and link only to their own settings, so nobody could find it. The staff
  Settings page now carries a "Your account" card with a change-password form in place.
  No new route, no new permission.
- Verified as an employee in a browser: signed in, changed the password, old password
  refused (401), new one accepted (200).

### `claude/counter-api-session` — the shop counter

- **`day`, the till's day report** (item 5's first half). The shop's local day, this counter's
  own sales only, cancelled sales excluded, and money whose method the till cannot name still
  counted in the total rather than hidden — the one way a day report must not be wrong.
  6 unit tests, 3 end to end.
- The dev counter had been seeding the day's earlier sales as empty placeholders that existed
  only to hold invoice numbers. Harmless while nothing read them, wrong the moment `day` did:
  the recorded day is five sales of AED 98.68, two from before the recording and a third
  voided. They are now seeded as the fixture records them, so `day` is checked against the day
  the shop really had.
- **Replay against the shop's own recordings: 01-27 is 32 of 32 identical** (was 31 of 31);
  with 43-50, **39 of 40**. The only difference is sample 49's invoice number, 7 here against 8
  recorded, because "Bill it" is not built and so takes no number.
- Two replay gotchas now written down in `docs/COUNTER.md`: one run per fresh counter (each run
  rings up real sales), and without `COUNTER_REPLAY_OWNER_PASSWORD` the tool stops at sample 47
  and prints no tally, which reads like a hang.

### Findings that matter more than the code

- **Do not tick "Online store" on a grocery shop.** The grocery shop page is gated only
  on `blueprintId === "grocery"` (`shop.service.ts:118`) — no module. "Online store" is
  the `storefront` module, a different app, and the root page tries the storefront
  **first**. So ticking it does not add ordering; it **replaces** the grocery shop with
  a restaurant site. Run both ways on one tenant to be sure: off → "Paste your list.
  Get your basket."; on → "…Choose your size, milk and extras". Relayed to 420.
- **The account pages are on the shop's own host, without `/admin`.**
  `<shop>.ordr.ae/settings/password` and `/settings/staff` work;
  `/admin/settings` is the staff apps' own small page. The session cookie is host-only,
  so `app.ordr.ae` and a shop's host are already separate sign-ins in one browser — no
  private window needed.
- **An owner can reset another owner's password** (same tenant, no owner-on-owner
  block). So a second owner is the way back in without a platform operator.

## Remaining

- Counter items 4–8: Talabat (the sale's own rescaling is in; the rest open), **`day` done,
  cancel open**, online / "Bill it" / invoice_pdf, admin pages, parity sweep.
- The full reply to the 420 session's 14 QA findings (agreed to follow item 4).
- 420's blocker 3: a phone push when the app is closed.
- Owed to 420: the Talabat line (owed, received) in the financial report, and counting
  weighed lines by measure in the report's top sellers.
- Make the repo private — blocked on the deploy key being added to GitHub, then switch
  the server remote to SSH, prove a fetch, make private, verify `ssunils` still has
  access.
- Ordr.ae static marketing site (`ordr-website/`) still not deployed.
- `components/store/editorial.tsx` has a hardcoded `razat-cafe` hero fallback to clean up.
- Pre-existing failure: `test/events.e2e.test.ts` is date-dependent and also fails on
  `main`. Not caused by either branch.

## Needs Khaleel

1. **Deploy the demo flag** (`claude/demo-tenant-flag`). Restarts containers for every
   merchant, RAZAT and ASAS AL Madina included. Needs his own yes.
2. **Deploy the staff sign-in fixes** (`claude/staff-signin`). Same restart.
3. **Create the five demo shops** — each creation needs his yes, and the owner email per
   shop is still undecided.
4. **A PIN sign-in on the till** — not built. It is an authentication change and sales do
   not record who sold yet, so "who is at the till" has no consumer. Needs his yes on the
   shape before anyone builds it.
5. **Do not tick "Online store" on 420** (see above).
