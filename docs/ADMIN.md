# Admin area

The admin area is where the ordr.ae team runs the platform: merchants, WhatsApp numbers, store setup, sales across merchants, the team itself and a record of what everyone did. It lives at `app.ordr.ae/admin` and is separate from every shop's dashboard.

## Who signs in

Admin accounts ("operators") belong to no shop. They are kept in their own table and sign in at `app.ordr.ae/admin/login`, never at a shop's sign-in page. A shop login cannot open the admin area, and an operator login cannot open a shop dashboard except through "Open as this merchant" (below).

| Role | Can do |
|---|---|
| Owner | Everything, including the team, archiving a merchant and reading the activity record |
| Support | Merchants (create, edit, suspend, reactivate, logins, notes, open as merchant), WhatsApp numbers, store setup |
| Finance | Read merchants and numbers, sales across merchants |
| Read-only | Read merchants, numbers, sales and the activity record |

Every operator can change their own password and recovery codes.

## Signing in

1. Email and password (12 characters or more).
2. A six-digit code from an authenticator app. The first sign-in shows a QR code to set this up; it cannot be skipped.
3. After setup, eight recovery codes are shown once. Each works one time in place of the app.

Five wrong passwords or codes lock the account for 15 minutes. A session lasts 12 hours (`OPERATOR_SESSION_TTL_SECONDS`). A person added by an owner gets a temporary password and must choose their own before anything else opens.

## First run after the deploy

The database migration copies each active platform admin from the old setup into the new table as an owner, with the same email and password. Their shop login keeps working for their shop, but no longer carries admin rights. At their first visit to `/admin/login` they set up the authenticator app.

On a new server with no operators, the first owner is created from `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`.

## Locked out

Run on the server, in the folder with the compose file:

```
docker compose exec api node dist/cli/operator.js list
docker compose exec api node dist/cli/operator.js reset-password <email>
docker compose exec api node dist/cli/operator.js reset-two-step <email>
docker compose exec api node dist/cli/operator.js create-owner <email> <name>
```

`reset-password` prints a temporary password. `reset-two-step` clears the authenticator app and recovery codes, so the next sign-in sets them up again. Both end that person's open sessions. An owner can do the same for anyone else from the Team page.

## Merchants

Business types are sold in two product groups, the same two as on ordr.ae: **Small business** (restaurants, grocery, retail, salons, courts, resorts, academies, events) and **Enterprise services** (Sales Desk and Distributors). "New merchant" lists the business types under these two headings, and the merchants list shows each merchant's group, counts the open merchants in each, and can be filtered by a group or by one type. The group comes from `productGroup` in the business type's blueprint; nothing is stored on the merchant.

The merchant page shows the profile, contact, account status, logins, WhatsApp number, apps, team notes and recent activity.

- **Suspend** (needs a reason): the public site and store stop being served, staff cannot sign in and open sessions end within seconds, the assistant stops answering on WhatsApp, and the daily summary, sales reminders and template checks skip the merchant. Nothing is deleted. **Reactivate** brings it all back.
- **Archive** (owners only, needs a reason): the same as suspend, and its pooled WhatsApp numbers go back to the pool. The data stays.
- **Logins**: add a login, change a role, switch one off or on, reset a password. New and reset passwords are shown once.
- **Download data**: a JSON file with the profile, logins (no passwords), numbers (no tokens), notes, catalogue, the latest 5,000 orders and the customers of the latest 5,000 conversations. It does not hold message history, payments and expenses, stock or pictures; the file says so in its `about` section.
- **Open as this merchant**: asks for a reason, writes it to the activity record, then opens the merchant's dashboard as its owner for one hour (`SUPPORT_SESSION_TTL_SECONDS`). A bar at the bottom shows it is a support session; "Leave" ends it. Every change made during the session is recorded against the operator. A support session cannot be extended, and it works on a suspended merchant so support can look into it.

## Activity record

Every sign-in (and refused sign-in) and every change made in the admin area is kept: who, when, from which address, on which merchant, and what was sent. Passwords, tokens, codes and uploaded files are removed before saving. The record cannot be edited from the admin area. Owners and read-only operators can read it.

Known gaps: a request refused because the role does not allow it is not recorded, and the weekly offers flyer does not yet check whether the merchant is suspended.

## For developers

- API: `apps/api/src/operators/` (accounts, two-step, guard, audit, merchant management). Admin endpoints are under `/merchant/admin/*`; controllers carry `@OperatorArea()` and each route `@Requires(permission)` and `@Audit(action, summary)`. A route that changes something and names no permission is owners only.
- Cookie `ordr_admin`, token audience `operator`. Shop tokens and operator tokens are refused on each other's routes.
- Dashboard: `apps/dashboard/app/admin/`, `components/admin-area/`, `lib/admin.ts`. `proxy.ts` sends `/admin/*` on the app host to `/admin/login` without the cookie. On a merchant's own address `/admin` is still the staff apps.
- Tests: `apps/api/test/operators.e2e.test.ts`, `test/integration/operators.test.ts`; `test/helpers/operator.ts` gives a signed-in operator of any role.
