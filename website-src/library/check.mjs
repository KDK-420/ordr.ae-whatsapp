// Checks a library content file before it is built: `node website-src/library/check.mjs verticals/salon.mjs`
// (or posts.mjs). Prints every problem it finds and exits with 1 if there is any.
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cities } from "./cities.mjs";
import { pages } from "../pages.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const CITY_IDS = cities.map((c) => c.id);
const LONGEST = { en: "Ras Al Khaimah", ar: "رأس الخيمة" };
const CORE = new Set(pages.map((p) => p.slug));
const ICONS = ["restaurant", "coffee", "grocery", "shop", "salon", "spa", "padel", "resort", "cap", "users", "sales", "booking", "pos", "travel"];
const DEMOS = ["store", "coffee", "chat"];
const BANNED = [/minotti/i, /talabat/i, /deliveroo/i, /careem/i, /\bNoon (Food|app)\b/, /zomato/i, /\bfresha\b/i, /gallabox/i, /—/, /\d+\s?%\s+(of|more|less|increase)/i, /guarantee/i];
const ARABIC = /[\u0600-\u06FF]/;
const problems = [];
const bad = (where, what) => problems.push(`${where}: ${what}`);
const words = (s) => s.replace(/<[^>]+>/g, " ").trim().split(/\s+/).length;
const strings = (value, out = []) => {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => strings(v, out));
  return out;
};

function text(where, lang, value, { local = false } = {}) {
  for (const s of strings(value)) {
    for (const rule of BANNED) if (rule.test(s)) bad(where, `not allowed (${rule}): "${s.slice(0, 70)}"`);
    for (const [, slug] of s.matchAll(/\{\{([^}]+)\}\}/g)) if (!CORE.has(slug)) bad(where, `link to an unknown page {{${slug}}}`);
    if (!local && /(?<!\{)\{(city|area|area2)\}(?!\})/.test(s)) bad(where, `{city} or {area} is only for the city page, not here: "${s.slice(0, 60)}"`);
    if (/[\u0600-\u06FF]\{(city|area|area2)\}/.test(s)) bad(where, `a letter is attached to a placeholder: "${s.slice(0, 60)}"`);
    if (/\{(?!\{)(?!city\}|area\}|area2\})[a-z0-9]+\}/i.test(s.replace(/\{\{[^}]+\}\}/g, ""))) bad(where, `unknown placeholder in "${s.slice(0, 60)}"`);
    const plain = s.replace(/<[^>]+>/g, "").replace(/\{\{[^}]+\}\}/g, "").replace(/ordr(\.ae| POS| Booking| Sales Desk)?|Sales Desk|WhatsApp|QR|VAT|AED|PDF|CRM|Excel|CSV|Instagram|Google|Meta|API|QT-\d+|[A-Z]{2}-\d+/g, "");
    if (lang === "ar" && s.length > 30 && !ARABIC.test(s)) bad(where, `expected Arabic: "${s.slice(0, 60)}"`);
    if (lang === "ar" && /[A-Za-z]{4,}/.test(plain) && plain.match(/[A-Za-z]{4,}/g).length > 3) bad(where, `too much English in Arabic text: "${s.slice(0, 60)}"`);
    if (lang === "en" && ARABIC.test(s)) bad(where, `Arabic in English text: "${s.slice(0, 60)}"`);
  }
}

function limit(where, value, max, lang) {
  const filled = value.replace(/\{city\}/g, LONGEST[lang]);
  if (filled.length > max) bad(where, `${filled.length} characters, the limit is ${max}`);
}

function faq(where, lang, items, count, opts) {
  if (!Array.isArray(items) || items.length !== count) return bad(where, `needs exactly ${count} questions`);
  items.forEach(([q, a], i) => {
    if (!q || !a) bad(`${where}[${i}]`, "a question and an answer");
    else if (words(a) < 10 || words(a) > 70) bad(`${where}[${i}]`, `answer has ${words(a)} words, keep it between 10 and 70`);
  });
  text(where, lang, items, opts);
}

