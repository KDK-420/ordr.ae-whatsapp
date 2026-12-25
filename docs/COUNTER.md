# The shop counter (`<slug>.ordr.ae/pos/api.php`)

A grocery shop that already has a till screen its staff know does not get a new one. The screen
stays exactly as it is — its own page, its own `api.php?a=<action>` calls, its own cookies — and
ordr answers behind it. Khaleel's rule: "i dont want to lose anything from the current POS the
employees are using now" / "i dont need the employees to start learning again".

So the contract is the shop's, not ours: the path, the query, the cookie names, the statuses, the
key order in every answer, and the wording of every message in English, Arabic and Amharic. The
recorded answers from the shop's own server are the authority
(`~/420Vegetables/docs/counter-api/samples`, replayed with that folder's `replay.py`).

## What is built

| # | Piece | State |
|---|-------|-------|
| 1 | Grocery lines, PLU and SKU on a product | done (`claude/grocery-lines`) |
| 2 | `boot`, `login`, `logout` | done |
| 3 | `scan` and `sale`, with the printed invoice | done |
| 4 | Talabat | the sale's own rescaling is in; the rest open |
| 5 | `day` and cancel | `day` done; cancel open |
| 6 | Online orders, "Bill it", `invoice_pdf` | open |
| 7 | The admin pages | open |
| 8 | Parity sweep | open |

## How it is put together

- `counter.controller.ts` — the screen's endpoint. Checks in the shop's own order: session, then
  `X-CSRF` on a POST, then `boot` and `login` (no sign-in needed), then everything else behind a
  401, then 404. A POST answers 200, not Nest's 201, because the screen reads the status.
- `counter.service.ts` — the till's session, who is at it, sign-in and the product grid.
- `counter.catalogue.ts` — one reading of the catalogue for the grid, the label reader and the
  sale, so the three cannot disagree about a product's id or price. Also reads the tenant's label
  layout and invoice wording from `settings.counter`.
- `label.ts` — a scanned or typed code, as a pure function: a scale label, a barcode, a scale
  number, a price-only label.
- `sale.ts` — the sale's arithmetic, pure: the order of the checks, the label-price tolerance, the
  discount and its ceiling, Talabat's rescaling, the change.
- `receipt.ts` — the invoice, pure: the 80 mm slip and the same thing as WhatsApp text.
- `counter-sale.service.ts` — writes the sale down and answers with the invoice, and answers
  `day` from the orders it wrote.
- `day.ts` — the day's takings, pure: what counts, what a cancelled sale does to the figures, and
  what happens to money the till cannot file under one of its four methods.

Nothing in `label.ts`, `sale.ts` or `receipt.ts` touches the database or the clock, so every rule
can be replayed against the recordings without a server.

## A counter sale is an ordinary order

There is no separate sales table. One sale is one `Order` with `source: "pos"`, its lines priced
by `sale.ts`, and one `OrderPayment` carrying what was handed over and the change. The shop's sale
`status` is really a payment status, so:

- cash, card and transfer land `paymentStatus: "paid"`, with a payment written;
- Talabat lands `unpaid` with **no** payment written, because Talabat has not paid yet; the balance
  is the total and it is due fourteen days later;
- a cancelled sale (item 5) becomes a cancelled order, never a deleted one.

A counter sale is **terminal from the moment it is created** — it starts in the blueprint's own
completed state, not its initial one. A sale at a counter is over before the order exists: the
customer is already walking out with the goods. If it were created "placed", a shop taking a
hundred walk-in sales a day would set off the phone app's new-order alert a hundred times and
fill its Orders list with sales that need nothing.

The invoice number is the order's own per-tenant number: `P-000004`.

A weighed line keeps `quantity: 1` and carries `measure: 0.385`, `measureUnit: "kg"` and
`lineSource: "label"`. The day report, the reports and the dashboard therefore see a counter sale
without knowing the counter exists.

## VAT is the tenant's own business

The invoice reads its rate and registration number from `settings.counter.receipt`. A tenant that
sets a rate gets "Tax Invoice / فاتورة ضريبية" with the taxable amount and the tax inside the
total. A tenant that sets none — the default — gets "Invoice / فاتورة" and "Price is final. No VAT
is charged." in both languages, and no registration number is printed. Nothing is assumed either
way: 420 Vegetables is registered and charges 5%; KDK420 is not registered and charges none.

## Trying it

```
pnpm --filter @ordr/api exec tsx src/cli/counter-dev.ts [path to before.json]
```

A counter in memory, seeded from the shop's recorded starting data, at
`http://corner.localhost:3000/pos/api.php?a=boot`. Owner `tester` / `owner-password-1`; staff PINs
`1:1234,2:4321`. Start it fresh before a replay: wrong tries are remembered for fifteen minutes,
so a second run inside the window is blocked and the lockout samples will differ.

Then, from `~/420Vegetables/docs/counter-api`:

```
COUNTER_REPLAY_PIN=4321 COUNTER_REPLAY_OWNER_PASSWORD=owner-password-1 \
  python3 replay.py --base http://corner.localhost:3000/pos/ --only 01-27,43-50
```

One replay per fresh counter: each run rings up real sales, so a second run against the same
process doubles the day and the invoice numbers move on. Both environment variables are needed —
without `COUNTER_REPLAY_OWNER_PASSWORD` the tool stops at sample 47 and prints no tally at all.

Last run: 01-27 is **32 of 32 identical**; adding 43-50 gives **39 of 40**, the one difference
being sample 49's invoice number, which is 7 here and 8 in the recording because sample 33
("Bill it") is not built yet and so takes no number.
