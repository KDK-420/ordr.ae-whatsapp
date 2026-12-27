import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { FakeSender } from "@ordr/whatsapp";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { loadConfig } from "../src/config";
import { type EnquiryMailer, enquiryEmail } from "../src/enquiries/mailer";
import type { WebsiteEnquiry } from "../src/enquiries/types";

const EMAIL = "owner@shop.test";
const PASSWORD = "owner-password-123";

const FORM = { name: "Mariam", company: "Corner Grocery", phone: "+971 50 000 0000", businessType: "Supermarket, grocery or minimart", city: "Sharjah", message: "Take shopping lists.\nIn Arabic too.", page: "ordr.ae/guides/whatsapp-automation-in-the-ai-era/", lang: "en" };

/** The form on the marketing website: anyone may send one, only platform admins read them. */
describe("website enquiries", () => {
  let app: INestApplication;
  let admin: { authorization: string };
  let staff: { authorization: string };
  let mailed: WebsiteEnquiry[];
  let mailFails: boolean;
  const server = () => app.getHttpServer();

  beforeEach(async () => {
    mailed = [];
    mailFails = false;
    const enquiryMailer: EnquiryMailer = {
      send: async (e) => {
        if (mailFails) throw new Error("mail server is down");
        mailed.push(e);
      },
    };
    const config = loadConfig({ META_APP_SECRET: "test-app-secret", META_VERIFY_TOKEN: "test-verify-token", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: PASSWORD });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.register({ config, overrides: { sender: new FakeSender(), enquiryMailer } })] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.init();
    const login = await request(server()).post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD });
    admin = { authorization: `Bearer ${login.body.token as string}` };
    const made = await request(server()).post("/merchant/users").set(admin).send({ email: "salem@shop.test", name: "Salem", role: "staff" }).expect(201);
    const staffLogin = await request(server()).post("/merchant/auth/login").send({ email: "salem@shop.test", password: made.body.temporaryPassword }).expect(200);
    staff = { authorization: `Bearer ${staffLogin.body.token as string}` };
  });

  afterEach(async () => {
    await app.close();
  });

  it("keeps what a visitor sends and shows it to a platform admin, newest first", async () => {
    await request(server()).post("/v1/website/enquiries").send(FORM).expect(201, { ok: true });
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, name: "Omar", company: "Al Noor Trading", message: undefined, lang: "ar" }).expect(201);

    const list = await request(server()).get("/merchant/admin/enquiries").set(admin).expect(200);
    expect(list.body.open).toBe(2);
    expect(list.body.enquiries.map((e: { name: string }) => e.name)).toEqual(["Omar", "Mariam"]);
    expect(list.body.enquiries[1]).toMatchObject({ company: "Corner Grocery", phone: "+971 50 000 0000", city: "Sharjah", message: "Take shopping lists.\nIn Arabic too.", page: FORM.page, lang: "en", handledAt: null });
    expect(list.body.enquiries[0]).toMatchObject({ message: null, lang: "ar" });
  });

  it("emails the team what the visitor wrote, with the visitor's email as the reply address", async () => {
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, email: "mariam@corner.test" }).expect(201);
    expect(mailed).toHaveLength(1);
    const { subject, text } = enquiryEmail(mailed[0]!);
    expect(subject).toBe("Website enquiry: Corner Grocery (Sharjah)");
    expect(text).toContain("Phone: +971 50 000 0000");
    expect(text).toContain("Email: mariam@corner.test");
    expect(text).toContain("Page: https://ordr.ae/guides/whatsapp-automation-in-the-ai-era/");
    expect(text).toContain("Take shopping lists.\nIn Arabic too.");
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, email: "not an email" }).expect(400);
  });

  it("still keeps the enquiry when the mail server is down", async () => {
    mailFails = true;
    await request(server()).post("/v1/website/enquiries").send(FORM).expect(201, { ok: true });
    const list = await request(server()).get("/merchant/admin/enquiries").set(admin).expect(200);
    expect(list.body.enquiries).toHaveLength(1);
    expect(mailed).toHaveLength(0);
  });

  it("accepts the form as a browser posts it without JSON", async () => {
    await request(server()).post("/v1/website/enquiries").type("form").send(FORM).expect(201);
    const list = await request(server()).get("/merchant/admin/enquiries").set(admin).expect(200);
    expect(list.body.enquiries[0]).toMatchObject({ name: "Mariam", businessType: FORM.businessType });
  });

  it("refuses a form with a field missing or a number that is not a phone number", async () => {
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, name: " " }).expect(400);
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, phone: "call me" }).expect(400);
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, company: "A\nB" }).expect(400);
    const list = await request(server()).get("/merchant/admin/enquiries").set(admin).expect(200);
    expect(list.body.enquiries).toHaveLength(0);
  });

  it("answers a program that fills the hidden field, and keeps nothing", async () => {
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, website: "http://spam.example" }).expect(201, { ok: true });
    const list = await request(server()).get("/merchant/admin/enquiries").set(admin).expect(200);
    expect(list.body.enquiries).toHaveLength(0);
    expect(mailed).toHaveLength(0);
  });

  it("stops one visitor after five in ten minutes", async () => {
    for (let i = 0; i < 5; i++) await request(server()).post("/v1/website/enquiries").send(FORM).expect(201);
    await request(server()).post("/v1/website/enquiries").send(FORM).expect(429);
  });

  it("lets a platform admin tick one off and open it again", async () => {
    await request(server()).post("/v1/website/enquiries").send(FORM).expect(201);
    const { body } = await request(server()).get("/merchant/admin/enquiries").set(admin).expect(200);
    const id = body.enquiries[0].id as string;

    const done = await request(server()).post(`/merchant/admin/enquiries/${id}/handled`).set(admin).send({ handled: true }).expect(200);
    expect(done.body.handledAt).toBeTruthy();
    expect(done.body.handledBy).toBeTruthy();
    expect((await request(server()).get("/merchant/admin/enquiries").set(admin)).body.open).toBe(0);

    const again = await request(server()).post(`/merchant/admin/enquiries/${id}/handled`).set(admin).send({ handled: false }).expect(200);
    expect(again.body.handledAt).toBeNull();
    await request(server()).post("/merchant/admin/enquiries/nope/handled").set(admin).send({ handled: true }).expect(404);
  });

  it("shows them to nobody else", async () => {
    await request(server()).post("/v1/website/enquiries").send(FORM).expect(201);
    await request(server()).get("/merchant/admin/enquiries").expect(401);
    await request(server()).get("/merchant/admin/enquiries").set(staff).expect(403);
    await request(server()).post("/merchant/admin/enquiries/x/handled").set(staff).send({ handled: true }).expect(403);
  });
});
