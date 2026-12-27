import { createTransport, type Transporter } from "nodemailer";
import type { WebsiteEnquiry } from "./types";

/** Forwards what a visitor sent on the website form to the team by email. */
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
  ].join("\n");
  return { subject: `Website enquiry: ${e.company} (${e.city})`, text };
}

export interface SmtpMailbox {
  host: string;
  port: number;
  user: string;
  password: string;
}

/** Used until the mailbox and ENQUIRY_EMAIL_TO are set: it refuses, so the website hands the enquiry to WhatsApp. */
export class NoEnquiryMailer implements EnquiryMailer {
  async send(): Promise<void> {
    throw new Error("SMTP_HOST, SMTP_USER, SMTP_PASSWORD and ENQUIRY_EMAIL_TO are not all set");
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
