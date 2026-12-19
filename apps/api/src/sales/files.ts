import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Card photos and quotation PDFs are private: the dashboard reads them with a login. WhatsApp
 * needs a web address to fetch a PDF from, so a file can also be read through a link that names
 * the company and the file, expires in minutes and is signed by the server.
 */

const sign = (secret: string, tenantId: string, fileId: string, exp: number): string => createHmac("sha256", secret).update(`sales-file:${tenantId}:${fileId}:${exp}`).digest("base64url");

export function signedFilePath(secret: string, tenantId: string, fileId: string, now: Date, ttlSeconds = 15 * 60): string {
  const exp = Math.floor(now.getTime() / 1000) + ttlSeconds;
  return `/v1/sales/files/${encodeURIComponent(fileId)}?t=${encodeURIComponent(tenantId)}&exp=${exp}&sig=${sign(secret, tenantId, fileId, exp)}`;
}

export function verifyFileLink(secret: string, tenantId: string, fileId: string, exp: string, sig: string, now: Date): boolean {
  const until = Number(exp);
  if (!Number.isInteger(until) || until * 1000 < now.getTime()) return false;
  const want = Buffer.from(sign(secret, tenantId, fileId, until));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}
