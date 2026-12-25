import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { Category, Offering } from "@ordr/domain";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemoryCatalogRepository } from "../src/adapters/memory-catalog";
import { InMemoryCounterRepository } from "../src/adapters/memory-counter";
import { AppModule } from "../src/app.module";
import { MerchantOrdersService } from "../src/merchant/merchant-orders.service";
import { hashPassword } from "../src/auth/password";
import { loadConfig } from "../src/config";
import type { CounterStaffRecord, OrderRepository, TenantRepository, UserRepository } from "../src/ports";
import { TOKENS } from "../src/tokens";

/**
 * The shop counter, against the answers recorded from the shop's own server
 * (~/420Vegetables/docs/counter-api/samples). The point of these tests is that the screen the
 * staff use every day does not change: every shape, status and word here is the shop's, not ours.
 */

const SLUG = "corner";
const HOST = `${SLUG}.ordr.ae`;
const OWNER_EMAIL = "tester@corner.test";
/** The name the seed gives its owner; the screen shows this and sends OWNER_EMAIL back. */
const OWNER_NAME = "Owner";
const OWNER_PASSWORD = "owner-password-1";
const PIN_ONE = "1234";
const PIN_TWO = "4321";

const TENANT = "tenant_seed";

const category = (id: string, en: string, counterGroup?: string): Category => ({
  id,
  tenantId: TENANT,
  name: { en },
  counterGroup,
  sortOrder: 0,
  isActive: true,
});

const product = (o: Partial<Offering> & { id: string; name: Offering["name"] }): Offering => ({
  tenantId: TENANT,
  type: "product",
  priceMinor: 0,
  currency: "AED",
  sortOrder: 0,
  isActive: true,
  modifierGroups: [],
  ...o,
});

/** Two groups and one uncategorised product, so order and the "more" fallback both show. */
const CATEGORIES = [category("c_fruit", "Fruit", "fruit"), category("c_veg", "Veg", "veg"), category("c_none", "Uncategorised")];

const OFFERINGS = [
  // Deliberately out of order: the answer must come back by group, then English name.
  product({ id: "o_zucchini", categoryId: "c_veg", name: { en: "Zucchini", ar: "كوسا" }, priceMinor: 650, unit: "kg", soldBy: "weight" }),
  product({ id: "o_apple_box", categoryId: "c_fruit", name: { en: "Apple Box", ar: "صندوق تفاح" }, priceMinor: 800, unit: "kg", plu: "61", code: "scale61" }),
  product({ id: "o_carrot", categoryId: "c_veg", name: { en: "Carrots", ar: "جزر" }, priceMinor: 400, unit: "kg" }),
  // Lower case on purpose: the shop's database ignores case, so this sorts before "Carrots",
  // not after "Zucchini" as a plain character comparison would put it.
  product({ id: "o_spinach", categoryId: "c_veg", name: { en: "baby spinach", ar: "سبانخ" }, priceMinor: 300, unit: "kg" }),
  // The counter's own price wins over the website one.
  product({ id: "o_apple_plate", categoryId: "c_fruit", name: { en: "Apple Plate", ar: "صحن تفاح" }, priceMinor: 999, shopPriceMinor: 1375, unit: "pcs", code: "scale65" }),
  // No price at all: the tile shows "no price" and the product cannot be sold.
  product({ id: "o_mystery", categoryId: "c_none", name: { en: "Mystery", ar: "مجهول" }, priceMinor: 0 }),
];

function staffRecord(number: number, name: string, pin: string, isActive = true): CounterStaffRecord {
  return { id: `staff_${number}`, tenantId: TENANT, number, name, pinHash: hashPassword(pin), isActive, sortOrder: 0 };
}

