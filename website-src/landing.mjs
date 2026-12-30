// The body of the distributors landing page. It follows the template in website/assets/landing (hero with the
// warehouse art, ERP strip, sample order, calculator), then the longer content from distributors.mjs
// (what orders cost, what the product handles, feature drawings, how we start, what we measure, who it helps,
// details), then the questions, the contact section and the closing call. A WhatsApp button stays in the corner. The page has its own short header and footer, so an advert's visitor stays on it.
//
// `h` carries what build.mjs already has: ICONS, attr, links, asset, the contact details and the page URLs.

// The small icons of the landing pages. Line icons are from Lucide (https://lucide.dev), ISC License: see
// LUCIDE-LICENSE.txt. The WhatsApp mark is from Simple Icons, CC0. Nothing here is hand-drawn.
export const SPRITE = `<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true">
<symbol id="wa" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></symbol>
<symbol id="globe" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></symbol>
<symbol id="doc" viewBox="0 0 24 24"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></symbol>
<symbol id="play" viewBox="0 0 24 24"><path d="M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z"/><circle cx="12" cy="12" r="10"/></symbol>
<symbol id="spark" viewBox="0 0 24 24"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"/><path d="M20 2v4"/><path d="M22 4h-4"/><circle cx="4" cy="20" r="2"/></symbol>
<symbol id="check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5" stroke-width="2.4"/></symbol>
<symbol id="close" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></symbol>
<symbol id="mail" viewBox="0 0 24 24"><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7"/><rect x="2" y="4" width="20" height="16" rx="2"/></symbol>
<symbol id="menu" viewBox="0 0 24 24"><path d="M4 5h16"/><path d="M4 12h16"/><path d="M4 19h16"/></symbol>
<symbol id="clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></symbol>
<symbol id="phone" viewBox="0 0 24 24"><path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"/></symbol>
</svg>`;

export const use = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;

