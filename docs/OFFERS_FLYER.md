# Offers flyer (add-on)

A shop schedules a picture and one line of text. At that time it goes out on WhatsApp to every
customer who agreed to receive that shop's offers. Built for groceries; it works for any business
with a WhatsApp number.

## Switching it on

Admin › Store setup › the shop › **Offers flyer (add-on)**. Choose the pack: how many flyers the
shop may send in a calendar month (1,000, 2,000, 4,000, 10,000, or any number). 0 switches it off.
One flyer to one customer counts as one, because Meta charges for each marketing message.

Saving a pack sends the `ordr_weekly_offers` message to Meta for review (English and Arabic,
category MARKETING, a picture header, a "Stop offers" button). Nothing can be sent until Meta
approves it; the shop's page shows where that stands.

The pack is stored in the tenant's settings as `promo.monthlyLimit`.

## What the shop sees

Dashboard › **Offers flyer** (`/flyers`): flyers used this month, customers on the list, Meta's
approval, a form to schedule a flyer (picture, one line, day, time on the shop's clock, repeat
every week), the flyers with their counts, and the list of customers. Only the owner schedules,
changes, cancels, sends a test, and adds or removes customers; staff can look.

## Who receives it

Only customers who asked:

- they send the word OFFERS (or عروض) to the shop's WhatsApp number; the page gives a link to share;
- they tick the box at the online shop's checkout (unticked by default);
- the owner adds them, after ticking that the customer asked.

STOP (or إيقاف), or the button under a flyer, takes a customer off the list at once.

## Sending

`PromoService.tick` runs with the housekeeping every minute.

- A flyer waits while Meta has not approved the message; a day after its time it is marked not sent.
- Sending stops at the month's pack. The flyer says how many customers were left out.
- A message Meta reports as not delivered does not count towards the pack.
- If WhatsApp refuses every message in a round, the customers stay on the list and it tries again;
  after three such rounds the flyer stops with the reason.
- A flyer that repeats makes next week's copy when it finishes. The shop changes the picture and the
  line before then, otherwise the same offers go out again.

## Limits to know

- Meta limits how many people a new number may message in a day, and may hold back a marketing
  message from a person who has had many recently. Both show as "Not delivered".
- Flyers are not written into the customer's chat in the Inbox. When a customer replies to a flyer,
  the assistant does not know what the flyer said.
- Prices in a pack and Meta's charge per message are business decisions, not in the code.

## Where the code is

`apps/api/src/promo/` (service, routes, types), `apps/api/src/adapters/{memory,prisma}-promo.ts`,
migration `20261228090000_promo_flyers`, `apps/dashboard/components/promo/offers.tsx`,
`apps/dashboard/lib/promo.ts`.
