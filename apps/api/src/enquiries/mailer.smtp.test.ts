import net from "node:net";
import { expect, it } from "vitest";
import { SmtpEnquiryMailer } from "./mailer";

/** A stand-in mail server on a local port: enough of SMTP to accept one message and keep what it was sent. */
function fakeSmtp(): Promise<{ port: number; seen: string[]; message: () => string; close: () => void }> {
  const seen: string[] = [];
  let data = "";
  const server = net.createServer((sock) => {
    let inData = false;
    sock.write("220 fake ESMTP\r\n");
    sock.on("data", (buf) => {
      for (const line of buf.toString().split("\r\n")) {
        if (inData) {
          if (line === ".") {
            inData = false;
            sock.write("250 queued\r\n");
          } else data += `${line}\n`;
          continue;
        }
        if (!line) continue;
        if (/^EHLO/i.test(line)) sock.write("250-fake\r\n250 AUTH PLAIN LOGIN\r\n");
        else if (/^AUTH PLAIN/i.test(line)) {
          seen.push(`login ${Buffer.from(line.split(" ")[2]!, "base64").toString().split("\0").slice(1).join(" / ")}`);
          sock.write("235 ok\r\n");
        } else if (/^(MAIL|RCPT)/i.test(line)) {
          seen.push(line);
          sock.write("250 ok\r\n");
        } else if (/^DATA/i.test(line)) {
          inData = true;
          sock.write("354 go\r\n");
        } else if (/^QUIT/i.test(line)) {
          sock.write("221 bye\r\n");
          sock.end();
        } else sock.write("250 ok\r\n");
      }
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ port: (server.address() as net.AddressInfo).port, seen, message: () => data, close: () => server.close() })));
}

it("signs in to the sending mailbox and delivers the enquiry, Arabic included", async () => {
  const smtp = await fakeSmtp();
  const mailer = new SmtpEnquiryMailer({ host: "127.0.0.1", port: smtp.port, user: "hello@shop.test", password: "p@ss:word" }, "team@shop.test");
  await mailer.send({ id: "e1", name: "مريم", company: "Corner Grocery", phone: "+971 50 000 0000", email: "mariam@corner.test", businessType: "Supermarket", city: "Sharjah", message: "قوائم التسوق", page: "ordr.ae/whatsapp-automation/", lang: "ar", handledAt: null, handledBy: null, createdAt: new Date() });
  smtp.close();
  expect(smtp.seen).toEqual(["login hello@shop.test / p@ss:word", "MAIL FROM:<hello@shop.test>", "RCPT TO:<team@shop.test>"]);
  const message = smtp.message();
  expect(message).toMatch(/^To: team@shop\.test/m);
  expect(message).toMatch(/^Reply-To: mariam@corner\.test/m);
  expect(message).toMatch(/^Subject: Website enquiry: Corner Grocery \(Sharjah\)/m);
  expect(message).toMatch(/charset=utf-8/i);
});
