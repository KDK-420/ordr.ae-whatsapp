# Public APIs

**Mobile apps:** the full reference for branded customer and staff apps (menu, orders, the till,
the kitchen screen, inbox) is at **https://api.ordr.ae/docs**, generated from the code
(`apps/api/src/developer/`). The machine-readable document is `https://api.ordr.ae/openapi.json`;
load it into Postman, Insomnia or an OpenAPI code generator. This page covers the older
website-embedding API below.

## Public availability API

For a business that wants to show what can be booked on its own website. One read-only address,
no key, callable from any website.

    GET https://app.ordr.ae/v1/sites/<slug>/availability

`<slug>` is the business's address name (the part before `.ordr.ae` on its public page).

It answers only for a business that has **published its page** (Settings › Website). Until then
it answers 404, exactly as if the business did not exist.

## What it returns

- **`classes`**: the group class sessions that can still be booked in the period, each with the
  places left. Academies only; empty for everyone else.
- **`services`**: each service booked by appointment (a lesson, a treatment, a court) with its
  free start times per day. Salons, sports venues and academies; empty for restaurants and shops.
  Resorts book by the night and are not covered.

It never returns who booked: no names, no phone numbers, no class size and no waiting-list length.

## Questions you can add

| Parameter | Meaning | Default |
|---|---|---|
| `days` | How many days to return, 1 to 14 | 7 |
| `from` | First day, `YYYY-MM-DD`. A day in the past is treated as today. | today |
| `lang` | `en` or `ar`, for names and the WhatsApp message | the business's language |
| `service` | Only this service's times (classes are always included) | all services |

A malformed `from` or `days` answers 400.

## Example

`GET /v1/sites/demo-academy/availability?days=2`

```json
{
  "slug": "demo-academy",
  "name": "Demo Fencing Academy",
  "vertical": "academy",
  "language": "en",
  "timezone": "Asia/Dubai",
  "from": "2026-12-07",
  "to": "2026-12-08",
  "generatedAt": "2026-12-07T04:00:00.000Z",
  "whatsapp": "971501234567",
  "classes": [
    {
      "id": "cls_kids_mon@2026-12-07",
      "classId": "cls_kids_foil",
      "name": "Kids Foil Beginners",
      "description": "Footwork, games and first bouts for children new to fencing.",
      "date": "2026-12-07",
      "time": "17:00",
      "startAt": "2026-12-07T13:00:00.000Z",
      "endAt": "2026-12-07T14:00:00.000Z",
      "durationMinutes": 60,
      "coach": "Coach Omar",
      "price": "AED 90.00",
      "priceMinor": 9000,
      "currency": "AED",
      "seatsLeft": 8,
      "status": "available",
      "waitlist": false,
      "minAge": 7,
      "maxAge": 11,
      "level": "Beginner",
      "bookUrl": "https://wa.me/971501234567?text=Hi%2C%20I%20would%20like%20to%20book%20Kids%20Foil%20Beginners%20on%20Mon%207%20Dec%2C%2017%3A00."
    }
  ],
  "services": [
    {
      "id": "svc_trial",
      "name": "Trial session",
      "durationMinutes": 45,
      "price": "Free",
      "priceMinor": 0,
      "currency": "AED",
      "bookUrl": "https://wa.me/971501234567?text=Hi%2C%20I%20would%20like%20to%20book%20Trial%20session.",
      "days": [
        { "date": "2026-12-07", "slots": [{ "time": "14:00", "startAt": "2026-12-07T10:00:00.000Z" }, { "time": "14:30", "startAt": "2026-12-07T10:30:00.000Z" }] },
        { "date": "2026-12-08", "slots": [] }
      ]
    }
  ]
}
```

Reading it:

- `date` and `time` are in the business's own time zone (`timezone`). `startAt` and `endAt` are
  the same moments in UTC, for code that needs an exact instant.
- A class session has `status` `"available"` or `"full"`. A full one with `waitlist: true` still
  takes names for the waiting list.
- A session staff cancelled, one that has started, or one outside the booking window is left out.
- A service's times already leave out hours when the coach or court is taken, including the
  hours a coach is teaching a group class.
- `bookUrl` opens WhatsApp with the request already typed. It is absent until the business has
  its WhatsApp number attached. For one particular time of a service, build the link yourself:
  `https://wa.me/<whatsapp>?text=` followed by the URL-encoded message.

## Booking

This API only shows availability. Booking happens in the WhatsApp chat the link opens, where the
assistant confirms the place, asks who it is for and applies the business's rules (age group,
pass, waiting list). A time shown here is checked again at that moment, so two visitors can never
both get the last place.

## Limits and freshness

- An answer may be up to about 30 seconds old.
- 120 requests a minute per visitor address; beyond that the answer is 429. A page that loads the
  data once per visit never comes near this.

## Putting it on a website

Paste this where the list should appear and change the slug:

```html
<div id="ordr-availability"></div>
<script>
  (async function () {
    const slug = "your-slug";
    const box = document.getElementById("ordr-availability");
    try {
      const res = await fetch("https://app.ordr.ae/v1/sites/" + slug + "/availability?days=7");
      if (!res.ok) return;
      const data = await res.json();
      const day = (iso) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: data.timezone }).format(new Date(iso));
      for (const c of data.classes) {
        const row = document.createElement("p");
        const places = c.status === "full" ? (c.waitlist ? "Full, waiting list open" : "Full") : c.seatsLeft + " places left";
        row.textContent = day(c.startAt) + " " + c.time + " · " + c.name + " · " + places + " ";
        if (c.bookUrl && (c.status === "available" || c.waitlist)) {
          const a = document.createElement("a");
          a.href = c.bookUrl;
          a.target = "_blank";
          a.rel = "noreferrer";
          a.textContent = c.status === "full" ? "Join the waiting list" : "Book on WhatsApp";
          row.appendChild(a);
        }
        box.appendChild(row);
      }
    } catch (e) {
      /* Show nothing rather than an error on the business's own page. */
    }
  })();
</script>
```

The business's own page on ordr.ae shows the same data under "Available this week"
(`apps/dashboard/components/site/availability.tsx`), which is a fuller example with appointment
times.

## For maintainers

- Code: `apps/api/src/site/availability.service.ts`, route in `site.controller.ts`, tests in
  `apps/api/test/availability.e2e.test.ts`.
- The answer is built field by field, so nothing private can ride along when a model gains a field.
- Appointment times for all services come from one read of the bookings
  (`SchedulingService.openSlots`), and answers are kept in memory for 20 seconds per business and
  question, so a busy website does not turn into database load.
