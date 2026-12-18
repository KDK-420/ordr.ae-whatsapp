/** The getting-started guide shown at the top of the API reference (Markdown). */
export function developerGuide(baseUrl: string, tokenTtlSeconds: number): string {
  const days = Math.round(tokenTtlSeconds / 86400);
  const ttl = days >= 1 ? `${days} day${days === 1 ? "" : "s"}` : `${Math.round(tokenTtlSeconds / 3600)} hours`;
  return `
The ordr.ae API for mobile apps. Each app belongs to one business and does two jobs:

- **Customers:** browse the menu, price a basket, place an order and follow it, ask for an event package, chat with the business. No login: customers order as guests with a name and phone number.
- **Staff:** orders, WhatsApp conversations, the catalog, bookings, the POS till, the kitchen screen (KDS) and inventory. Staff sign in with the same email and password they use on the dashboard.

## One app per business

Each business gets **its own app** in the App Store and Google Play, with its own name, icon and colours. RAZAT Cafe is the first. Build one codebase and make a copy per business that differs only in its build settings:

| Setting | Example | Where it comes from |
|---|---|---|
| \`SLUG\` | \`razat-cafe\` | The business's web name (\`razat-cafe.ordr.ae\`) |
| App name, bundle id, app icon, splash | RAZAT Cafe, \`ae.ordr.razatcafe\` | Store listing, made per business |

Everything else comes from the API, so the owner can change it in the dashboard without a new release:

1. On launch, call \`GET /v1/apps/{SLUG}\`: the business's name, logo, colours, contact details and which **features** to show (ordering, delivery, dine-in, events, bookings, chat). Cache the answer and refresh it in the background.
2. Hide screens whose feature is \`false\`. Use \`theme.primary\` for buttons, \`theme.background\` and \`theme.text\` for screens.
3. The staff side of the same app (or a separate staff app for that business) signs in with \`slug\` in the body of \`POST /merchant/auth/login\`, so only that business's staff can sign in.

## Base URL

\`${baseUrl}\`

Every path below is relative to it. All requests and answers are JSON (UTF-8) unless an endpoint says otherwise.

## Businesses and slugs

Each business has a **slug**, the name in its web address: \`razat-cafe\` for \`razat-cafe.ordr.ae\`. Customer endpoints take the slug in the path (\`/v1/store/{slug}\`). Staff endpoints never do: the token already says which business you work for.

## Signing in (staff)

1. \`POST /merchant/auth/login\` with \`{"email": "...", "password": "...", "slug": "razat-cafe"}\`. With \`slug\`, logins from other businesses are refused with the same 401 as a wrong password.
2. Keep the \`token\` from the answer somewhere safe (the iOS Keychain, Android EncryptedSharedPreferences).
3. Send it on every staff request: \`Authorization: Bearer <token>\`.

A token lasts **${ttl}** (see \`expiresAt\`). Call \`POST /merchant/auth/refresh\` with the current token any time before then to get a fresh one, for example when the app opens. Once a token has expired, or the user was switched off, every call answers **401**: send the user back to the sign-in screen. \`GET /merchant/me\` tells you who is signed in, their role, the business and which modules it has (\`suite\`: storefront, pos, kds, inventory).

Roles: \`owner\` can do everything below, including settings and the catalog's set-up; \`staff\` works the orders, inbox, till, kitchen and stock, and gets **403** on owner-only changes; a \`crew\` login (event staff) may only use \`GET /merchant/me\` and the roster, and gets **403** elsewhere.

## Errors

Errors use HTTP status codes and a JSON body:

\`\`\`json
{ "statusCode": 400, "message": "a delivery needs an address", "error": "Bad Request" }
\`\`\`

\`message\` is written to be shown to a person. \`400\` invalid input, \`401\` sign in again, \`403\` not allowed for this login or business, \`404\` not found (or not published), \`409\` the state changed under you, \`429\` slow down.

## Rate limits

Public endpoints are limited per IP address: about 120 price quotes a minute, and 12 orders per business every 10 minutes. Over the limit you get **429**; wait and retry. Staff endpoints are not rate limited, but please do not poll faster than every few seconds.

## Placing an order safely (idempotency)

\`POST /v1/store/{slug}/orders\` and \`POST /merchant/pos/orders\` take a \`clientRef\`: a random string of 8 to 64 characters that **your app** makes once per order (a UUID is ideal). If the network drops and you send the same order again with the same \`clientRef\`, you get the first order back instead of a second one. Make a new \`clientRef\` only when the customer starts a new order.

## Money, prices and VAT

Amounts are integers in **fils** (minor units): \`1250\` is AED 12.50. Always ask the server for the price (\`/quote\`) instead of adding up prices in the app: the answer includes options, VAT and delivery fees exactly as the order will charge them.

## Languages

Businesses can run in English and Arabic. Customer endpoints take \`?lang=en\` or \`?lang=ar\` (or \`language\` in the body) and answer with names and messages in that language. Show Arabic right to left.

## Pictures

Picture URLs in answers are full URLs you can load directly. Staff apps upload a picture with \`POST /merchant/media\` (JPEG or PNG, base64, up to 5 MB) and then use the returned \`url\` (for example as a product photo).

## Live updates

- **Staff:** \`GET /merchant/suite/stream\` is a Server-Sent Events stream (\`text/event-stream\`). Each event says that orders or the kitchen board changed; reload what you show. Send the Bearer token as for any request. If your platform has no SSE client, poll \`GET /merchant/kds/board\` or \`GET /merchant/pos/orders\` every 5 to 10 seconds.
- **Customers:** poll \`GET /v1/store/{slug}/orders/{token}\` every 10 to 15 seconds while the order screen is open.

Push notifications to phones (APNs, FCM) are not available yet.

## Web apps and CORS

This host answers cross-origin requests from any origin (\`Access-Control-Allow-Origin: *\`), with the \`Authorization\` and \`Content-Type\` headers allowed. Cookies are not used here: always send the Bearer token.

## Versions

Paths starting \`/v1\` are the public, stable customer API. Fields may be **added** to answers at any time, so ignore fields you do not know. Anything that would break an app gets a new version instead.
`.trim();
}
