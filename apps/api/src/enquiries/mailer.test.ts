import { describe, expect, it } from "vitest";
import { SmtpEnquiryMailer } from "./mailer";
import type { WebsiteEnquiry } from "./types";

const ENQUIRY: WebsiteEnquiry = { id: "e1", name: "Mariam", company: "Corner Grocery", phone: "+971 50 000 0000", email: "mariam@corner.test", businessType: "Supermarket", city: "Sharjah", message: null, page: "ordr.ae/whatsapp-automation/", lang: "en", handledAt: null, handledBy: null, createdAt: new Date("2026-12-27T08:00:00Z") };

describe("the enquiry email", () => {
  it("goes from the sending mailbox to the team, and a reply goes to the visitor", async () => {
    const mailer = new SmtpEnquiryMailer({ host: "smtp.shop.test", port: 465, user: "hello@shop.test", password: "p@ss" }, "team@shop.test");
    const sent: Record<string, unknown>[] = [];
    (mailer as unknown as { transport: { sendMail: (m: Record<string, unknown>) => Promise<void> } }).transport.sendMail = async (m) => void sent.push(m);
    await mailer.send(ENQUIRY);
    expect(sent[0]).toMatchObject({ from: { name: "ordr.ae website", address: "hello@shop.test" }, to: "team@shop.test", replyTo: "mariam@corner.test", subject: "Website enquiry: Corner Grocery (Sharjah)" });
    expect(sent[0]!.text).not.toContain("Message:");
  });

  it("uses ENQUIRY_EMAIL_FROM when it is set, and no reply address when the visitor gave none", async () => {
    const mailer = new SmtpEnquiryMailer({ host: "smtp.shop.test", port: 465, user: "hello@shop.test", password: "pw" }, "team@shop.test", "website@shop.test");
    const sent: Record<string, unknown>[] = [];
    (mailer as unknown as { transport: { sendMail: (m: Record<string, unknown>) => Promise<void> } }).transport.sendMail = async (m) => void sent.push(m);
    await mailer.send({ ...ENQUIRY, email: null });
    expect(sent[0]).toMatchObject({ from: { address: "website@shop.test" }, replyTo: undefined });
  });
});
