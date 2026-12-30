// The body of a campaign landing page: one product, one promise, one action. Adverts point here, so the page has
// its own short header and footer (the visitor stays on it) and every button leads to the same request form or
// to WhatsApp. It shares the look of the distributors landing page (website/assets/landing/landing.css) and has
// its own small script (campaign.js). The wording comes from campaigns.mjs.
//
// `h` carries what build.mjs already has: ICONS, attr, links, asset, the contact details and the page URLs.
import { SPRITE, use } from "./landing.mjs";

export function campaignBody(p, lang, h) {
  const c = p[lang];
  const L = c.land;
  const { ICONS, attr, links, asset } = h;
  const tel = `tel:+${h.waNumber}`;
  const wa = `https://wa.me/${h.waNumber}?text=${encodeURIComponent(L.waQuestion)}`;
  const logo = `<span>ordr<span>.ae</span></span>`;
  const block = (key) => c.blocks.find((b) => b.key === key);

  const head = (b) => `<div class="m-head"><div class="kicker">${b.label}</div><h2>${b.title}</h2>${b.intro ? `<p>${b.intro}</p>` : ""}</div>`;
  const cards = (b, soft) => `<section${soft ? ` class="m-soft"` : ""}${b.id ? ` id="${b.id}"` : ""}><div class="wrap space">${head(b)}<div class="m-cards c${b.cards.length}">${b.cards.map(([icon, title, line], i) => `<div class="m-card">${b.numbered ? `<span class="m-step">${i + 1}</span>` : ICONS[icon]}<h3>${title}</h3><p>${links(line, lang)}</p></div>`).join("")}</div>${b.foot ? `<p class="footnote">${b.foot}</p>` : ""}</div></section>`;
  const ticks = (list) => (list ? `<ul class="m-ticks">${list.map((x) => `<li>${use("check")}<span>${x}</span></li>`).join("")}</ul>` : "");
  const cell = (x) => (Array.isArray(x) ? `<span class="m-chip m-${x[1]}">${x[0]}</span>` : `<span>${x}</span>`);
  // A row shows a real screen of the product where there is one, and a labelled drawing where there is not.
  const picture = (r) => r.img
    ? `<figure class="c-shot"><img src="${asset(`shots/${r.img}.webp`)}" width="1600" height="1000" loading="lazy" alt="${attr(r.alt)}"></figure>`
    : `<figure class="m-mock" role="img" aria-label="${attr(r.draw.alt)}"><div><b class="m-label">${r.draw.label}</b>${r.draw.rows.map((row) => `<div class="m-line" style="grid-template-columns:${r.draw.cols}">${row.map(cell).join("")}</div>`).join("")}${r.draw.foot ? `<span class="m-foot">${r.draw.foot}</span>` : ""}</div><figcaption>${r.draw.caption}</figcaption></figure>`;
  const rows = `<section id="product"><div class="wrap space">${head(L.features)}<div class="m-rows">${c.showcase.map((r) => `<div class="m-row"><div class="m-copy"><div class="kicker">${r.label}</div><h3>${r.h}</h3><p>${r.p}</p>${ticks(r.ticks)}</div>${picture(r)}</div>`).join("")}</div></div></section>`;
  // The hero picture: a WhatsApp conversation with the assistant, and what it produced.
  const chat = L.chat;
  const bubble = ([who, text], i) => who === "chips"
    ? `<div class="c-chips" style="--i:${i}">${text.map((t) => `<span>${t}</span>`).join("")}</div>`
    : `<p class="c-${who}" style="--i:${i}">${text}</p>`;
  const art = `<div class="c-art" role="img" aria-label="${attr(chat.alt)}"><div class="c-phone"><div class="c-top"><i>${use("wa")}</i><div><b>${chat.name}</b><small>${chat.status}</small></div></div><div class="c-thread">${chat.messages.map(bubble).join("")}</div></div><div class="c-result" style="--i:${chat.messages.length}"><i>${use("check")}</i><div><b>${chat.result[0]}</b><small>${chat.result[1]}</small></div></div></div>`;
  const strings = { product: p.label.en, intro: L.form.intro, sendWa: L.form.sendWa, retry: L.form.retry, orCall: L.form.orCall, sending: L.form.sending, busy: L.form.busy, sent: L.form.sent };

  return `${SPRITE}
<header><div class="wrap bar">
<a href="#top" class="logo" dir="ltr">${logo}</a>
<nav id="nav"><a href="#how">${L.nav[0]}</a><a href="#uses">${L.nav[1]}</a><a href="#product">${L.nav[2]}</a><a href="#faq">${L.nav[3]}</a><a href="#contact">${L.contact.nav}</a></nav>
<div class="tools"><a id="lang" href="${h.otherUrl}" hreflang="${lang === "ar" ? "en" : "ar"}">${use("globe")}<span lang="${lang === "ar" ? "en" : "ar"}">${lang === "ar" ? "English" : "العربية"}</span></a>
<a class="btn outline" id="chat" data-contact="header" href="${wa}" target="_blank" rel="noopener">${use("wa")}<span>${L.waUs}</span></a>
<button class="mobile" id="hamburger" aria-expanded="false" aria-controls="nav" aria-label="${attr(L.menu)}">${use("menu")}</button></div>
</div></header>
<main id="top">
<section class="hero">
<div class="wrap hero-grid c-hero">
<div class="pitch">
<div class="kicker">${use("spark")}<span>${L.kicker}</span></div>
<h1><span>${L.h1[0]}</span><br><strong>${L.h1[1]}</strong></h1>
<p>${L.lead}</p>
<div class="actions"><button class="btn primary" data-lead="hero">${L.cta}</button><a class="btn watch" href="#how">${use("play")}<span>${L.watch}</span></a></div>
<div class="checks">${L.checks.map((x) => `<span>${use("check")}<span>${x}</span></span>`).join("")}</div>
</div>
${art}
</div>
</section>
<section class="systems c-for"><div class="wrap"><p>${L.madeFor[0]}</p><div class="c-trades">${L.madeFor[1].map((x) => `<span>${x}</span>`).join("")}</div></div></section>
${cards(block("how"), false)}
${cards(block("uses"), true)}
${rows}
${cards(block("why"), true)}
<section class="wrap space faq" id="faq"><div><div class="kicker">${L.faq.kicker}</div><h2>${L.faq.h2}</h2>
<p>${L.faq.p}</p>
<a class="textlink" href="${tel}" dir="ltr">${h.phone}</a></div>
<div id="answers">${c.faq.map(([q, a]) => `<details><summary>${q}</summary><p>${links(a, lang)}</p></details>`).join("")}</div></section>
<section class="m-soft" id="contact"><div class="wrap space">${head({ label: L.contact.kicker, title: L.contact.h2, intro: L.contact.p })}
<div class="m-ways">
<a class="m-way" data-contact="whatsapp" href="${wa}" target="_blank" rel="noopener">${use("wa")}<b>${L.contact.ways.wa[0]}</b><span dir="ltr">${h.phone}</span><small>${L.contact.ways.wa[1]}</small></a>
<a class="m-way" data-contact="call" href="${tel}">${use("phone")}<b>${L.contact.ways.call[0]}</b><span dir="ltr">${h.phone}</span><small>${L.contact.ways.call[1]}</small></a>
<a class="m-way" data-contact="email" href="mailto:${h.email}?subject=${encodeURIComponent(p.label.en)}">${use("mail")}<b>${L.contact.ways.email[0]}</b><span dir="ltr">${h.email}</span><small>${L.contact.ways.email[1]}</small></a>
</div></div></section>
<section class="end"><div class="wrap space center"><div class="kicker">${L.end.kicker}</div><h2>${L.end.h2}</h2>
<p>${L.end.p}</p>
<button class="btn primary" data-lead="footer">${L.end.cta}</button></div>
<footer class="wrap"><a href="${h.home}" class="logo" dir="ltr">${logo}</a><span>${L.place}</span>${h.product === h.home ? "" : `<a class="m-quiet" href="${h.product}">${L.fullPage}</a>`}<a class="m-quiet" href="${h.home}">${L.allProducts}</a><a href="mailto:${h.email}">${h.email}</a><a href="${tel}" dir="ltr">${h.phone}</a></footer></section>
</main>
<a class="m-float" data-contact="float" href="${wa}" target="_blank" rel="noopener" aria-label="${attr(L.contact.float)}">${use("wa")}<span>${L.contact.float}</span></a>
<dialog id="lead" aria-labelledby="lead-title"><form id="request" data-api="${h.api}" data-copy="${attr(JSON.stringify(strings))}">
<button id="closeDialog" type="button" aria-label="${attr(L.form.close)}">${use("close")}</button>
<div class="kicker">${L.form.kicker}</div>
<h2 id="lead-title">${L.form.h2}</h2>
<p>${L.form.p}</p>
<label><span>${L.form.name}</span><input name="contact" autocomplete="name" required maxlength="60" pattern=".*\\S.*"></label>
<label><span>${L.form.company}</span><input name="company" autocomplete="organization" required maxlength="90" pattern=".*\\S.*"></label>
<label><span>${L.form.phone}</span><input name="phone" type="tel" dir="ltr" autocomplete="tel" required maxlength="24" pattern="[0-9+ ()\\-]{7,24}" placeholder="+971 5X XXX XXXX"></label>
<label class="m-hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
<button type="submit" value="whatsapp" class="btn primary">${use("wa")}<span>${L.form.whatsapp}</span></button>
<button type="submit" value="send" class="btn alternative">${use("mail")}<span>${L.form.send}</span></button>
<small id="confirm" role="status">${L.form.note}</small>
</form></dialog>`;
}
