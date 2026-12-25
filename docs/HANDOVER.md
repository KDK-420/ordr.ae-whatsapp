# Handover — ordr.ae platform

Last updated: 26 Dec 2026.

## Where it stands (25 Dec, 18:40 Dubai)

- **Release approved, waiting only for the hour.** Khaleel confirmed in this chat that the three
  relayed yeses are his ("Yes, those are my words"; PMO had dated them 26 Dec, today is 25 Dec).
  The 420 app screens are ready (420 commits de2e3b2, 3b4088b). Asked him: run it tonight at
  02:00? **No answer yet. Do not run it without his answer and a heads-up in this chat first.**
- He asked whether the restart takes down the shop's POS: **no**. The till the employees use is
  the old system and does not run on ordr.ae (`/pos/api.php` answers 404 on the live server).
  Only the ordr.ae pages pause for about half a minute.
- **WhatsApp test number for 420:** steps sent to Khaleel. Needs no deploy (the add / SMS code /
  PIN / register flow is already live at app.ordr.ae/admin). The live pool has only RAZAT's
  (+971 50 655 9420) and ASAS's (+971 50 939 7420) numbers. Waiting for him to send the number,
  to check it is on no product before it is added. Not the shop's real 056 777 3420 (that goes last).
- **Scoped for 420, not built:** a stamp button on the counter (`a=card`, `a=stamp` tied to the
  sale with the minimum order, `a=reward`), and the customer's own card read by order token
  (`GET /v1/shop/:slug/loyalty/me?token=`). Khaleel said yes to asking Ordr.ae for the counter
  button; building is fine on a branch, each deploy is a separate yes.

## Release ready: `release/2026-12-26` (approved, not yet run)

The three branches below are merged into `release/2026-12-26`, cleanly, on top of `main`
(0ed4faa — the same commit the server runs, so the deploy is a fast-forward).
On the combined code: both typechecks clean, the dashboard production build passes, and
327 API tests pass (the one failure is the old date-dependent `events.e2e.test.ts`).

Khaleel's yes, relayed by PMO on 26 Dec, word for word:
- stamp card (`claude/loyalty-stamps`): "Yes, same restart (Recommended)"
- staff sign-in (`claude/staff-signin`): "Yes, same restart (Recommended)"
- demo flag (`claude/demo-tenant-flag`): "Yes, same restart (Recommended)"

His conditions: all three in ONE quiet-hour restart, only **after the 420 app's screens are
ready**, and **tell him in this chat before the restart**. It does NOT cover creating any
demo shop; each one is a separate yes.

### The restart, step by step
1. Tell Khaleel in this chat that the restart is starting, and why now.
2. Back up the database first (the release adds tables):
   `ssh ordr-vps /opt/ordr/deploy/backup.sh`
3. Fast-forward `main` to the release and push it.
4. `ssh ordr-vps /opt/ordr/deploy/deploy.sh` (pull, build, migrate on API start, restart, Caddy
   reload, wait for healthy).
5. Check: `/health`; the `20261225090000_loyalty_stamps` migration applied; a shop page
   (420-vegetables-fruits.ordr.ae) loads with no demo banner (no tenant has the flag yet);
   `GET /merchant/loyalty/settings` unauthenticated answers 401; razat-api.ordr.ae still answers.
6. Tell Khaleel and PMO it is done, with what was checked.

### If it goes wrong
The migration only creates three tables, so the previous code runs on the new database:
`ssh ordr-vps 'cd /opt/ordr && git checkout 0ed4faa && deploy/deploy.sh --no-pull'`, then put the
checkout back on `main`. The backup from step 2 is there if anything worse happens.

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

- Counter items 4–8: Talabat (the sale's own rescaling is in; the rest open), day +
  cancel, online / "Bill it" / invoice_pdf, admin pages, parity sweep.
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