function sections(where, lang, items, min, max, range, opts) {
  if (!Array.isArray(items) || items.length < min || items.length > max) return bad(where, `needs ${min === max ? min : `${min} to ${max}`} sections`);
  items.forEach((s, i) => {
    if (!s.h || !s.p) return bad(`${where}[${i}]`, "needs h and p");
    const n = words(s.p);
    if (n < range[0] || n > range[1]) bad(`${where}[${i}]`, `paragraph has ${n} words, keep it between ${range[0]} and ${range[1]}`);
    if (s.ticks && (s.ticks.length < 2 || s.ticks.length > 4)) bad(`${where}[${i}]`, "2 to 4 ticks");
    for (const key of Object.keys(s)) if (!["h", "p", "ticks"].includes(key)) bad(`${where}[${i}]`, `unknown key ${key}`);
  });
  text(where, lang, items, opts);
}

function article(where, a, seen) {
  if (!["guide", "blog"].includes(a.type)) bad(where, "type must be guide or blog");
  if (!/^[a-z0-9]+(-[a-z0-9]+){2,7}$/.test(a.slug ?? "")) bad(where, `slug "${a.slug}" must be 3 to 8 lowercase words joined by hyphens`);
  if (seen.has(a.slug)) bad(where, `slug ${a.slug} is used twice`);
  seen.add(a.slug);
  if (a.related && !CORE.has(a.related)) bad(where, `related ${a.related} is not a page`);
  for (const lang of ["en", "ar"]) {
    const c = a[lang];
    const at = `${where}.${lang}`;
    if (!c) { bad(at, "missing"); continue; }
    for (const key of ["label", "title", "description", "h1", "lead"]) if (typeof c[key] !== "string" || !c[key]) bad(at, `missing ${key}`);
    if (c.label) limit(`${at}.label`, c.label, 48, lang);
    if (c.title) limit(`${at}.title`, c.title, 72, lang);
    if (c.description) { limit(`${at}.description`, c.description, 170, lang); if (c.description.length < 90) bad(`${at}.description`, "too short, write 110 to 170 characters"); }
    if (c.h1 && !/<em>.+<\/em>/.test(c.h1)) bad(`${at}.h1`, "put the key words in <em>…</em>");
    text(at, lang, [c.label, c.title, c.description, c.h1, c.lead]);
    sections(`${at}.sections`, lang, c.sections, 5, 6, lang === "en" ? [38, 110] : [26, 110]);
    faq(`${at}.faq`, lang, c.faq, 3);
    for (const key of Object.keys(c)) if (!["label", "title", "description", "h1", "lead", "sections", "faq"].includes(key)) bad(at, `unknown key ${key}`);
  }
}