describe("the shop counter", () => {
  let app: INestApplication;
  let counter: InMemoryCounterRepository;

  const server = () => app.getHttpServer();
  /** The screen calls api.php next to its own page, so every call carries the shop's host. */
  const get = (action: string, lang?: string) => {
    const r = request(server()).get(`/pos/api.php?a=${action}`).set("Host", HOST);
    return lang ? r.set("Cookie", `veg420lang=${lang}`) : r;
  };
  const post = (action: string) => request(server()).post(`/pos/api.php?a=${action}`).set("Host", HOST);

  beforeEach(async () => {
    const config = loadConfig({
      META_APP_SECRET: "s",
      META_VERIFY_TOKEN: "v",
      STORAGE: "memory",
      WHATSAPP_SENDER: "log",
      SEED_BLUEPRINT_ID: "grocery",
      SEED_TENANT_NAME: "Corner Grocery",
      SEED_TENANT_SLUG: SLUG,
      SEED_ADMIN_EMAIL: OWNER_EMAIL,
      SEED_ADMIN_PASSWORD: OWNER_PASSWORD,
    });
    counter = new InMemoryCounterRepository([
      // Entered out of alphabetical order on purpose: `people` must come back sorted by name.
      staffRecord(2, "Shape Tester", PIN_TWO),
      staffRecord(1, "Counter Tester", PIN_ONE),
      staffRecord(3, "Gone Tester", "9999", false),
    ]);
    counter.version = "1798102466";
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.register({ config, overrides: { counter, catalog: new InMemoryCatalogRepository(CATEGORIES, OFFERINGS) } })],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
    const tenants = app.get<TenantRepository>(TOKENS.TenantRepository);
    const tenant = await tenants.findById(TENANT);
    tenant!.settings.modules = ["pos", "whatsapp"];
    // The seed owner is the one the "Who is working?" screen offers a password box for.
    const users = app.get<UserRepository>(TOKENS.UserRepository);
    const owner = await users.findByEmail(OWNER_EMAIL);
    expect(owner, "the seed owner must exist for the owner sign-in tests").toBeTruthy();
  });

  afterEach(async () => {
    await app.close();
  });

  /** Signs in and returns the cookie and csrf the screen would then be holding. */
  async function signIn(body: Record<string, unknown>): Promise<{ cookie: string; csrf: string }> {
    const first = await get("boot").expect(200);
    const res = await post("login").set("Cookie", cookieOf(first)).set("X-CSRF", first.body.csrf).send(body).expect(200);
    return { cookie: cookieOf(res), csrf: res.body.csrf };
  }

  const cookieOf = (res: request.Response): string => {
    const raw = res.headers["set-cookie"];
    const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
    const session = list.find((c) => c.startsWith("veg420pos="));
    return session ? (session.split(";")[0] ?? "") : "";
  };

  describe("boot, signed out (samples 01, 45)", () => {
    it("lists the owners first, then the active staff by name, and no product keys", async () => {
      const res = await get("boot").expect(200);
      expect(Object.keys(res.body)).toEqual(["csrf", "staff", "v", "people"]);
      expect(res.body.staff).toBeNull();
      expect(res.body.v).toBe("1798102466");
      expect(res.body.csrf).toMatch(/^[0-9a-f]{32}$/);
      expect(res.body.people).toEqual([
        { owner: OWNER_EMAIL, name: OWNER_NAME },
        { id: 1, name: "Counter Tester" },
        { id: 2, name: "Shape Tester" },
      ]);
      // A switched-off staff member is not offered.
      expect(JSON.stringify(res.body.people)).not.toContain("Gone Tester");
    });

    it("has no products, max_disc, cats or units at all", async () => {
      const res = await get("boot").expect(200);
      for (const key of ["products", "max_disc", "cats", "units"]) expect(res.body).not.toHaveProperty(key);
    });
  });

  describe("boot, signed in (samples 07, 41, 48)", () => {
    it("gives the keys in the recorded order, with the staff member and their discount ceiling", async () => {
      const { cookie } = await signIn({ staff: 2, pin: PIN_TWO });
      const res = await get("boot").set("Cookie", cookie).expect(200);
      expect(Object.keys(res.body)).toEqual(["csrf", "staff", "v", "products", "max_disc", "cats", "units"]);
      expect(res.body.staff).toEqual({ id: 2, name: "Shape Tester" });
      expect(res.body.staff).not.toHaveProperty("owner");
      expect(res.body.max_disc).toBe(10);
      expect(res.body).not.toHaveProperty("people");
    });

    it("marks an owner with id 0 and no ceiling on the discount (sample 48)", async () => {
      const { cookie } = await signIn({ owner: OWNER_EMAIL, password: OWNER_PASSWORD });
      const res = await get("boot").set("Cookie", cookie).expect(200);
      expect(res.body.staff).toEqual({ id: 0, name: OWNER_NAME, owner: true });
      expect(res.body.max_disc).toBeNull();
    });

    /**
     * The order is the group's own id as text, then English name - so "more" comes before "veg",
     * even though the screen shows "veg" first. The shop's recorded catalogue runs fruit, juice,
     * leaves, more, plates, veg, which is alphabetical by id and not the order of `cats`. Names
     * are compared ignoring case, as the shop's database does, so "baby spinach" sorts with the b's.
     */
    it("sends every product by group id then English name, with both names and the counter price", async () => {
      const { cookie } = await signIn({ staff: 1, pin: PIN_ONE });
      const res = await get("boot").set("Cookie", cookie).expect(200);
      expect(res.body.products).toEqual([
        { id: "scale61", en: "Apple Box", ar: "صندوق تفاح", unit: "kg", cat: "fruit", price: 8, plu: "61", img: null },
        { id: "scale65", en: "Apple Plate", ar: "صحن تفاح", unit: "pcs", cat: "fruit", price: 13.75, plu: null, img: null },
        { id: "o_mystery", en: "Mystery", ar: "مجهول", unit: "pcs", cat: "more", price: null, plu: null, img: null },
        { id: "o_spinach", en: "baby spinach", ar: "سبانخ", unit: "kg", cat: "veg", price: 3, plu: null, img: null },
        { id: "o_carrot", en: "Carrots", ar: "جزر", unit: "kg", cat: "veg", price: 4, plu: null, img: null },
        { id: "o_zucchini", en: "Zucchini", ar: "كوسا", unit: "kg", cat: "veg", price: 6.5, plu: null, img: null },
      ]);
    });

    it("names the groups and units in the screen's language, and leaves the product names alone (sample 41)", async () => {
      const { cookie } = await signIn({ staff: 1, pin: PIN_ONE });
      const res = await request(server()).get("/pos/api.php?a=boot").set("Host", HOST).set("Cookie", [cookie, "veg420lang=ar"].join("; ")).expect(200);
      expect(res.body.cats).toEqual([
        { id: "fruit", name: "فواكه" },
        { id: "veg", name: "خضروات" },
        { id: "leaves", name: "ورقيات" },
        { id: "plates", name: "أطباق وسلال ومقطّعات" },
        { id: "juice", name: "عصائر" },
        { id: "more", name: "أخرى" },
      ]);
      expect(res.body.units).toEqual({ kg: "كغ", pcs: "حبة", box: "صندوق", plate: "صحن", bag: "كيس" });
      // The product list carries both languages whatever the screen is set to.
      expect(res.body.products[0]).toMatchObject({ en: "Apple Box", ar: "صندوق تفاح" });
    });
  });

  describe("login (samples 02, 03, 06, 46, 47)", () => {
    it("answers ok and the same csrf the screen already holds (sample 06)", async () => {
      const first = await get("boot").expect(200);
      const res = await post("login").set("Cookie", cookieOf(first)).set("X-CSRF", first.body.csrf).send({ staff: 2, pin: PIN_TWO }).expect(200);
      expect(res.body).toEqual({ ok: true, csrf: first.body.csrf });
    });

    it("refuses a post with no X-CSRF, before it ever looks at the PIN (sample 02)", async () => {
      const first = await get("boot").expect(200);
      const res = await post("login").set("Cookie", cookieOf(first)).send({ staff: 2, pin: "000000" }).expect(403);
      expect(res.body).toEqual({ error: "This form expired. Go back, reload the page and try again." });
    });

    it("says only 'Wrong PIN.' for a wrong PIN and for a staff number that does not exist (samples 03, 05)", async () => {
      const first = await get("boot").expect(200);
      const wrong = await post("login").set("Cookie", cookieOf(first)).set("X-CSRF", first.body.csrf).send({ staff: 2, pin: "000000" }).expect(403);
      expect(wrong.body).toEqual({ error: "Wrong PIN." });

      const unknown = await post("login").set("Cookie", cookieOf(first)).set("X-CSRF", first.body.csrf).send({ staff: 999, pin: "1111" }).expect(403);
      expect(unknown.body).toEqual({ error: "Wrong PIN." });
    });

    it("refuses a staff member who has been switched off, as a wrong PIN", async () => {
      const first = await get("boot").expect(200);
      const res = await post("login").set("Cookie", cookieOf(first)).set("X-CSRF", first.body.csrf).send({ staff: 3, pin: "9999" }).expect(403);
      expect(res.body).toEqual({ error: "Wrong PIN." });
    });

    it("says 'Wrong password.' for an owner, and signs a right one in (samples 46, 47)", async () => {
      const first = await get("boot").expect(200);
      const bad = await post("login").set("Cookie", cookieOf(first)).set("X-CSRF", first.body.csrf).send({ owner: OWNER_EMAIL, password: "wrong-password-for-the-capture" }).expect(403);
      expect(bad.body).toEqual({ error: "Wrong password." });

      const good = await post("login").set("Cookie", cookieOf(first)).set("X-CSRF", first.body.csrf).send({ owner: OWNER_EMAIL, password: OWNER_PASSWORD }).expect(200);
      expect(good.body).toEqual({ ok: true, csrf: first.body.csrf });
    });

    it("translates the refusal into the screen's language", async () => {
      const first = await get("boot").expect(200);
      const res = await post("login")
        .set("Cookie", [cookieOf(first), "veg420lang=ar"].join("; "))
        .set("X-CSRF", first.body.csrf)
        .send({ staff: 2, pin: "000000" })
        .expect(403);
      expect(res.body).toEqual({ error: "رقم سري خاطئ." });
    });
  });

  describe("too many wrong tries (samples 05)", () => {
    it("blocks the sixth try, and keeps blocking even when the PIN is right", async () => {
      const first = await get("boot").expect(200);
      const cookie = cookieOf(first);
      const tryPin = (pin: string) => post("login").set("Cookie", cookie).set("X-CSRF", first.body.csrf).send({ staff: 2, pin });

      for (let i = 1; i <= 5; i++) {
        const res = await tryPin("000000").expect(403);
        expect(res.body, `try ${i} is still a plain wrong PIN`).toEqual({ error: "Wrong PIN." });
      }
      const blocked = await tryPin("000000").expect(403);
      expect(blocked.body).toEqual({ error: "Too many wrong tries. Wait 15 minutes and try again." });

      // The whole point of the rule: the right PIN must not tell a guesser they have found it.
      const right = await tryPin(PIN_TWO).expect(403);
      expect(right.body).toEqual({ error: "Too many wrong tries. Wait 15 minutes and try again." });
    });

    it("blocks one person without blocking the other", async () => {
      const first = await get("boot").expect(200);
      const cookie = cookieOf(first);
      for (let i = 0; i < 5; i++) {
        await post("login").set("Cookie", cookie).set("X-CSRF", first.body.csrf).send({ staff: 2, pin: "000000" }).expect(403);
      }
      const other = await post("login").set("Cookie", cookie).set("X-CSRF", first.body.csrf).send({ staff: 1, pin: PIN_ONE }).expect(200);
      expect(other.body.ok).toBe(true);
    });

    it("forgets a person's wrong tries once they sign in", async () => {
      const first = await get("boot").expect(200);
      const cookie = cookieOf(first);
      for (let i = 0; i < 4; i++) {
        await post("login").set("Cookie", cookie).set("X-CSRF", first.body.csrf).send({ staff: 2, pin: "000000" }).expect(403);
      }
      await post("login").set("Cookie", cookie).set("X-CSRF", first.body.csrf).send({ staff: 2, pin: PIN_TWO }).expect(200);
      expect(await counter.countFailures(TENANT, "::ffff:127.0.0.1", new Date(0), "staff:2")).toBe(0);
    });
  });

  describe("logout (samples 43, 44, 50)", () => {
    it("answers ok and leaves the next boot signed out (samples 43, 45)", async () => {
      const { cookie, csrf } = await signIn({ staff: 2, pin: PIN_TWO });
      const out = await post("logout").set("Cookie", cookie).set("X-CSRF", csrf).send({}).expect(200);
      expect(out.body).toEqual({ ok: true });

      const after = await get("boot").set("Cookie", cookie).expect(200);
      expect(after.body.staff).toBeNull();
      expect(after.body).toHaveProperty("people");
      expect(after.body.csrf).not.toBe(csrf);
    });

    it("signs an owner out too (sample 50)", async () => {
      const { cookie, csrf } = await signIn({ owner: OWNER_EMAIL, password: OWNER_PASSWORD });
      const res = await post("logout").set("Cookie", cookie).set("X-CSRF", csrf).send({}).expect(200);
      expect(res.body).toEqual({ ok: true });
    });
  });

  describe("the other actions", () => {
    it("asks a signed-out till to sign in, on anything but boot and login (samples 04, 44)", async () => {
      const res = await get("day").expect(401);
      expect(res.body).toEqual({ error: "Sign in" });
    });

    it("answers an unknown action with Not found (sample 39)", async () => {
      const { cookie } = await signIn({ staff: 2, pin: PIN_TWO });
      const res = await get("bogus").set("Cookie", cookie).expect(404);
      expect(res.body).toEqual({ error: "Not found" });
    });

    it("is not there at all for a host that is not a shop of ours", async () => {
      await request(server()).get("/pos/api.php?a=boot").set("Host", "app.ordr.ae").expect(404);
      await request(server()).get("/pos/api.php?a=boot").set("Host", "corner.example.com").expect(404);
    });

    it("is not there for a shop that does not run a counter", async () => {
      const tenants = app.get<TenantRepository>(TOKENS.TenantRepository);
      (await tenants.findById(TENANT))!.settings.modules = ["whatsapp"];
      const res = await get("boot").expect(404);
      expect(res.body).toEqual({ error: "Not found" });
    });
  });

  describe("the day's takings (sample 27)", () => {
    const sell = (signedIn: { cookie: string; csrf: string }, body: Record<string, unknown>) =>
      post("sale").set("Cookie", signedIn.cookie).set("X-CSRF", signedIn.csrf).send(body);

    it("answers with the shape the till reads, and every method named even at zero", async () => {
      const session = await signIn({ staff: 1, pin: PIN_ONE });
      const res = await get("day").set("Cookie", session.cookie).expect(200);
      expect(Object.keys(res.body).sort()).toEqual(["talabat", "transfer", "card", "cash", "count", "day", "total"].sort());
      expect(res.body).toMatchObject({ count: 0, total: 0, cash: 0, card: 0, transfer: 0, talabat: 0 });
      expect(res.body.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it("adds up the sales this till rang up, by the method each was taken with", async () => {
      const session = await signIn({ staff: 1, pin: PIN_ONE });
      await sell(session, { lines: [{ id: "o_carrot", qty: 2 }], method: "cash", paid: 10, customer: "" }).expect(200);
      await sell(session, { lines: [{ id: "o_carrot", qty: 1 }], method: "card", paid: 4, customer: "" }).expect(200);
      // Talabat takes no money at the counter, and still belongs to the day: the shop is owed it.
      await sell(session, { lines: [{ id: "o_carrot", qty: 1 }], method: "talabat", paid: 0, customer: "", order_ref: "T-9", talabat_total: 4 }).expect(200);

      const res = await get("day").set("Cookie", session.cookie).expect(200);
      expect(res.body).toMatchObject({ count: 3, total: 16, cash: 8, card: 4, transfer: 0, talabat: 4 });
      expect(res.body.cash + res.body.card + res.body.transfer + res.body.talabat).toBe(res.body.total);
    });

    it("counts only what came across this counter, not an order placed on the website", async () => {
      const session = await signIn({ staff: 1, pin: PIN_ONE });
      await sell(session, { lines: [{ id: "o_carrot", qty: 2 }], method: "cash", paid: 10, customer: "" }).expect(200);

      // The same shop, an order from somewhere else entirely. The old application's till never
      // saw one of these, and the day report is what the drawer is counted against.
      const orders = app.get<OrderRepository>(TOKENS.OrderRepository);
      await orders.create({
        tenantId: TENANT,
        customerId: "cust_web",
        kind: "order",
        initialStatus: "placed",
        fulfillmentType: "delivery",
        source: "web",
        items: [],
        currency: "AED",
        subtotalMinor: 5000,
        deliveryFeeMinor: 0,
        vatMinor: 0,
        totalMinor: 5000,
        paymentStatus: "paid",
        paymentMethod: "card",
        publicToken: "tok_web_order",
      });

      const res = await get("day").set("Cookie", session.cookie).expect(200);
      expect(res.body).toMatchObject({ count: 1, total: 8, cash: 8, card: 0 });
    });
  });

  describe("the till's own session", () => {
    it("sets a cookie the browser keeps to itself, under the counter's own path", async () => {
      const res = await get("boot").expect(200);
      const raw = res.headers["set-cookie"];
      const cookie = (Array.isArray(raw) ? raw : [raw]).find((c) => String(c).startsWith("veg420pos="))!;
      expect(cookie).toContain("HttpOnly");
      expect(cookie).toContain("SameSite=Strict");
      expect(cookie).toContain("Path=/pos/");
    });

    it("locks itself after a day untouched, and asks who is working again", async () => {
      const { cookie } = await signIn({ staff: 2, pin: PIN_TWO });
      const session = counter.sessions.at(-1)!;
      session.lastSeenAt = new Date(Date.now() - 25 * 3_600_000).toISOString();

      const res = await get("boot").set("Cookie", cookie).expect(200);
      expect(res.body.staff).toBeNull();
      expect(res.body).toHaveProperty("people");
    });

    it("drops the till when the staff member at it is switched off", async () => {
      const { cookie } = await signIn({ staff: 2, pin: PIN_TWO });
      counter.staff.find((s) => s.number === 2)!.isActive = false;
      const res = await get("boot").set("Cookie", cookie).expect(200);
      expect(res.body.staff).toBeNull();
    });
  });
  describe("scanning a code (samples 08 to 15, 13, 40)", () => {
    /** A scale label for Apple Box (number 61) printing 4.00, which at 8.00 the kilo is half a kilo. */
    const APPLE_LABEL = "2100006104000";

    it("reads a label as the product, the printed price and the weight it stands for", async () => {
      const { cookie } = await signIn({ staff: 1, pin: PIN_ONE });
      const res = await get(`scan&code=${APPLE_LABEL}`).set("Cookie", cookie).expect(200);
      expect(res.body).toEqual({ id: "scale61", qty: 0.5, line: 4, how: "label" });
    });

    it("reads a typed scale number as the product itself, with no amount", async () => {
      const { cookie } = await signIn({ staff: 1, pin: PIN_ONE });
      const res = await get("scan&code=61").set("Cookie", cookie).expect(200);
      expect(res.body).toEqual({ id: "scale61", qty: null, line: null, how: "plu" });
    });

    it("names the code it could not read, and does it in Arabic too (samples 13, 40)", async () => {
      const { cookie } = await signIn({ staff: 1, pin: PIN_ONE });
      const en = await get("scan&code=999999").set("Cookie", cookie).expect(404);
      expect(en.body).toEqual({ error: "Not found: 999999" });
      const ar = await get("scan&code=999999").set("Cookie", `${cookie}; veg420lang=ar`).expect(404);
      expect(ar.body).toEqual({ error: "غير موجود: 999999" });
    });

    it("is behind the sign-in, like every other action (sample 04)", async () => {
      const res = await get(`scan&code=${APPLE_LABEL}`).expect(401);
      expect(res.body).toEqual({ error: "Sign in" });
    });
  });

  describe("taking a sale (samples 16 to 26, 42, 49)", () => {
    /** The basket, the method and the money, as the screen posts them. */
    const sell = (signedIn: { cookie: string; csrf: string }, body: Record<string, unknown>, lang?: string) =>
      post("sale")
        .set("Cookie", lang ? `${signedIn.cookie}; veg420lang=${lang}` : signedIn.cookie)
        .set("X-CSRF", signedIn.csrf)
        .send(body);

    it("answers with the sale, the invoice and its text, in the recorded shape", async () => {
      const session = await signIn({ staff: 1, pin: PIN_ONE });
      const res = await sell(session, {
        lines: [{ id: "o_carrot", qty: 2, line: null, source: "tap" }],
        method: "cash",
        paid: 10,
        customer: "0500000000",
      }).expect(200);

      expect(Object.keys(res.body)).toEqual(["sale", "html", "text"]);
      expect(res.body.sale).toEqual({ id: 1, no: "P-000001", total: 8, change: 2, customer: "0500000000" });
      expect(res.body.html).toContain('<div class="receipt" dir="ltr">');
      expect(res.body.text).toContain("Total / الإجمالي: 8.00 AED");
    });

    it("prices a weighed line from the catalogue, not from what the screen says it costs", async () => {
      const session = await signIn({ staff: 1, pin: PIN_ONE });
      const res = await sell(session, {
        lines: [{ id: "scale61", qty: 0.5, line: 4, source: "scan" }],
        method: "cash",
        paid: 5,
        customer: "",
      }).expect(200);
      expect(res.body.sale.total).toBe(4);
      expect(res.body.sale.customer).toBeNull();
      expect(res.body.text).toContain("Apple Box صندوق تفاح: 0.5 × 8.00 = 4.00");
    });

    it("refuses a label price the catalogue does not agree with (sample 19)", async () => {
      const session = await signIn({ staff: 1, pin: PIN_ONE });
      const res = await sell(session, {
        lines: [{ id: "scale61", qty: 0.5, line: 40, source: "scan" }],
        method: "cash",
        paid: 50,
        customer: "",
      }).expect(400);
      expect(res.body).toEqual({ error: "A line price does not match the product price. Scan it again." });
    });

    it("asks for a payment method, and says so in Arabic (samples 17, 42)", async () => {
      const session = await signIn({ staff: 1, pin: PIN_ONE });
      const en = await sell(session, { lines: [], method: "", paid: 0, customer: "" }).expect(400);
      expect(en.body).toEqual({ error: "Choose how the customer pays." });
      const ar = await sell(session, { lines: [], method: "cash", paid: 0, customer: "" }, "ar").expect(400);
      expect(ar.body).toEqual({ error: "السلة فارغة." });
    });

    it("holds a staff member to the discount ceiling, and lets the owner past it (samples 20, 49)", async () => {
      const basket = { lines: [{ id: "o_carrot", qty: 2 }], method: "cash", paid: 10, customer: "", discount: { type: "percent", value: 20 } };
      const staff = await signIn({ staff: 1, pin: PIN_ONE });
      const refused = await sell(staff, basket).expect(400);
      expect(refused.body).toEqual({ error: "Staff can give up to 10% discount. Ask the owner." });

      const owner = await signIn({ owner: OWNER_EMAIL, password: OWNER_PASSWORD });
      const taken = await sell(owner, basket).expect(200);
      expect(taken.body.sale.total).toBe(6.4);
    });

    it("refuses a product with no price at all", async () => {
      const session = await signIn({ staff: 1, pin: PIN_ONE });
      const res = await sell(session, { lines: [{ id: "o_mystery", qty: 1 }], method: "cash", paid: 50, customer: "" }).expect(400);
      expect(res.body).toEqual({ error: "A product in the basket has no price. Set its price in the admin first." });
    });

    it("needs the csrf the screen was given, like every other post (sample 02)", async () => {
      const session = await signIn({ staff: 1, pin: PIN_ONE });
      const res = await post("sale").set("Cookie", session.cookie).send({ lines: [], method: "cash" }).expect(403);
      expect(res.body).toEqual({ error: "This form expired. Go back, reload the page and try again." });
    });

    it("writes the sale as an order of this tenant, paid, with the weight on the line", async () => {
      const session = await signIn({ staff: 1, pin: PIN_ONE });
      await sell(session, { lines: [{ id: "scale61", qty: 0.5, line: 4, source: "scan" }], method: "cash", paid: 5, customer: "" }).expect(200);

      const orders = app.get<OrderRepository>(TOKENS.OrderRepository);
      const recent = await orders.listRecent(TENANT, { limit: 5 });
      const order = recent.find((o) => o.number === 1);
      expect(order, "the sale must exist as an order").toBeTruthy();
      expect(order!.source).toBe("pos");
      // Never "placed": a till must not set off the phone app's new-order alert, nor sit in its
      // Orders list. The sale was over before the order existed.
      expect(order!.status).toBe("completed");
      expect(order!.completedAt).toBeTruthy();
      expect(order!.paymentStatus).toBe("paid");
      expect(order!.paymentMethod).toBe("cash");
      expect(order!.totalMinor).toBe(400);
      expect(order!.items[0]).toMatchObject({ quantity: 1, measure: 0.5, measureUnit: "kg", unitPriceMinor: 800, lineTotalMinor: 400, lineSource: "label" });
    });

    it("leaves a Talabat sale unpaid, because Talabat has not paid yet (sample 26)", async () => {
      const session = await signIn({ staff: 1, pin: PIN_ONE });
      const res = await sell(session, {
        lines: [{ id: "o_carrot", qty: 2 }],
        method: "talabat",
        paid: 0,
        customer: "",
        order_ref: "T-12345",
        talabat_total: 9,
      }).expect(200);
      expect(res.body.sale).toEqual({ id: 1, no: "P-000001", total: 9, change: 0, customer: null });
      expect(res.body.text).toContain("Talabat order / طلب طلبات: T-12345");

      const orders = app.get<OrderRepository>(TOKENS.OrderRepository);
      const order = (await orders.listRecent(TENANT, { limit: 5 })).find((o) => o.number === 1);
      expect(order!.paymentStatus).toBe("unpaid");
      expect(order!.paymentMethod).toBe("talabat");
    });

    it("comes back in the day's list, which is how the phone app reaches older sales", async () => {
      const session = await signIn({ staff: 1, pin: PIN_ONE });
      await sell(session, { lines: [{ id: "o_carrot", qty: 2 }], method: "cash", paid: 10, customer: "" }).expect(200);

      // The shop's own day, not the server's: a sale at 1 a.m. in Dubai belongs to that date.
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
      const merchant = app.get<MerchantOrdersService>(MerchantOrdersService);
      const range = await merchant.dayRange(TENANT, { day: today });
      expect(range, "a YYYY-MM-DD day must resolve to a range").toBeTruthy();

      const listed = await merchant.list(TENANT, "all", 500, undefined, range!);
      expect(listed.orders.map((o) => o.number)).toContain(1);

      // A day the shop was shut has none of it.
      const other = await merchant.dayRange(TENANT, { day: "2020-01-01" });
      const empty = await merchant.list(TENANT, "all", 500, undefined, other!);
      expect(empty.orders).toEqual([]);
    });

    it("titles the invoice Invoice, not Tax Invoice, for a tenant that charges no VAT", async () => {
      const session = await signIn({ staff: 1, pin: PIN_ONE });
      const res = await sell(session, { lines: [{ id: "o_carrot", qty: 2 }], method: "cash", paid: 10, customer: "" }).expect(200);
      expect(res.body.text).toContain("Invoice / فاتورة P-000001");
      expect(res.body.text).not.toContain("Tax Invoice");
      expect(res.body.text).toContain("Price is final. No VAT is charged.");
      expect(res.body.text).not.toContain("TRN");
    });
  });
});
