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

const FORM = { name: "Mariam", company: "Corner Grocery", phone: "+971 50 000 0000", businessType: "Supermarket, grocery or minimart", city: "Sharjah", message: "Take shopping lists.\nIn Arabic too.", page: "ordr.ae/guides/whatsapp-automation-in-the-ai-era/", lang: "en" };

const ENV = { META_APP_SECRET: "test-app-secret", META_VERIFY_TOKEN: "test-verify-token", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_ADMIN_EMAIL: "owner@shop.test", SEED_ADMIN_PASSWORD: "owner-password-123" };

/** The form on the marketing website: anyone may send one, and it is forwarded to the team by email. */
describe("website enquiries", () => {
  let app: INestApplication;
  let mailed: WebsiteEnquiry[];
  let mailFails: boolean;
  const server = () => app.getHttpServer();

  const start = async (enquiryMailer?: EnquiryMailer) => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.register({ config: loadConfig(ENV), overrides: { sender: new FakeSender(), ...(enquiryMailer ? { enquiryMailer } : {}) } })] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.init();
  };

  beforeEach(async () => {
    mailed = [];
    mailFails = false;
    await start({
      send: async (e) => {
        if (mailFails) throw new Error("mail server is down");
        mailed.push(e);
      },
    });
  });

  afterEach(async () => {
    await app.close();
  });

  it("forwards what the visitor wrote to the team, with the visitor's email as the reply address", async () => {
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, email: "mariam@corner.test" }).expect(201, { ok: true });
    expect(mailed).toHaveLength(1);
    expect(mailed[0]).toMatchObject({ name: "Mariam", company: "Corner Grocery", email: "mariam@corner.test", lang: "en" });
    const { subject, text } = enquiryEmail(mailed[0]!);
    expect(subject).toBe("Website enquiry: Corner Grocery (Sharjah)");
    expect(text).toContain("Phone: +971 50 000 0000");
    expect(text).toContain("Email: mariam@corner.test");
    expect(text).toContain("Page: https://ordr.ae/guides/whatsapp-automation-in-the-ai-era/");
    expect(text).toContain("Take shopping lists.\nIn Arabic too.");
  });

  it("forwards one without an email, a message or a page", async () => {
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, email: "", message: undefined, page: undefined, lang: "ar" }).expect(201);
    expect(mailed[0]).toMatchObject({ email: null, message: null, page: "", lang: "ar" });
    expect(enquiryEmail(mailed[0]!).text).not.toMatch(/Email:|Message:|Page:/);
  });

  it("accepts the form as a browser posts it without JSON", async () => {
    await request(server()).post("/v1/website/enquiries").type("form").send({ ...FORM, message: "One line" }).expect(201);
    expect(mailed[0]).toMatchObject({ company: "Corner Grocery", message: "One line" });
  });

  it("says so when the mail server is down, so the website can hand the enquiry to WhatsApp", async () => {
    mailFails = true;
    await request(server()).post("/v1/website/enquiries").send(FORM).expect(503);
    expect(mailed).toHaveLength(0);
  });

  it("refuses every enquiry until a mailbox is set up, because nothing would deliver it", async () => {
    await app.close();
    await start();
    await request(server()).post("/v1/website/enquiries").send(FORM).expect(503);
  });

  it("turns away a form that is incomplete or not plain text", async () => {
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, name: "" }).expect(400);
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, phone: "call me" }).expect(400);
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, email: "not an email" }).expect(400);
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, company: "A\nB" }).expect(400);
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, message: "x".repeat(601) }).expect(400);
    expect(mailed).toHaveLength(0);
  });

  it("turns away a page or a language it does not know", async () => {
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, page: "javascript:alert(1)" }).expect(400);
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, lang: "fr" }).expect(400);
    expect(mailed).toHaveLength(0);
  });

  it("answers a program that fills the hidden field, and sends nothing", async () => {
    await request(server()).post("/v1/website/enquiries").send({ ...FORM, website: "https://spam.example" }).expect(201, { ok: true });
    expect(mailed).toHaveLength(0);
  });

  it("stops one visitor after five in ten minutes", async () => {
    for (let i = 0; i < 5; i += 1) await request(server()).post("/v1/website/enquiries").send(FORM).expect(201);
    await request(server()).post("/v1/website/enquiries").send(FORM).expect(429);
    expect(mailed).toHaveLength(5);
  });

  it("has no page that lists enquiries", async () => {
    await request(server()).get("/v1/website/enquiries").expect(404);
    await request(server()).get("/merchant/admin/enquiries").expect(404);
  });
});