function vertical(v) {
  if (!["ordering", "booking", "sales"].includes(v.kind)) bad("kind", "ordering, booking or sales");
  if (!/^[a-z]+(-[a-z]+){1,4}$/.test(v.slug ?? "")) bad("slug", "lowercase words joined by hyphens");
  if (!ICONS.includes(v.icon)) bad("icon", `one of ${ICONS.join(", ")}`);
  if (!CORE.has(v.page)) bad("page", `${v.page} is not a page`);
  if (!Array.isArray(v.demos) || v.demos.some((d) => !DEMOS.includes(d))) bad("demos", `a list from ${DEMOS.join(", ")}`);
  for (const lang of ["en", "ar"]) {
    const c = v[lang];
    if (!c) { bad(lang, "missing"); continue; }
    const opts = { local: true };
    for (const key of ["name", "cityLabel", "title", "description", "h1", "lead", "localTitle"]) if (typeof c[key] !== "string" || !c[key]) bad(lang, `missing ${key}`);
    for (const key of ["cityLabel", "title", "description", "h1", "lead", "localTitle"]) if (c[key] && !c[key].includes("{city}")) bad(`${lang}.${key}`, "must contain {city}");
    if (c.name) limit(`${lang}.name`, c.name, 30, lang);
    if (c.cityLabel) limit(`${lang}.cityLabel`, c.cityLabel, 44, lang);
    if (c.title) { limit(`${lang}.title`, c.title, 72, lang); if (!c.title.endsWith(" | ordr.ae")) bad(`${lang}.title`, 'must end with " | ordr.ae"'); }
    if (c.description) limit(`${lang}.description`, c.description, 170, lang);
    if (c.h1 && !/<em>.+<\/em>/.test(c.h1)) bad(`${lang}.h1`, "put the key words in <em>…</em>");
    text(lang, lang, [c.name, c.cityLabel, c.title, c.description, c.h1, c.lead, c.localTitle], opts);
    const chat = c.chat;
    if (!chat || !chat.name || !/^\d\d:\d\d$/.test(chat.at ?? "") || !Array.isArray(chat.lines)) bad(`${lang}.chat`, "needs name, at (HH:MM) and lines");
    else {
      if (chat.lines.length < 5 || chat.lines.length > 6) bad(`${lang}.chat`, "5 or 6 lines");
      if (chat.lines[0]?.[0] !== 1) bad(`${lang}.chat`, "the customer (1) writes first");
      if (!strings(chat.lines).some((s) => s.includes("{area}"))) bad(`${lang}.chat`, "mention {area} once");
      for (const [, line] of chat.lines) if (line.length > 190) bad(`${lang}.chat`, `line too long: "${line.slice(0, 50)}"`);
      text(`${lang}.chat`, lang, chat, opts);
    }
    for (const id of CITY_IDS) {
      const p = c.local?.[id];
      if (!p) { bad(`${lang}.local.${id}`, "missing"); continue; }
      const n = words(p);
      const range = lang === "en" ? [50, 95] : [34, 95];
      if (n < range[0] || n > range[1]) bad(`${lang}.local.${id}`, `${n} words, keep it between ${range[0]} and ${range[1]}`);
      if (/\{(city|area|area2)\}/.test(p)) bad(`${lang}.local.${id}`, "write the city and its areas by name here, without placeholders");
    }
    if (c.local) { text(`${lang}.local`, lang, c.local, opts); for (const id of Object.keys(c.local)) if (!CITY_IDS.includes(id)) bad(`${lang}.local`, `unknown city ${id}`); }
    sections(`${lang}.sections`, lang, c.sections, 3, 3, lang === "en" ? [40, 100] : [30, 100], opts);
    faq(`${lang}.faq`, lang, c.faq, 3, opts);
    for (const key of Object.keys(c)) if (!["name", "cityLabel", "title", "description", "h1", "lead", "chat", "localTitle", "local", "sections", "faq"].includes(key)) bad(lang, `unknown key ${key}`);
  }
  const list = v.articles;
  if (!Array.isArray(list) || list.length !== 5) return bad("articles", "exactly 5 articles");
  if (list.filter((a) => a.type === "guide").length !== 3 || list.filter((a) => a.type === "blog").length !== 2) bad("articles", "3 guides and 2 blog posts");
  const seen = new Set();
  list.forEach((a, i) => article(`articles[${i}]`, a, seen));
}

const file = process.argv[2];
if (!file) { console.error("usage: node website-src/library/check.mjs verticals/<name>.mjs | posts.mjs"); process.exit(2); }
const mod = await import(pathToFileURL(join(here, file)).href);
if (mod.posts) { const seen = new Set(); mod.posts.forEach((a, i) => article(`posts[${i}]`, a, seen)); }
else vertical(mod.default);
if (problems.length) { console.error(problems.join("\n")); console.error(`\n${problems.length} problem(s) in ${file}`); process.exit(1); }
console.log(`${file}: ok`);