export function landingBody(p, lang, h) {
  const c = p[lang];
  const L = c.land;
  const { ICONS, attr, links, asset } = h;
  const tel = `tel:+${h.waNumber}`;
  const wa = `https://wa.me/${h.waNumber}?text=${encodeURIComponent(L.waQuestion)}`;
  const logo = `<span>ordr<span>.ae</span></span>`;
  const block = (label) => c.blocks.find((b) => b.key === label);
  const systems = block("systems");
  // The hero animation plays the first order; the script swaps in the others, one per loop.
  const orders = [[L.note.parts[0], L.note.parts[1], L.note.match[0][1], L.note.match[1][1]], ...(L.note.more ?? [])];

  const head = (b) => `<div class="m-head"><div class="kicker">${b.label}</div><h2>${b.title}</h2>${b.intro ? `<p>${b.intro}</p>` : ""}</div>`;
  const ind = block("industries");
  const industries = ind ? `<section class="m-soft" id="${ind.id}"><div class="wrap space">${head(ind)}<div class="trades">${ind.items.map(([name, written, code, product]) => `<div class="trade"><h3>${name}</h3><small>${ind.written}</small><q>${written}</q><small>${ind.matched}</small><p><bdi dir="ltr">${code}</bdi><span>${product}</span></p></div>`).join("")}</div><p class="footnote">${ind.foot}</p></div></section>` : "";
  const cards = (b, soft) => `<section${soft ? ` class="m-soft"` : ""}${b.id ? ` id="${b.id}"` : ""}><div class="wrap space">${head(b)}<div class="m-cards c${b.cards.length}">${b.cards.map(([icon, title, line, status], i) => `<div class="m-card">${b.numbered ? `<span class="m-step">${i + 1}</span>` : status ? `<div class="m-top">${ICONS[icon]}<span class="m-chip m-${STATUS[status]}">${L.status[status]}</span></div>` : ICONS[icon]}<h3>${title}</h3><p>${links(line, lang)}</p></div>`).join("")}</div></div></section>`;
  // Where a job stands: in the paid pilot, running today (Sales Desk), or built after a pilot.
  const STATUS = { pilot: "ok", today: "file", later: "done" };
  const cell = (x) => (Array.isArray(x) ? `<span class="m-chip m-${x[1]}">${x[0]}</span>` : `<span>${x}</span>`);
  const mock = (d) => `<figure class="m-mock" role="img" aria-label="${attr(d.alt)}"><div><b class="m-label">${d.label}</b>${d.rows.map((r) => `<div class="m-line" style="grid-template-columns:${d.cols}">${r.map(cell).join("")}</div>`).join("")}${d.foot ? `<span class="m-foot">${d.foot}</span>` : ""}</div><figcaption>${d.caption}</figcaption></figure>`;
  const ticks = (list) => (list ? `<ul class="m-ticks">${list.map((x) => `<li>${use("check")}<span>${x}</span></li>`).join("")}</ul>` : "");
  const rows = `<section class="m-soft"><div class="wrap space">${head(L.features)}<div class="m-rows">${c.showcase.map((r) => `<div class="m-row"><div class="m-copy"><div class="kicker">${r.label}</div><h3>${r.h}</h3><p>${r.p}</p>${ticks(r.ticks)}</div>${mock(r.draw)}</div>`).join("")}</div></div></section>`;
  const details = `<section class="m-soft"><div class="wrap space">${head(L.details)}<div class="m-details">${c.sections.map((s) => `<div class="m-detail"><h3>${s.h}</h3><p>${links(s.p, lang)}</p>${ticks(s.ticks)}</div>`).join("")}</div></div></section>`;

  return `${SPRITE}
<header><div class="wrap bar">
<a href="#top" class="logo" dir="ltr">${logo}</a>
<nav id="nav"><a href="#demo">${L.nav[0]}</a><a href="#uses">${L.nav[1]}</a><a href="#calculator">${L.nav[2]}</a><a href="#faq">${L.nav[3]}</a><a href="#contact">${L.contact.nav}</a></nav>
<div class="tools"><a id="lang" href="${h.otherUrl}" hreflang="${lang === "ar" ? "en" : "ar"}">${use("globe")}<span lang="${lang === "ar" ? "en" : "ar"}">${lang === "ar" ? "English" : "العربية"}</span></a>
<a class="btn outline" id="chat" href="${wa}" target="_blank" rel="noopener">${use("wa")}<span>${L.waUs}</span></a>
<button class="mobile" id="hamburger" aria-expanded="false" aria-controls="nav" aria-label="${attr(L.menu)}">${use("menu")}</button></div>
</div></header>
<main id="top">
<section class="hero">
<div class="wrap hero-grid">
<div class="pitch">
<div class="kicker">${use("spark")}<span>${L.kicker}</span></div>
<h1><span>${L.h1[0]}</span><br><strong>${L.h1[1]}</strong></h1>
<p>${L.lead}</p>
<div class="actions"><button class="btn primary" data-lead="hero">${L.cta}</button><a class="btn watch" href="#demo">${use("play")}<span>${L.watch}</span></a></div>
<div class="checks">${L.checks.map((x) => `<span>${use("check")}<span>${x}</span></span>`).join("")}</div>
</div>
<div class="art" data-orders="${attr(JSON.stringify(orders))}">
<img fetchpriority="high" src="${asset("landing/warehouse.webp")}" width="1462" height="1076" alt="${attr(L.imgAlt)}">
<svg class="route" aria-hidden="true"><defs><path id="order-route" pathLength="1"/></defs><use href="#order-route" class="route-base"/><use href="#order-route" class="packet one"/><use href="#order-route" class="packet two"/></svg>
<div class="note in">
  <i class="wa">${use("wa")}</i>
  <div><b>${L.note.incoming}</b>
    <small><span class="order-part">${L.note.parts[0]}</span><span>${L.note.sep}</span><span class="order-part">${L.note.parts[1]}</span></small>
  </div>
</div>
<div class="note out">
  <i>${use("doc")}</i>
  <div class="phases">
    <div class="milk" aria-hidden="true"><b>${L.note.match[0][0]}</b><small>${L.note.match[0][1]}</small></div>
    <div class="juice" aria-hidden="true"><b>${L.note.match[1][0]}</b><small>${L.note.match[1][1]}</small></div>
    <div class="ready"><b>${L.note.ready[0]}</b><small>${L.note.ready[1]}</small></div>
  </div>
  <div class="signal" aria-hidden="true">
    <svg class="spinner" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
    <i class="done">${use("check")}</i>
  </div>
</div>
<button class="motion" type="button">
  <svg class="pause" aria-hidden="true" viewBox="0 0 24 24"><rect x="14" y="3" width="5" height="18" rx="1"/><rect x="5" y="3" width="5" height="18" rx="1"/></svg>
  <svg class="resume" aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"/></svg>
</button>
</div></div>
</section>
<section class="systems" id="systems">
<div class="wrap"><p>${L.systems}</p>
<div class="brands real" dir="ltr">${systems.logos.filter(([, file]) => file).map(([name, file, size]) => `<img src="${asset(`erp/${file}`)}" alt="${attr(name)}" loading="lazy" style="--h:${Math.round((size ?? 34) * 0.86)}px">`).join("")}</div></div></section>
${industries}
<section class="wrap space" id="demo">
<div class="center"><div class="kicker">${L.demo.kicker}</div>
<h2>${L.demo.h2}</h2>
<p>${L.demo.p}</p></div>
<div id="formats" role="group" aria-label="${attr(L.demo.formats)}"><button data-format="0" aria-pressed="true">${use("wa")}WhatsApp</button><button data-format="1">${use("doc")}PDF</button><button data-format="2"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18m-18 6h18M10 9v12"/></svg>Excel</button></div>
<div class="example"><div class="source"><div class="smalltitle"><span>${L.demo.order}</span><small>${L.demo.sample}</small></div><div id="received"></div></div>
<div class="draft"><div class="smalltitle"><span>${L.demo.draft}</span><small id="stat"></small></div>
<div id="lines"></div><div class="bottom"><span id="hint" role="status"></span><button class="btn primary" id="approve" disabled>${L.demo.approve}</button></div>
</div></div>
<p class="footnote">${L.demo.footnote}</p>
</section>
<section id="calculator"><div class="wrap space calc-grid">
<div><div class="kicker">${use("clock")}<span>${L.calc.kicker}</span></div><h2>${L.calc.h2}</h2>
<p>${L.calc.p}</p>
</div>
<div class="calc">
<label for="volume"><span>${L.calc.fields[0]}</span><output for="volume">80</output></label><input id="volume" type="range" min="1" max="500" value="80">
<label for="minutes"><span>${L.calc.fields[1]}</span><output for="minutes">4</output></label><input id="minutes" type="range" min="1" max="30" value="4">
<label for="days"><span>${L.calc.fields[2]}</span><output for="days">26</output></label><input id="days" type="range" min="1" max="31" value="26">
<label for="errors"><span>${L.calc.fields[3]}</span><output for="errors">2</output></label><input id="errors" type="range" min="0" max="20" value="2">
<div class="results" aria-live="polite"><div class="result"><strong id="total">139</strong><span>${L.calc.result}</span></div>
<div class="result"><strong id="fixes">42</strong><span>${L.calc.fixes}</span></div></div>
<button class="btn primary" data-lead="calculator">${L.calc.cta}</button>
</div></div></section>
${cards(block("problem"), false)}
${cards(block("uses"), true)}
${rows.replace('<section class="m-soft">', "<section>")}
${cards(block("start"), false)}
${cards(block("measure"), true)}
${cards(block("who"), false)}
${details}
<section class="wrap space faq" id="faq"><div><div class="kicker">${L.faq.kicker}</div><h2>${L.faq.h2}</h2>
<p>${L.faq.p}</p>
<a class="textlink" href="${tel}" dir="ltr">${h.phone}</a></div>
<div id="answers">${c.faq.map(([q, a]) => `<details><summary>${q}</summary><p>${links(a, lang)}</p></details>`).join("")}</div></section>
<section class="m-soft" id="contact"><div class="wrap space">${head({ label: L.contact.kicker, title: L.contact.h2, intro: L.contact.p })}
<div class="m-ways">
<a class="m-way" data-contact="whatsapp" href="${wa}" target="_blank" rel="noopener">${use("wa")}<b>${L.contact.ways.wa[0]}</b><span dir="ltr">${h.phone}</span><small>${L.contact.ways.wa[1]}</small></a>
<a class="m-way" data-contact="call" href="${tel}">${use("phone")}<b>${L.contact.ways.call[0]}</b><span dir="ltr">${h.phone}</span><small>${L.contact.ways.call[1]}</small></a>
<a class="m-way" data-contact="email" href="mailto:${h.email}?subject=${encodeURIComponent("ordr for Distributors")}">${use("mail")}<b>${L.contact.ways.email[0]}</b><span dir="ltr">${h.email}</span><small>${L.contact.ways.email[1]}</small></a>
</div></div></section>
<section class="end"><div class="wrap space center"><div class="kicker">${L.end.kicker}</div><h2>${L.end.h2}</h2>
<p>${L.end.p}</p>
<button class="btn primary" data-lead="footer">${L.end.cta}</button></div>
<footer class="wrap"><a href="${h.home}" class="logo" dir="ltr">${logo}</a><span>${L.place}</span><a class="m-quiet" href="${h.home}">${L.allProducts}</a><a href="mailto:${h.email}">${h.email}</a><a href="${tel}" dir="ltr">${h.phone}</a></footer></section>
</main>
<a class="m-float" data-contact="float" href="${wa}" target="_blank" rel="noopener" aria-label="${attr(L.contact.float)}">${use("wa")}<span>${L.contact.float}</span></a>
<dialog id="lead" aria-labelledby="lead-title"><form id="request" data-api="${h.api}">
<button id="closeDialog" type="button" aria-label="${attr(L.form.close)}">${use("close")}</button>
<div class="kicker">${L.form.kicker}</div>
<h2 id="lead-title">${L.form.h2}</h2>
<p>${L.form.p}</p>
<label><span>${L.form.name}</span><input name="contact" autocomplete="name" required maxlength="60" pattern=".*\\S.*"></label>
<label><span>${L.form.company}</span><input name="company" autocomplete="organization" required maxlength="90" pattern=".*\\S.*"></label>
<label><span>${L.form.phone}</span><input name="phone" type="tel" dir="ltr" autocomplete="tel" required maxlength="24" pattern="[0-9+ ()\\-]{7,24}" placeholder="+971 5X XXX XXXX"></label>
<label><span>${L.form.orders}</span><input name="orders" min="1" max="1000000" type="number" inputmode="numeric"></label>
<label class="m-hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
<button type="submit" value="whatsapp" class="btn primary">${use("wa")}<span>${L.form.whatsapp}</span></button>
<button type="submit" value="send" class="btn alternative">${use("mail")}<span>${L.form.send}</span></button>
<small id="confirm" role="status">${L.form.note}</small>
</form></dialog>`;
}
