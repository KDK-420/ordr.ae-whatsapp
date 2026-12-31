# ordr.ae product website

The public marketing site, in English and Arabic. `pos/` is served as pos.ordr.ae, `booking/` as
booking.ordr.ae, `sales/` as sales.ordr.ae and `distributors/` as distributors.ordr.ae; everything else is
ordr.ae. `distributors/` is the landing page for adverts for ordr for Distributors, a product still in pilot:
its copy (`website-src/distributors.mjs`) offers a free test on past orders. It has its own layout, not the site's:
`website-src/landing.mjs` lays it out from the template in `assets/landing/` (its own styles, script, fonts and hero
art), with a short header and footer so an advert's visitor stays on the page. The sample order and the pictures
further down are examples and say so.
Static HTML, CSS and JavaScript with no dependencies. It is separate from the product, which lives
in `apps/`.

Run it locally:

    python3 -m http.server 3200 --directory website

Pushing a change here to `main` publishes it: `.github/workflows/website.yml` updates this folder on
the server, where Caddy serves it. Links to the product point at https://app.ordr.ae
(sign in, web chat demo, privacy policy).

Every page, `sitemap.xml` and `robots.txt` are generated. Edit `website-src/home.mjs` for the home
pages, `website-src/suite.mjs` for the ordr POS overview and its module pages (point of sale,
kitchen display, inventory, online ordering site, coffee shops), `website-src/sales.mjs` for the
Sales Desk page or `website-src/pages.mjs` for the
others, run `node website-src/build.mjs`, and commit the output. Run it after changing `assets/styles.css` or `assets/site.js` too, so pages pick up the new
file versions.

The phone on the home pages is a sample conversation in `assets/site.js`, in both languages. It
creates no real orders or bookings. Keep claims to what the product does today: see the "what is
mocked" section of docs/RUNBOOK.md before adding one.

The product screenshots in `assets/shots/` are real screens of the Daybreak Coffee demo
(`SEED_DEMO=coffee`), captured at twice the size and saved as WebP. Retake them when a screen
changes; a page names its pictures with `hero.img` and a section's `img`.

Each page carries its own `updated` date for the sitemap; set it when you change a page.

## The library: city pages, guides and blog

`website-src/library/` generates about 300 more pages on ordr.ae, in English and Arabic:

- `/uae/` and one hub per city (`/dubai/`, `/abu-dhabi/`, `/sharjah/`, `/ajman/`, `/ras-al-khaimah/`,
  `/fujairah/`, `/umm-al-quwain/`, `/al-ain/`), each listing a page per business type
  (`/dubai/restaurant-whatsapp-ordering/` and so on).
- `/guides/` and `/blog/`, with three guides and two blog posts per business type and ten general ones.

`verticals/<name>.mjs` holds one business type: the text of its city page (`{city}` and `{area}` are filled
in per city), one paragraph per city (`local`), and its five articles. `cities.mjs` holds the cities, their
neighbourhoods and a paragraph per way of selling. `posts.mjs` holds the general articles and `hubs.mjs` the
hub pages and the block on the home page. `index.mjs` turns all of it into pages.

After editing a content file, run `node website-src/library/check.mjs verticals/<name>.mjs` (or `posts.mjs`):
it checks lengths, links, placeholders and words that must not appear. To add a business type, copy
`verticals/restaurant.mjs`, import it in `index.mjs`, and run the check and the build.

Every page ends with "Talk to us": the team's WhatsApp (+971 50 11 22 420), hello@ordr.ae and links to the
live demos (`CONTACT` and `DEMOS` in `build.mjs`). The floating WhatsApp button on every page opens the same
chat. Demo links point only at the made-up Daybreak businesses and the demo salon, never at a customer's site.

`/whatsapp-automation/` is the hub of the series "WhatsApp automation in the AI era": 48 how-to articles in
`library/ai/*.mjs`, eight files of six, each in the same shape as `posts.mjs` and checked the same way
(`node website-src/library/check.mjs ai/start.mjs`). The articles live under `/guides/` and `/blog/` like the
others. They name no business, real or made up, give no figures and promise no results; keep it that way. The use-case
guides for trades ordr was not built for (`usecases-b2b.mjs`, and the clinic guide in `usecases-services.mjs`)
each say plainly what the product does not do for that trade; keep those limits when editing.

Under "Talk to us" every page has an enquiry form (`FORM` and `enquiryForm` in `build.mjs`, the script at the
end of `assets/site.js`). On a phone it writes the answers into a WhatsApp message to the team's number
and the visitor presses send. On a computer, where WhatsApp may not be installed, it posts them to the app at
`https://api.ordr.ae/v1/website/enquiries`, which forwards the enquiry to the team by email (the mailbox and
`ENQUIRY_EMAIL_TO` are set on the server) and stores nothing. If the app does not answer or cannot send the
email, the form opens WhatsApp instead, so the website can be published before the app is deployed.

Visitor analytics are off until an id is set in `ANALYTICS` in `website-src/build.mjs`. With `gaId` (a
Google Analytics 4 measurement id, `G-XXXXXXXXXX`) every page loads the Google tag, and "Book a demo" clicks
(`book_demo_click`), enquiries (`generate_lead`) and the landing pages' events are sent to it. With
`plausibleDomain` every page loads Plausible and the same clicks are counted as goals.
