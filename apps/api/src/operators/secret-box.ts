import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Seals the authenticator secrets before they are stored, so a copy of the database alone is not
 * enough to produce sign-in codes. The key comes from the server's own secret (AUTH_SECRET), which
 * is never in the database. AES-256-GCM; stored as "gcm1.<iv>.<tag>.<ciphertext>", base64url.
 */
const key = (secret: string): Buffer => Buffer.from(hkdfSync("sha256", secret, "ordr-operator", "totp-secret", 32));

export function seal(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(secret), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["gcm1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

/** Null when the text was not sealed with this server's secret, or has been altered. */
export function unseal(sealed: string, secret: string): string | null {
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== "gcm1" || !iv || !tag || !body) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(secret), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
