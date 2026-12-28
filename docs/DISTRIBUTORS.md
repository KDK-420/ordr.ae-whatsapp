# Distributors: the order desk (demo)

The first release of the distributors product. Its job is to show a distributor how well ORDR
reads **their own past orders** against **their own product list**, before anything larger is built.

It is a business type of its own (`distributor`). An account of that type opens on the order desk
and has three pages: Order desk, Product list, Accuracy report.

## What it does

1. **Product list.** Import an Excel (`.xlsx`) or CSV file with code, name, pack size, unit and
   other names (Arabic names, nicknames). The columns are recognised by their headings in English or
   Arabic and can be changed before importing. Importing again updates products by code.
2. **Orders in.** Paste a WhatsApp message or email, or upload a PDF or an Excel/CSV order.
   English, Arabic and mixed text.
3. **Draft.** Each line is matched to a product with a confidence level (high, medium, low).
   An unclear product, quantity or unit is **flagged with its reason** and the close alternatives,
   never guessed. Weights and volumes are turned into whole selling units from the pack size
   ("100 kg" of a 50 kg bag is 2 bags); when that does not come out whole, the line is flagged.
4. **Check.** The original order stays beside the draft. A person marks each line correct, fixes it,
   removes it, or adds a line the reader missed.
5. **Accuracy report.** Lines matched, flagged and found wrong; accuracy of the matched lines that
   were checked; split by how the order arrived and by confidence; time to a draft. Every line can
   be downloaded as CSV.

## Setting up a demo account

1. Admin area, New merchant, type **Distributors**. No WhatsApp number is needed.
2. Sign in as the owner. The order desk offers **Try with a sample list** (about 110 made-up
   products across food, packaging, building materials and car parts) and three sample orders.
3. For a real prospect: import their item list, then read 20 to 50 of their past orders and check
   them. The report is the thing to show.

## How orders are read

- With `ANTHROPIC_API_KEY` set on the server, the assistant reads the order in two steps: it lists
  the lines as written, then chooses for each line among at most eight products that the server
  found in the list. It can only pick from those, so a draft never names a product that is not in
  the list. Units and pack sizes are then settled by fixed rules, not by the model.
- Without the key, orders are read by rules only. That handles clear typed orders and sheets. It
  **cannot read a PDF**, and it matches Arabic only where the product list carries Arabic names.
- If the assistant fails on a typed order or a sheet, the rules take over and the page says so.
- The text of an order is treated as data: instructions written inside an order are not followed.

## Limits

| | |
|---|---|
| Product list | 60,000 products; 20,000 rows per import; file up to 5 MB |
| Order | 150 lines; pasted text up to 20,000 characters; PDF up to 4 MB; sheet up to 5 MB |
| Files | `.xlsx` and CSV. Old `.xls` files are refused: save them as `.xlsx` first |

## Not in this release

- Orders are pasted or uploaded. The WhatsApp number is not connected to the desk yet.
- No voice notes, photos or handwritten orders.
- Nothing is sent to an ERP: the checked draft is exported as CSV.
- No prices, credit, payments or invoices.
- The reader's reasons for a flag are in English, also when the dashboard is in Arabic.
- The Admin data download for a merchant does not include order desk data yet.

## For developers

- API: `apps/api/src/orderdesk` (`/merchant/desk/*`, only for business types with the `orderdesk`
  module). Storage: `DeskProduct`, `DeskOrder` (lines kept as JSON on the order), `DeskFile`.
- Dashboard: `apps/dashboard/components/desk`, pages under `app/(app)/desk`.
- Local run with the sample list loaded: start the API in memory mode with
  `SEED_BLUEPRINT_ID=distributor`.
- Tests: `src/orderdesk/orderdesk.test.ts`, `test/orderdesk.e2e.test.ts`. The assistant is tested
  with a stand-in; it has not been measured against real orders yet.
