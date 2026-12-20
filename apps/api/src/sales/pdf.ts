import { formatMoney } from "@ordr/domain";
import PDFDocument from "pdfkit";
import type { SalesAccount, SalesContact, SalesQuotation } from "./types";

export interface QuotationPdfInput {
  company: { name: string; address?: string; phone?: string; trn?: string; email?: string; website?: string };
  quotation: SalesQuotation;
  account: SalesAccount;
  contact?: SalesContact;
  preparedBy?: { name: string; phone?: string };
  /** Printed at the foot of every quotation. */
  footer?: string;
  /** The company's time zone, for the date the quotation was made. */
  timeZone?: string;
  /** Not approved or not yet final: stamped across the page so it cannot pass as an offer. */
  draft: boolean;
}

const INK = "#1c1917";
const MUTED = "#78716c";
const LINE = "#e7e5e4";
const BRAND = "#0f766e";

/** The built-in PDF fonts cover Latin text only; anything else would print as noise, so it is left out. */
const latin = (s: string | undefined): string => (s ?? "").replace(/[^\x20-\x7E\u00A0-\u00FF\n]/g, "").replace(/[ \t]+/g, " ").trim();

/** A phone as people write it. Example numbers (starting 000) are not real, so they get no plus sign. */
const phone = (digits: string): string => (digits.startsWith("000") ? digits : `+${digits}`);
const qty = (n: number): string => (Number.isInteger(n) ? n.toLocaleString("en-US") : n.toLocaleString("en-US", { maximumFractionDigits: 2 }));
const day = (key: string): string => {
  const d = new Date(`${key.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? key : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
};

/** A one or two page A4 quotation: who it is from and for, the lines, the totals, the terms. */
export function renderQuotationPdf(input: QuotationPdfInput): Promise<Buffer> {
  const { quotation: q, company, account, contact } = input;
  const money = (minor: number) => formatMoney(minor, q.currency);
  const doc = new PDFDocument({ size: "A4", margin: 48, info: { Title: `Quotation ${q.number}`, Author: latin(company.name) } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  if (input.draft) {
    // Under the content of every page, so a draft cannot pass as an offer.
    const stamp = () => {
      const x = doc.x;
      const y0 = doc.y;
      doc.save();
      doc.rotate(-35, { origin: [doc.page.width / 2, doc.page.height / 2] });
      doc.fillColor("#dc2626").fillOpacity(0.14).font("Helvetica-Bold").fontSize(64).text("DRAFT", 0, doc.page.height / 2 - 60, { width: doc.page.width, align: "center", lineBreak: false });
      doc.fontSize(22).text("NOT APPROVED", 0, doc.page.height / 2 + 10, { width: doc.page.width, align: "center", lineBreak: false });
      doc.restore();
      doc.fillOpacity(1);
      doc.x = x;
      doc.y = y0;
    };
    stamp();
    doc.on("pageAdded", stamp);
  }

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const width = right - left;

  // Who it is from
  doc.fillColor(BRAND).font("Helvetica-Bold").fontSize(18).text(latin(company.name) || "Quotation", left, 48, { width: width * 0.6 });
  doc.fillColor(MUTED).font("Helvetica").fontSize(9);
  for (const line of [latin(company.address), [latin(company.phone), latin(company.email), latin(company.website)].filter(Boolean).join("  ·  "), company.trn ? `TRN ${latin(company.trn)}` : ""].filter(Boolean)) doc.text(line, { width: width * 0.6 });
  const headerBottom = doc.y;

  doc.fillColor(INK).font("Helvetica-Bold").fontSize(20).text("QUOTATION", left, 48, { width, align: "right" });
  doc.font("Helvetica").fontSize(10).fillColor(INK).text(q.number, { width, align: "right" });
  doc.fillColor(MUTED).fontSize(9).text(`Date: ${new Date(q.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: input.timeZone ?? "UTC" })}`, { width, align: "right" }).text(`Valid until: ${day(q.validUntil)}`, { width, align: "right" });

  let y = Math.max(headerBottom, doc.y) + 18;
  doc.moveTo(left, y).lineTo(right, y).strokeColor(LINE).lineWidth(1).stroke();
  y += 14;

  // Who it is for
  doc.fillColor(MUTED).font("Helvetica-Bold").fontSize(8).text("QUOTATION FOR", left, y);
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(11).text(latin(account.name) || "Customer", left, y + 12, { width: width * 0.55 });
  doc.font("Helvetica").fontSize(9).fillColor(MUTED);
  for (const line of [contact ? [latin(contact.name), latin(contact.title)].filter(Boolean).join(", ") : "", contact?.phones[0] ? phone(contact.phones[0]) : "", latin(contact?.email), [latin(account.address), latin(account.city)].filter(Boolean).join(", "), account.trn ? `TRN ${latin(account.trn)}` : ""].filter(Boolean)) doc.text(line, { width: width * 0.55 });
  const forBottom = doc.y;
  if (input.preparedBy) {
    doc.fillColor(MUTED).font("Helvetica-Bold").fontSize(8).text("PREPARED BY", left + width * 0.6, y, { width: width * 0.4 });
    doc.fillColor(INK).font("Helvetica").fontSize(10).text(latin(input.preparedBy.name), left + width * 0.6, y + 12, { width: width * 0.4 });
    if (input.preparedBy.phone) doc.fillColor(MUTED).fontSize(9).text(phone(input.preparedBy.phone), { width: width * 0.4 });
  }
  y = Math.max(forBottom, doc.y) + 18;

  // Lines
  const cols = [
    { title: "#", x: left, w: 22, align: "left" as const },
    { title: "Description", x: left + 22, w: width - 22 - 56 - 64 - 78 - 86, align: "left" as const },
    { title: "Qty", x: right - 86 - 78 - 64 - 56, w: 56, align: "right" as const },
    { title: "Unit", x: right - 86 - 78 - 64, w: 64, align: "left" as const },
    { title: "Unit price", x: right - 86 - 78, w: 78, align: "right" as const },
    { title: "Amount", x: right - 86, w: 86, align: "right" as const },
  ];
  const head = () => {
    doc.rect(left, y, width, 20).fill("#f5f5f4");
    doc.fillColor(MUTED).font("Helvetica-Bold").fontSize(8);
    for (const c of cols) doc.text(c.title.toUpperCase(), c.x + 4, y + 6, { width: c.w - 8, align: c.align });
    y += 24;
  };
  head();
  q.lines.forEach((l, i) => {
    doc.font("Helvetica").fontSize(9);
    const description = latin(l.description) || "Item";
    const note = l.discountPercent > 0 ? `List ${money(l.listPriceMinor)}, ${l.discountPercent}% discount` : "";
    const h = doc.heightOfString(description, { width: cols[1]!.w - 8 }) + (note ? 11 : 0) + 8;
    if (y + h > doc.page.height - 190) {
      doc.addPage();
      y = 48;
      head();
    }
    doc.fillColor(INK).font("Helvetica").fontSize(9);
    doc.text(String(i + 1), cols[0]!.x + 4, y, { width: cols[0]!.w - 8 });
    doc.text(description, cols[1]!.x + 4, y, { width: cols[1]!.w - 8 });
    if (note) doc.fillColor(MUTED).fontSize(7.5).text(note, cols[1]!.x + 4, doc.y + 1, { width: cols[1]!.w - 8 });
    doc.fillColor(INK).fontSize(9);
    doc.text(qty(l.quantity), cols[2]!.x + 4, y, { width: cols[2]!.w - 8, align: "right" });
    doc.text(latin(l.unit), cols[3]!.x + 4, y, { width: cols[3]!.w - 8 });
    doc.text(money(l.unitPriceMinor).replace(`${q.currency} `, ""), cols[4]!.x + 4, y, { width: cols[4]!.w - 8, align: "right" });
    doc.text(money(l.lineTotalMinor).replace(`${q.currency} `, ""), cols[5]!.x + 4, y, { width: cols[5]!.w - 8, align: "right" });
    y += h;
    doc.moveTo(left, y - 4).lineTo(right, y - 4).strokeColor(LINE).lineWidth(0.5).stroke();
  });

  // Totals
  y += 6;
  const totalRow = (label: string, value: string, bold = false) => {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(bold ? 11 : 9).fillColor(bold ? INK : MUTED).text(label, right - 230, y, { width: 130, align: "right" });
    doc.fillColor(INK).text(value, right - 96, y, { width: 96, align: "right" });
    y += bold ? 18 : 14;
  };
  totalRow("Subtotal", money(q.subtotalMinor));
  totalRow(`VAT ${Math.round(q.vatRate * 10000) / 100}%`, money(q.vatMinor));
  doc.moveTo(right - 230, y).lineTo(right, y).strokeColor(INK).lineWidth(0.8).stroke();
  y += 6;
  totalRow("Total", money(q.totalMinor), true);

  // Terms
  y += 10;
  if (y > doc.page.height - 170) {
    doc.addPage();
    y = 48;
  }
  const term = (label: string, value: string | undefined) => {
    const text = latin(value);
    if (!text) return;
    doc.fillColor(MUTED).font("Helvetica-Bold").fontSize(8).text(label.toUpperCase(), left, y);
    doc.fillColor(INK).font("Helvetica").fontSize(9).text(text, left, y + 11, { width });
    y = doc.y + 10;
  };
  term("Payment terms", q.paymentTerms);
  term("Delivery", q.deliveryTerms);
  term("Notes", q.notes);
  term("", input.footer);
  doc.fillColor(MUTED).font("Helvetica").fontSize(8).text(`Prices are in ${q.currency}. This quotation is valid until ${day(q.validUntil)}.`, left, y, { width });

  doc.end();
  return done;
}
