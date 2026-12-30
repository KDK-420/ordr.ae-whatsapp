// The body of the distributors landing page. It follows the template in website/assets/landing (hero with the
// warehouse art, ERP strip, sample order, calculator), then the longer content from distributors.mjs
// (what orders cost, what the product handles, feature drawings, how we start, what we measure, who it helps,
// details), then the questions, the contact section and the closing call. A WhatsApp button stays in the corner. The page has its own short header and footer, so an advert's visitor stays on it.
//
// `h` carries what build.mjs already has: ICONS, attr, links, asset, the contact details and the page URLs.

export const SPRITE = `<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true">
<symbol id="wa" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" fill-rule="evenodd" d="M12 1a10.94 10.94 0 0 0-9.5 16.4L1 23l5.76-1.48A11 11 0 1 0 12 1Zm0 2a9 9 0 0 0-7.56 13.92l-.87 3.49 3.48-.91A9 9 0 1 0 12 3ZM8.6 6.9c-.45 0-1.1.24-1.58.91-1.02 1.43-.51 3.18.34 4.44 1.47 2.19 3.6 4.08 6.38 4.87 1.55.44 3.38-.19 3.84-1.66.1-.35.14-.83-.03-1.01-.23-.25-2.45-1.38-2.82-1.34-.46.05-1.04 1.51-1.57 1.47-.74-.05-3.67-2.08-3.84-3.24-.04-.23.98-1.01.99-1.46.01-.33-.92-2.37-1.02-2.58-.13-.29-.28-.4-.69-.4Z"/></symbol>
<symbol id="globe" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.7"/><ellipse cx="12" cy="12" rx="4.3" ry="9.7"/><path d="M2.5 12h19"/></symbol>
<symbol id="doc" viewBox="0 0 24 24"><path d="M6 2h8l5 5v13q0 2-2 2H6q-2 0-2-2V4q0-2 2-2ZM14 2v6h5M8 12h7M8 16h5"/></symbol>
<symbol id="play" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="m10 8.6 5.4 3.4-5.4 3.4z" fill="currentColor" stroke-width="1.3"/></symbol>
<symbol id="spark" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M9 4Q10.6 12.7 18 14Q10.5 15 9 24Q7.6 15.2 0 14Q7.6 12.7 9 4M18 0Q19 5 24 6Q19 7 18 12Q17 7 12 6Q17 5 18 0"/></symbol>
<symbol id="check" viewBox="0 0 24 24"><path d="m4.4 12.4 5.1 5 10-11" stroke-width="2.6"/></symbol>
<symbol id="close" viewBox="0 0 24 24"><path d="m5 5 14 14M5 19 19 5"/></symbol>
<symbol id="mail" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m3 6 9 7 9-7"/></symbol>
<symbol id="menu" viewBox="0 0 24 24"><path d="M3 6h18M3 12h18M3 18h18"/></symbol>
<symbol id="clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></symbol>
<symbol id="phone" viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92Z"/></symbol>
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
    <svg class="spinner" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" opacity=".17"/><path d="M12 3a9 9 0 0 1 9 9"/></svg>
    <i class="done">${use("check")}</i>
  </div>
</div>
<button class="motion" type="button">
  <svg class="pause" aria-hidden="true" viewBox="0 0 24 24"><rect x="5" y="4" width="5" height="16" rx="1"/><rect x="14" y="4" width="5" height="16" rx="1"/></svg>
  <svg class="resume" aria-hidden="true" viewBox="0 0 24 24"><path d="M6 3 21 12 6 21Z"/></svg>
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
