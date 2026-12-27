import { Logger } from "@nestjs/common";
import { createTransport, type Transporter } from "nodemailer";
import type { WebsiteEnquiry } from "./types";

/** Tells the team by email that a visitor sent the website form. */
export interface EnquiryMailer {
  send(enquiry: WebsiteEnquiry): Promise<void>;
}

/** The email as plain text. Every value is the visitor's own words, so nothing here is HTML. */
export function enquiryEmail(e: WebsiteEnquiry): { subject: string; text: string } {
  const rows: [string, string | null][] = [
    ["Name", e.name],
    ["Business", e.company],
    ["Phone", e.phone],
    ["Email", e.email],
    ["Type of business", e.businessType],
    ["City", e.city],
    ["Page", e.page ? `https://${e.page}` : null],
    ["Language", e.lang === "ar" ? "Arabic" : "English"],
  ];
  const text = [
    "A visitor sent the form on the website.",
    "",
    ...rows.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`),
    ...(e.message ? ["", "Message:", e.message] : []),
    "",
    "It is also listed under Admin › Website enquiries.",
  ].join("\n");
  return { subject: `Website enquiry: ${e.company} (${e.city})`, text };
}

export interface SmtpMailbox {
  host: string;
  port: number;
  user: string;
  password: string;
}

/** Used until the mailbox and ENQUIRY_EMAIL_TO are set: the enquiry is saved, and nothing is sent. */
export class NoEnquiryMailer implements EnquiryMailer {
  private readonly logger = new Logger("EnquiryMailer");
  async send(enquiry: WebsiteEnquiry): Promise<void> {
    this.logger.log(`enquiry ${enquiry.id} saved; no email sent (SMTP_HOST, SMTP_USER, SMTP_PASSWORD and ENQUIRY_EMAIL_TO are not all set)`);
  }
}

export class SmtpEnquiryMailer implements EnquiryMailer {
  private readonly transport: Transporter;
  private readonly from: string;

  constructor(mailbox: SmtpMailbox, private readonly to: string, from?: string) {
    this.transport = createTransport({ host: mailbox.host, port: mailbox.port, secure: mailbox.port === 465, auth: { user: mailbox.user, pass: mailbox.password } });
    this.from = from ?? mailbox.user;
  }

  async send(enquiry: WebsiteEnquiry): Promise<void> {
    const { subject, text } = enquiryEmail(enquiry);
    await this.transport.sendMail({ from: { name: "ordr.ae website", address: this.from }, to: this.to, replyTo: enquiry.email ?? undefined, subject, text });
  }
}
