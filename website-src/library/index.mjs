// The library on ordr.ae: a page per business type in each UAE city, guides and blog posts per business type,
// and the hub pages that list them. Content lives in cities.mjs, posts.mjs and verticals/*.mjs; this file turns
// it into page objects in the same shape as pages.mjs, so build.mjs renders them like any other page.
// Keep claims to what the product does today: see "What is mocked" in docs/RUNBOOK.md.
import { cities } from "./cities.mjs";
import { hubs } from "./hubs.mjs";
import { posts } from "./posts.mjs";
import { posts as aiStart } from "./ai/start.mjs";
import { posts as aiTrust } from "./ai/trust.mjs";
import { posts as aiGrowth } from "./ai/growth.mjs";
import { posts as aiOperate } from "./ai/operate.mjs";
import { posts as aiOrdering } from "./ai/usecases-ordering.mjs";
import { posts as aiSales } from "./ai/usecases-sales.mjs";
import { posts as aiServices } from "./ai/usecases-services.mjs";
import { posts as aiB2b } from "./ai/usecases-b2b.mjs";
import academy from "./verticals/academy.mjs";
import cafe from "./verticals/cafe.mjs";
import events from "./verticals/events.mjs";
import grocery from "./verticals/grocery.mjs";
import hotel from "./verticals/hotel.mjs";
import restaurant from "./verticals/restaurant.mjs";
import retail from "./verticals/retail.mjs";
import sales from "./verticals/sales.mjs";
import salon from "./verticals/salon.mjs";
import sports from "./verticals/sports.mjs";
import travel from "./verticals/travel.mjs";

export const PUBLISHED = "2026-12-21";
// The "WhatsApp automation in the AI era" series (ai/*.mjs): six groups of articles under their own hub page.
// They are how-to guides with no named businesses and no figures; keep it that way when adding to them.
const AI_PUBLISHED = "2026-12-27";
const AI_HUB = "whatsapp-automation";
const aiGroups = [["start", aiStart], ["trust", aiTrust], ["growth", aiGrowth], ["operate", aiOperate], ["ordering", aiOrdering], ["services", aiServices], ["sales", aiSales], ["b2b", aiB2b]];
export const verticals = [restaurant, cafe, grocery, retail, salon, sports, hotel, academy, events, sales, travel];
export { cities };

const LANGS = ["en", "ar"];
const both = (make) => Object.fromEntries(LANGS.map((lang) => [lang, make(lang)]));

// Replaces {city}, {area} and {area2} in every string of a value. Link placeholders ({{slug}}) are left alone.
function fill(value, vars) {
  if (typeof value === "string") return value.replace(/(?<!\{)\{(city|area|area2)\}(?!\})/g, (_, key) => vars[key]);
  if (Array.isArray(value)) return value.map((item) => fill(item, vars));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, vars)]));
  return value;
}

const articleSlug = (a) => `${a.type === "blog" ? "blog" : "guides"}/${a.slug}`;
const citySlug = (city) => city.id;
const localSlug = (city, v) => `${city.id}/${v.slug}`;

function localPage(city, v, cityIndex, verticalIndex) {
  const next = cities[(cityIndex + 1) % cities.length];
  return {
    slug: localSlug(city, v), host: "main", path: `/${city.id}/${v.slug}/`, parent: citySlug(city), icon: v.icon, demos: v.demos, learn: v.page,
    updated: v.published ?? PUBLISHED, published: v.published ?? PUBLISHED,
    label: both((lang) => fill(v[lang].cityLabel, { city: city[lang].name })),
    ...both((lang) => {
      const c = city[lang];
      const t = v[lang];
      const areas = c.areas;
      const vars = { city: c.name, area: areas[verticalIndex % areas.length], area2: areas[(verticalIndex + 3) % areas.length] };
      const kind = c.kinds[v.kind];
      const h = hubs[lang];
      const areasLine = `${h.areasLine} ${areas.join(h.comma)}.`;
      // An event or a trip is requested in the chat and confirmed by the office, so the city's text about instant bookings does not apply.
      const generic = v.id !== "events" && v.id !== "travel";
      return fill({
        title: t.title, description: t.description, h1: t.h1, lead: t.lead, chat: t.chat,
        sections: generic
          ? [{ h: t.localTitle, p: t.local[city.id] }, ...t.sections, { h: kind.h, p: `${kind.p} ${areasLine}` }]
          : [{ h: t.localTitle, p: `${t.local[city.id]} ${areasLine}` }, ...t.sections],
        faq: generic ? [...t.faq, c.faq[v.kind], h.goLiveFaq] : [...t.faq, h.goLiveFaq],
        related: [v.page, articleSlug(v.articles[cityIndex % v.articles.length]), localSlug(next, v)],
      }, vars);
    }),
  };
}

