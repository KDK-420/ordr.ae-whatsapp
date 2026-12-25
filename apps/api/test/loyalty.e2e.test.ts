import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { FakeSender } from "@ordr/whatsapp";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { loadConfig } from "../src/config";
import { LoyaltyService } from "../src/loyalty/loyalty.service";
import type { LoyaltyRepository } from "../src/loyalty/types";
import { TOKENS } from "../src/tokens";

const EMAIL = "owner@shop.test";
const PASSWORD = "owner-password-123";
const TENANT = "tenant_seed";

/**
 * The stamp card as the shop uses it: the owner sets the reward, a worker finds or adds the
 * customer at the counter, stamps the card, and hands over the reward on the tenth visit.
 */
describe("the stamp card", () => {
  let app: INestApplication;
  let owner: { authorization: string };
  let staff: { authorization: string };
  const server = () => app.getHttpServer();

  beforeEach(async () => {
    const config = loadConfig({ META_APP_SECRET: "test-app-secret", META_VERIFY_TOKEN: "test-verify-token", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: PASSWORD });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.register({ config, overrides: { sender: new FakeSender() } })] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.init();
    const login = await request(server()).post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD });
    owner = { authorization: `Bearer ${login.body.token as string}` };
    // A worker at the counter: a staff login, not an owner.
    const made = await request(server()).post("/merchant/users").set(owner).send({ email: "salem@shop.test", name: "Salem", role: "staff" }).expect(201);
    const staffLogin = await request(server()).post("/merchant/auth/login").send({ email: "salem@shop.test", password: made.body.temporaryPassword }).expect(200);
    staff = { authorization: `Bearer ${staffLogin.body.token as string}` };
  });

  afterEach(async () => {
    await app.close();
  });

  const switchOn = () => request(server()).put("/merchant/loyalty/settings").set(owner).send({ enabled: true }).expect(200);
  const addCard = (body: Record<string, unknown>) => request(server()).post("/merchant/loyalty/customers").set(staff).send(body);

  describe("the owner's rules", () => {
    it("starts switched off at ten stamps for a kilo of fruit, and a worker can read it", async () => {
      const res = await request(server()).get("/merchant/loyalty/settings").set(staff).expect(200);
      expect(res.body).toEqual({ enabled: false, stampsNeeded: 10, reward: { en: "1 kg of fruit of your choice", ar: "1 كغ فاكهة من اختيارك" }, minOrderMinor: 3000 });
    });

    it("lets the owner change the reward without touching the count, and nobody else", async () => {
      await request(server()).put("/merchant/loyalty/settings").set(staff).send({ stampsNeeded: 5 }).expect(403);
      const res = await request(server()).put("/merchant/loyalty/settings").set(owner).send({ reward: { en: "A box of mangoes" } }).expect(200);
      expect(res.body).toMatchObject({ stampsNeeded: 10, reward: { en: "A box of mangoes", ar: "1 كغ فاكهة من اختيارك" } });
      expect((await request(server()).get("/merchant/loyalty/settings").set(staff)).body.reward.en).toBe("A box of mangoes");
    });

    it("refuses a rule that would break the card", async () => {
      await request(server()).put("/merchant/loyalty/settings").set(owner).send({ stampsNeeded: 1 }).expect(400);
      await request(server()).put("/merchant/loyalty/settings").set(owner).send({ stampsNeeded: 10.5 }).expect(400);
      await request(server()).put("/merchant/loyalty/settings").set(owner).send({ reward: { en: "" } }).expect(400);
      await request(server()).put("/merchant/loyalty/settings").set(owner).send({ somethingElse: true }).expect(400);
    });

    it("gives no stamp while the card is switched off", async () => {
      const card = (await addCard({ name: "Fatima", phone: "0501234567" }).expect(201)).body;
      const res = await request(server()).post(`/merchant/loyalty/customers/${card.id}/stamps`).set(staff).send({}).expect(400);
      expect(res.body.message).toContain("switched off");
    });
  });

  describe("finding and adding a customer at the counter", () => {
    it("gives each card the shop's next short number, starting at 1001", async () => {
      const a = (await addCard({ name: "Fatima", phone: "0501234567" }).expect(201)).body;
      const b = (await addCard({ name: "Walk-in Ali" }).expect(201)).body;
      expect(a).toMatchObject({ number: "1001", name: "Fatima", phone: "971501234567", stamps: 0, stampsNeeded: 10, rewardReady: false, rewardsUsed: 0, lastStampAt: null });
      expect(b).toMatchObject({ number: "1002", phone: null });
    });

    it("never makes a second card for the same phone, however it is typed, and hands back the first", async () => {
      const first = (await addCard({ name: "Fatima", phone: "050 123 4567" }).expect(201)).body;
      const again = await addCard({ name: "Fatima A.", phone: "+971501234567" }).expect(409);
      expect(again.body.card).toMatchObject({ id: first.id, number: "1001" });
    });

    it("refuses a phone that is not one", async () => {
      await addCard({ name: "Typo", phone: "12" }).expect(400);
      await addCard({ name: "" }).expect(400);
    });

    it("finds a customer by card number, by phone half typed, by name, and in Arabic digits", async () => {
      await addCard({ name: "Fatima Al Mansoori", phone: "0501234567" }).expect(201);
      await addCard({ name: "Ahmed", phone: "0559876543" }).expect(201);
      const find = async (q: string) => (await request(server()).get("/merchant/loyalty/customers").query({ q }).set(staff).expect(200)).body.customers.map((c: { name: string }) => c.name);
      expect(await find("1001")).toEqual(["Fatima Al Mansoori"]);
      expect(await find("05012")).toEqual(["Fatima Al Mansoori"]);
      expect(await find("9876")).toEqual(["Ahmed"]);
      expect(await find("fatima")).toEqual(["Fatima Al Mansoori"]);
      expect(await find("١٠٠٢")).toEqual(["Ahmed"]);
      expect(await find("")).toEqual(["Ahmed", "Fatima Al Mansoori"]);
      expect(await find("nobody")).toEqual([]);
    });

    it("lets a worker fix a typo, but not move a phone onto a second card", async () => {
      const a = (await addCard({ name: "Fatma", phone: "0501234567" }).expect(201)).body;
      const b = (await addCard({ name: "Ahmed" }).expect(201)).body;
      expect((await request(server()).patch(`/merchant/loyalty/customers/${a.id}`).set(staff).send({ name: "Fatima" }).expect(200)).body.name).toBe("Fatima");
      await request(server()).patch(`/merchant/loyalty/customers/${b.id}`).set(staff).send({ phone: "0501234567" }).expect(409);
      expect((await request(server()).patch(`/merchant/loyalty/customers/${b.id}`).set(staff).send({ phone: "0559876543" }).expect(200)).body.phone).toBe("971559876543");
    });
  });

  describe("stamps and the reward", () => {
    it("records who stamped the card, and refuses a double tap", async () => {
      await switchOn();
      const card = (await addCard({ name: "Fatima", phone: "0501234567" }).expect(201)).body;
      const stamped = await request(server()).post(`/merchant/loyalty/customers/${card.id}/stamps`).set(staff).send({ note: "2.4 kg" }).expect(200);
      expect(stamped.body).toMatchObject({ stamps: 1, rewardReady: false });
      expect(stamped.body.lastStampAt).toEqual(expect.any(String));

      const tap = await request(server()).post(`/merchant/loyalty/customers/${card.id}/stamps`).set(staff).send({}).expect(409);
      expect(tap.body.message).toBe("This card was stamped a moment ago.");

      const history = (await request(server()).get(`/merchant/loyalty/customers/${card.id}/history`).set(staff).expect(200)).body.events;
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({ kind: "stamp", source: "counter", note: "2.4 kg", byName: "Salem", stampsAfter: 1, orderId: null });
    });

    it("hands over the reward on the tenth stamp and keeps any stamp beyond it", async () => {
      await switchOn();
      const loyalty = app.get(LoyaltyService);
      const card = (await addCard({ name: "Fatima", phone: "0501234567" }).expect(201)).body;
      const salem = { userId: "u_salem", name: "Salem" };
      // Eleven visits, a day apart.
      const day = Date.UTC(2026, 11, 1, 9);
      for (let i = 0; i < 11; i += 1) await loyalty.stamp(TENANT, card.id, salem, null, new Date(day + i * 86_400_000));

      const ready = (await request(server()).get(`/merchant/loyalty/customers/${card.id}`).set(staff).expect(200)).body;
      expect(ready).toMatchObject({ stamps: 11, rewardReady: true });

      const used = (await request(server()).post(`/merchant/loyalty/customers/${card.id}/redeem`).set(staff).send({ note: "1 kg mangoes" }).expect(200)).body;
      expect(used).toMatchObject({ stamps: 1, rewardsUsed: 1, rewardReady: false });

      const history = (await request(server()).get(`/merchant/loyalty/customers/${card.id}/history`).set(staff)).body.events;
      expect(history).toHaveLength(12);
      expect(history[0]).toMatchObject({ kind: "redeem", note: "1 kg mangoes", byName: "Salem", stampsAfter: 1 });
      expect(history[1]).toMatchObject({ kind: "stamp", stampsAfter: 11 });
    });

    it("refuses the reward before the card is full", async () => {
      await switchOn();
      const card = (await addCard({ name: "Fatima" }).expect(201)).body;
      await request(server()).post(`/merchant/loyalty/customers/${card.id}/stamps`).set(staff).send({}).expect(200);
      const res = await request(server()).post(`/merchant/loyalty/customers/${card.id}/redeem`).set(staff).send({}).expect(400);
      expect(res.body.message).toBe("This card needs 10 stamps for the reward.");
    });

    it("follows the owner when the count changes: a card already past the new count is ready at once", async () => {
      await switchOn();
      const loyalty = app.get(LoyaltyService);
      const card = (await addCard({ name: "Fatima" }).expect(201)).body;
      for (let i = 0; i < 6; i += 1) await loyalty.stamp(TENANT, card.id, { userId: "u", name: "Salem" }, null, new Date(Date.UTC(2026, 11, 1 + i)));
      await request(server()).put("/merchant/loyalty/settings").set(owner).send({ stampsNeeded: 5 }).expect(200);
      expect((await request(server()).get(`/merchant/loyalty/customers/${card.id}`).set(staff)).body).toMatchObject({ stamps: 6, stampsNeeded: 5, rewardReady: true });
    });
  });

  describe("one shop's cards are its own", () => {
    it("does not show or stamp another shop's card", async () => {
      await switchOn();
      const repo = app.get<LoyaltyRepository>(TOKENS.LoyaltyRepository);
      const theirs = await repo.createCard("tenant_other", { name: "Someone else", phone: "971501112222" });
      await request(server()).get(`/merchant/loyalty/customers/${theirs.id}`).set(staff).expect(404);
      await request(server()).post(`/merchant/loyalty/customers/${theirs.id}/stamps`).set(staff).send({}).expect(404);
      expect((await request(server()).get("/merchant/loyalty/customers").query({ q: "0501112222" }).set(staff)).body.customers).toEqual([]);
      // And their numbering is their own: this shop still starts at 1001.
      expect((await addCard({ name: "Ours" }).expect(201)).body.number).toBe("1001");
    });
  });

  it("is closed to anyone not signed in", async () => {
    await request(server()).get("/merchant/loyalty/customers").expect(401);
    await request(server()).get("/merchant/loyalty/settings").expect(401);
  });
});