function cityPage(city, index) {
  const others = [1, 2, 3].map((step) => citySlug(cities[(index + step) % cities.length]));
  return {
    slug: citySlug(city), host: "main", path: `/${city.id}/`, parent: "uae", icon: "pin", demos: ["store", "chat"],
    updated: PUBLISHED, published: PUBLISHED,
    label: both((lang) => city[lang].name),
    ...both((lang) => {
      const c = city[lang];
      const h = hubs[lang];
      return fill({
        title: h.cityTitle, description: h.cityDescription, h1: h.cityH1, lead: c.intro,
        index: [{ h: h.cityIndex, cards: verticals.map((v) => localSlug(city, v)) }],
        sections: [c.kinds.ordering, c.kinds.booking, c.kinds.sales].map((k) => ({ h: k.h, p: k.p })),
        faq: [c.faq.ordering, c.faq.booking, c.faq.sales, h.goLiveFaq],
        related: others,
      }, { city: c.name });
    }),
  };
}

function articlePage(a, v) {
  const siblings = v ? v.articles.filter((x) => x !== a).map(articleSlug) : posts.filter((x) => x !== a).map(articleSlug);
  const related = v ? [v.page, siblings[0], localSlug(cities[0], v)] : [a.related ?? "whatsapp-chatbot", siblings[0], siblings[1]];
  return {
    slug: articleSlug(a), host: "main", path: `/${articleSlug(a)}/`, parent: a.type === "blog" ? "blog" : "guides", guide: true,
    icon: v ? v.icon : "spark", demos: v ? v.demos : ["store", "chat"], learn: v?.page, updated: v?.published ?? PUBLISHED, published: v?.published ?? PUBLISHED,
    label: both((lang) => a[lang].label),
    ...both((lang) => ({ ...a[lang], related })),
  };
}

function aiPage(a, key, list) {
  const at = list.indexOf(a);
  const next = [1, 2].map((step) => articleSlug(list[(at + step) % list.length]));
  return {
    slug: articleSlug(a), host: "main", path: `/${articleSlug(a)}/`, parent: AI_HUB, guide: true,
    icon: "spark", demos: key === "sales" || key === "b2b" ? [] : ["store", "chat"], updated: AI_PUBLISHED, published: AI_PUBLISHED,
    label: both((lang) => a[lang].label),
    ...both((lang) => ({ ...a[lang], related: [a.related ?? "whatsapp-chatbot", ...next] })),
  };
}

function hubPage(id, icon, groups) {
  return {
    slug: id, host: "main", path: `/${id}/`, icon, demos: ["store", "coffee", "chat"], updated: PUBLISHED, published: PUBLISHED,
    label: both((lang) => hubs[lang][id].label),
    ...both((lang) => ({ ...hubs[lang][id].page, index: groups(lang), related: hubs[lang][id].related })),
  };
}

const ofType = (type) => (lang) => [
  { h: hubs[lang].general, cards: [...(type === "guide" ? ["guides/whatsapp-business-api-uae"] : []), ...posts.filter((a) => a.type === type).map(articleSlug)] },
  ...aiGroups.map(([key, list]) => ({ h: hubs[lang][AI_HUB].groups[key], cards: list.filter((a) => a.type === type).map(articleSlug) })),
  ...verticals.map((v) => ({ h: v[lang].name, cards: v.articles.filter((a) => a.type === type).map(articleSlug) })),
].filter((group) => group.cards.length);

export const libraryPages = [
  { ...hubPage(AI_HUB, "spark", (lang) => aiGroups.map(([key, list]) => ({ h: hubs[lang][AI_HUB].groups[key], cards: list.map(articleSlug) }))), updated: AI_PUBLISHED, published: AI_PUBLISHED },
  hubPage("guides", "book", ofType("guide")),
  hubPage("blog", "pen", ofType("blog")),
  hubPage("uae", "pin", (lang) => cities.map((city) => ({ h: city[lang].name, href: citySlug(city), links: verticals.map((v) => localSlug(city, v)) }))),
  ...cities.map(cityPage),
  ...cities.flatMap((city, i) => verticals.map((v, j) => localPage(city, v, i, j))),
  ...verticals.flatMap((v) => v.articles.map((a) => articlePage(a, v))),
  ...posts.map((a) => articlePage(a, null)),
  ...aiGroups.flatMap(([key, list]) => list.map((a) => aiPage(a, key, list))),
];

// What the home page and the footer link to.
export const libraryLinks = { hubs: [AI_HUB, "guides", "blog", "uae"], cities: cities.map(citySlug) };
export const libraryText = both((lang) => hubs[lang].home);
