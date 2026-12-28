import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { FakeSender, fixtures, parseWebhook } from "@ordr/whatsapp";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { loadConfig } from "../src/config";
import { ConversationService } from "../src/conversation/conversation.service";
import { redact } from "../src/operators/audit.service";
import { seal, unseal } from "../src/operators/secret-box";
import { base32Encode, codeForStep, stepAt, verifyTotp } from "../src/operators/totp";
import { operatorAuth } from "./helpers/operator";

const EMAIL = "boss@ordr.test";
const PASSWORD = "first-owner-password";
const PHONE_ID = "200000000000000";

describe("authenticator codes", () => {
  // RFC 6238, appendix B, SHA-1 rows, cut to six digits.
  const secret = base32Encode(Buffer.from("12345678901234567890"));

  it("matches the published test values", () => {
    expect(codeForStep(secret, stepAt(59_000))).toBe("287082");
    expect(codeForStep(secret, stepAt(1111111109_000))).toBe("081804");
    expect(codeForStep(secret, stepAt(2000000000_000))).toBe("279037");
  });

  it("accepts the code of this half-minute and its neighbours, once", () => {
    const now = 1_700_000_000_000;
    const step = stepAt(now);
    expect(verifyTotp(secret, codeForStep(secret, step), now)).toBe(step);
    expect(verifyTotp(secret, codeForStep(secret, step - 1), now)).toBe(step - 1);
    expect(verifyTotp(secret, codeForStep(secret, step + 1), now)).toBe(step + 1);
    expect(verifyTotp(secret, codeForStep(secret, step - 2), now)).toBeNull();
    // A code that was already used does not work a second time.
    expect(verifyTotp(secret, codeForStep(secret, step), now, step)).toBeNull();
    expect(verifyTotp(secret, "12345", now)).toBeNull();
    expect(verifyTotp(secret, "abcdef", now)).toBeNull();
  });

  it("keeps the secret unreadable at rest and refuses a tampered one", () => {
    const sealed = seal(secret, "app-secret");
    expect(sealed).not.toContain(secret);
    expect(unseal(sealed, "app-secret")).toBe(secret);
    expect(unseal(sealed, "another-secret")).toBeNull();
    expect(unseal(`${sealed.slice(0, -2)}AA`, "app-secret")).toBeNull();
  });

  it("takes secrets out of what is written to the record", () => {
    expect(redact({ email: "a@b.c", password: "x", accessToken: "y", nested: { pin: "1234", name: "ok" }, dataUrl: "data:..." })).toEqual({ email: "a@b.c", password: "[removed]", accessToken: "[removed]", nested: { pin: "[removed]", name: "ok" }, dataUrl: "[removed]" });
  });
});

describe("admin area: operators, the record and merchants", () => {
  let app: INestApplication;
  let sender: FakeSender;
  const server = () => app.getHttpServer();
  const post = (path: string, auth: string, body: unknown = {}) => request(server()).post(path).set("authorization", auth).send(body as object);
  const get = (path: string, auth: string) => request(server()).get(path).set("authorization", auth);
  const patch = (path: string, auth: string, body: unknown) => request(server()).patch(path).set("authorization", auth).send(body as object);

  beforeEach(async () => {
    const config = loadConfig({ META_APP_SECRET: "test-app-secret", META_VERIFY_TOKEN: "test-verify-token", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_PHONE_NUMBER_ID: PHONE_ID, SEED_BLUEPRINT_ID: "grocery", SEED_TENANT_NAME: "Corner Shop", SEED_TENANT_SLUG: "corner", SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: PASSWORD });
    sender = new FakeSender();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.register({ config, overrides: { sender } })] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
  });
  afterEach(async () => {
    await app.close();
  });

  /** Signs the first owner in the long way: password, then setting the authenticator up. */
  async function signInFirstOwner(): Promise<{ auth: string; secret: string; recoveryCodes: string[] }> {
    const start = (await request(server()).post("/merchant/admin/auth/sign-in").send({ email: EMAIL, password: PASSWORD }).expect(200)).body;
    expect(start.step).toBe("enroll");
    expect(start.otpauthUrl).toContain("otpauth://totp/");
    const done = await request(server()).post("/merchant/admin/auth/code").send({ challenge: start.challenge, code: codeForStep(start.secret, stepAt(Date.now())) });
    expect(done.status).toBe(200);
    expect(done.headers["set-cookie"]?.[0]).toMatch(/^ordr_admin=.*HttpOnly/);
    return { auth: `Bearer ${done.body.token as string}`, secret: start.secret, recoveryCodes: done.body.recoveryCodes };
  }

  it("makes the seed login the first operator and signs it in with a password and then a code", async () => {
    await request(server()).get("/merchant/admin/me").expect(401);
    await request(server()).post("/merchant/admin/auth/sign-in").send({ email: EMAIL, password: "wrong-password" }).expect(401);
    await request(server()).post("/merchant/admin/auth/sign-in").send({ email: "nobody@ordr.test", password: PASSWORD }).expect(401);

    const { auth, secret, recoveryCodes } = await signInFirstOwner();
    expect(recoveryCodes).toHaveLength(8);
    const me = (await get("/merchant/admin/me", auth).expect(200)).body;
    expect(me.operator).toMatchObject({ email: EMAIL, role: "owner", twoStep: true });
    expect(me.permissions).toContain("operators.manage");
    expect(JSON.stringify(me)).not.toMatch(/passwordHash|totpSecret|recoveryCodes"/);

    // The next sign-in asks for a code and no longer shows the secret.
    const again = (await request(server()).post("/merchant/admin/auth/sign-in").send({ email: EMAIL, password: PASSWORD }).expect(200)).body;
    expect(again).toEqual({ step: "code", challenge: expect.any(String) });
    // The code used at enrolment is spent; a recovery code works, once.
    await request(server()).post("/merchant/admin/auth/code").send({ challenge: again.challenge, code: codeForStep(secret, stepAt(Date.now())) }).expect(401);
    await request(server()).post("/merchant/admin/auth/code").send({ challenge: again.challenge, code: recoveryCodes[0] }).expect(200);
    await request(server()).post("/merchant/admin/auth/code").send({ challenge: again.challenge, code: recoveryCodes[0] }).expect(401);
    expect((await get("/merchant/admin/me", auth).expect(200)).body.recoveryCodesLeft).toBe(7);

    // The password alone, or the half-way token, opens nothing.
    await get("/merchant/admin/me", `Bearer ${again.challenge as string}`).expect(401);
  });

  it("keeps the admin area and a shop's dashboard apart", async () => {
    const { auth } = await signInFirstOwner();
    // The same email is also the seed shop's owner: that login works for the shop and nothing else.
    const shop = (await request(server()).post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200)).body;
    expect(shop.user.platformAdmin).toBe(false);
    await get("/merchant/admin/overview", `Bearer ${shop.token as string}`).expect(401);
    await get("/merchant/admin/me", `Bearer ${shop.token as string}`).expect(401);
    // And the operator's session is not a shop login.
    await get("/merchant/me", auth).expect(401);
    await get("/merchant/orders", auth).expect(401);
  });

  it("locks the account after five wrong passwords", async () => {
    for (let i = 0; i < 5; i++) await request(server()).post("/merchant/admin/auth/sign-in").send({ email: EMAIL, password: "wrong-password" }).expect(401);
    const locked = await request(server()).post("/merchant/admin/auth/sign-in").send({ email: EMAIL, password: PASSWORD });
    expect(locked.status).toBe(429);
    expect(locked.body.message).toMatch(/try again in 15 minutes/);
  });

  it("gives each role only what it is for", async () => {
    const owner = await operatorAuth(app, "owner");
    const support = await operatorAuth(app, "support");
    const finance = await operatorAuth(app, "finance");
    const readonly = await operatorAuth(app, "readonly");

    for (const o of [owner, support, finance, readonly]) await get("/merchant/admin/merchants", o.auth).expect(200);
    await patch("/merchant/admin/tenants/tenant_seed", readonly.auth, { name: "Renamed" }).expect(403);
    await patch("/merchant/admin/tenants/tenant_seed", finance.auth, { name: "Renamed" }).expect(403);
    await patch("/merchant/admin/tenants/tenant_seed", support.auth, { name: "Corner Shop 2" }).expect(200);

    await get("/merchant/admin/reports/merchants", support.auth).expect(403);
    await get("/merchant/admin/reports/merchants", finance.auth).expect(200);
    await get("/merchant/admin/audit", finance.auth).expect(403);
    await get("/merchant/admin/audit", readonly.auth).expect(200);
    await get("/merchant/admin/operators", support.auth).expect(403);
    await post("/merchant/admin/operators", support.auth, { email: "x@ordr.test", name: "X", role: "owner" }).expect(403);

    await post("/merchant/admin/tenants/tenant_seed/status", support.auth, { status: "archived", reason: "closing down" }).expect(403);
    await post("/merchant/admin/tenants/tenant_seed/open", finance.auth, { reason: "having a look" }).expect(403);
    await post("/merchant/admin/numbers", readonly.auth, { phoneNumberId: "1", wabaId: "2", displayPhone: "+971 50 000 0000", accessToken: "t" }).expect(403);
  });

  it("lets an owner manage the team, and never lose the last owner", async () => {
    const { auth } = await signInFirstOwner();
    const made = (await post("/merchant/admin/operators", auth, { email: "Sara@Ordr.Test", name: "Sara", role: "support" }).expect(201)).body;
    expect(made.operator).toMatchObject({ email: "sara@ordr.test", role: "support", mustChangePassword: true, twoStep: false });
    await post("/merchant/admin/operators", auth, { email: "sara@ordr.test", name: "Again", role: "support" }).expect(409);

    // Sara signs in with the password she was given, sets two-step up, and must then choose her own password.
    const start = (await request(server()).post("/merchant/admin/auth/sign-in").send({ email: "sara@ordr.test", password: made.temporaryPassword }).expect(200)).body;
    const done = (await request(server()).post("/merchant/admin/auth/code").send({ challenge: start.challenge, code: codeForStep(start.secret, stepAt(Date.now())) }).expect(200)).body;
    const sara = `Bearer ${done.token as string}`;
    await get("/merchant/admin/merchants", sara).expect(403);
    await post("/merchant/admin/me/password", sara, { currentPassword: made.temporaryPassword, newPassword: "short" }).expect(400);
    const changed = await post("/merchant/admin/me/password", sara, { currentPassword: made.temporaryPassword, newPassword: "a-much-longer-password" }).expect(200);
    // Changing the password ends the old session and hands this browser a new one.
    await get("/merchant/admin/merchants", sara).expect(401);
    const fresh = /ordr_admin=([^;]+)/.exec(changed.headers["set-cookie"]![0]!)![1]!;
    await get("/merchant/admin/merchants", `Bearer ${decodeURIComponent(fresh)}`).expect(200);

    // The only owner cannot be demoted or switched off, by anyone.
    const me = (await get("/merchant/admin/me", auth).expect(200)).body.operator;
    await patch(`/merchant/admin/operators/${me.id}`, auth, { role: "support" }).expect(400);
    await patch(`/merchant/admin/operators/${me.id}`, auth, { isActive: false }).expect(400);

    // Switching Sara off ends her session at once.
    await patch(`/merchant/admin/operators/${made.operator.id}`, auth, { isActive: false }).expect(200);
    await get("/merchant/admin/merchants", `Bearer ${decodeURIComponent(fresh)}`).expect(401);
    await request(server()).post("/merchant/admin/auth/sign-in").send({ email: "sara@ordr.test", password: "a-much-longer-password" }).expect(401);
  });

  it("writes down who did what, including refusals and failed sign-ins, without the secrets", async () => {
    await request(server()).post("/merchant/admin/auth/sign-in").send({ email: EMAIL, password: "wrong-password" }).expect(401);
    const { auth } = await signInFirstOwner();
    await post("/merchant/admin/numbers", auth, { phoneNumberId: "300000000000001", wabaId: "400000000000001", displayPhone: "+971 50 111 1111", accessToken: "super-secret-token-of-a-system-user" }).expect(201);
    await patch("/merchant/admin/tenants/tenant_seed", auth, { name: "Corner Shop & Co" }).expect(200);
    await patch("/merchant/admin/tenants/nope", auth, { name: "Ghost" }).expect(404);
    const readonly = await operatorAuth(app, "readonly");
    // A refusal by role never reaches the route, so there is nothing to record beyond the 403 itself.
    await patch("/merchant/admin/tenants/tenant_seed", readonly.auth, { name: "Nope" }).expect(403);

    const entries = (await get("/merchant/admin/audit", auth).expect(200)).body.entries as Array<{ action: string; summary: string; ok: boolean; operatorEmail: string; tenantId: string | null; detail: Record<string, unknown> }>;
    expect(entries.map((e) => `${e.action}:${e.ok}`)).toEqual(["merchant.update:false", "merchant.update:true", "number.add:true", "auth.sign_in:true", "auth.sign_in:false"]);
    expect(entries[1]).toMatchObject({ operatorEmail: EMAIL, tenantId: "tenant_seed", summary: "Changed name (name is now Corner Shop & Co)" });
    expect(entries[2]!.detail).toMatchObject({ displayPhone: "+971 50 111 1111", accessToken: "[removed]" });
    expect(JSON.stringify(entries)).not.toContain("super-secret-token-of-a-system-user");
    expect(JSON.stringify(entries)).not.toContain("wrong-password");

    const forShop = (await get("/merchant/admin/audit?tenantId=tenant_seed", auth).expect(200)).body.entries;
    expect(forShop).toHaveLength(1);
    expect((await get("/merchant/admin/audit?action=auth.", auth).expect(200)).body.entries).toHaveLength(2);
  });

  it("shows a merchant, edits it, and manages its people and notes", async () => {
    const { auth } = await operatorAuth(app, "support");
    const list = (await get("/merchant/admin/merchants", auth).expect(200)).body.merchants;
    expect(list).toEqual([expect.objectContaining({ id: "tenant_seed", name: "Corner Shop", slug: "corner", status: "active", users: 1, owners: [{ email: EMAIL, name: "Owner" }] })]);

    const edited = (await patch("/merchant/admin/tenants/tenant_seed", auth, { name: "Corner Market", timezone: "Asia/Riyadh", contact: { name: "Hamad", phone: "+971 50 123 4567" } }).expect(200)).body;
    expect(edited.tenant).toMatchObject({ name: "Corner Market", slug: "corner", timezone: "Asia/Riyadh", blueprintId: "grocery" });
    expect(edited.contact).toEqual({ name: "Hamad", phone: "+971 50 123 4567", email: "" });
    await patch("/merchant/admin/tenants/tenant_seed", auth, { timezone: "Mars/Olympus" }).expect(400);
    await patch("/merchant/admin/tenants/tenant_seed", auth, { slug: "other" }).expect(400);

    const added = (await post("/merchant/admin/tenants/tenant_seed/users", auth, { email: "cashier@corner.test", name: "Cashier", role: "staff" }).expect(201)).body;
    await request(server()).post("/merchant/auth/login").send({ email: "cashier@corner.test", password: added.temporaryPassword }).expect(200);
    await post("/merchant/admin/tenants/tenant_seed/users", auth, { email: "cashier@corner.test", name: "Twice", role: "staff" }).expect(409);
    await post("/merchant/admin/tenants/tenant_seed/users", auth, { email: "x@corner.test", name: "X", role: "crew" }).expect(400);

    const detail = (await get("/merchant/admin/tenants/tenant_seed", auth).expect(200)).body;
    const owner = detail.users.find((u: { role: string }) => u.role === "owner");
    expect(detail.users).toHaveLength(2);
    expect(detail.users.find((u: { email: string }) => u.email === "cashier@corner.test").lastLoginAt).toEqual(expect.any(String));
    expect(JSON.stringify(detail)).not.toMatch(/passwordHash|accessToken/);
    // The only owner stays an owner and stays able to sign in.
    await patch(`/merchant/admin/tenants/tenant_seed/users/${owner.id}`, auth, { isActive: false }).expect(400);
    await patch(`/merchant/admin/tenants/tenant_seed/users/${owner.id}`, auth, { role: "staff" }).expect(400);
    await patch(`/merchant/admin/tenants/tenant_seed/users/${added.user.id}`, auth, { role: "owner" }).expect(200);
    await patch(`/merchant/admin/tenants/tenant_seed/users/${owner.id}`, auth, { isActive: false }).expect(200);
    await request(server()).post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(401);
    // A user of another merchant is not reachable through this one.
    await patch("/merchant/admin/tenants/other/users/nope", auth, { name: "Z" }).expect(404);

    const reset = (await post(`/merchant/admin/tenants/tenant_seed/users/${added.user.id}/reset-password`, auth).expect(200)).body;
    await request(server()).post("/merchant/auth/login").send({ email: "cashier@corner.test", password: added.temporaryPassword }).expect(401);
    await request(server()).post("/merchant/auth/login").send({ email: "cashier@corner.test", password: reset.temporaryPassword }).expect(200);

    await post("/merchant/admin/tenants/tenant_seed/notes", auth, { body: "  " }).expect(400);
    await post("/merchant/admin/tenants/tenant_seed/notes", auth, { body: "Called about the menu photos." }).expect(201);
    const notes = (await get("/merchant/admin/tenants/tenant_seed", auth).expect(200)).body.notes;
    expect(notes).toEqual([expect.objectContaining({ body: "Called about the menu photos.", operatorName: "Op support" })]);

    const file = await get("/merchant/admin/tenants/tenant_seed/export", auth).expect(200);
    expect(file.headers["content-disposition"]).toMatch(/attachment; filename="corner-\d{4}-\d\d-\d\d\.json"/);
    expect(file.body.users).toHaveLength(2);
    expect(file.body.catalogue.offerings.length).toBeGreaterThan(0);
    expect(JSON.stringify(file.body)).not.toMatch(/passwordHash|accessToken/);
    const audit = (await get("/merchant/admin/audit?action=merchant.export", (await operatorAuth(app)).auth).expect(200)).body.entries;
    expect(audit).toHaveLength(1);
  });

  it("suspends a merchant everywhere at once, and brings it back", async () => {
    const { auth } = await operatorAuth(app, "support");
    const shop = `Bearer ${(await request(server()).post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200)).body.token as string}`;
    await get("/merchant/me", shop).expect(200);
    await request(server()).get("/v1/shop/corner").expect(200);

    await post("/merchant/admin/tenants/tenant_seed/status", auth, { status: "suspended" }).expect(400);
    const suspended = (await post("/merchant/admin/tenants/tenant_seed/status", auth, { status: "suspended", reason: "Unpaid for two months" }).expect(200)).body;
    expect(suspended.account).toMatchObject({ status: "suspended", reason: "Unpaid for two months", changedBy: expect.stringContaining("support") });
    await post("/merchant/admin/tenants/tenant_seed/status", auth, { status: "suspended", reason: "again" }).expect(409);

    // Staff who were signed in are out, nobody can sign in, the shop is off the web, WhatsApp is silent.
    await get("/merchant/me", shop).expect(401);
    const refused = await request(server()).post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD });
    expect(refused.status).toBe(401);
    expect(refused.body.message).toMatch(/suspended/);
    // A wrong password still learns nothing about the account.
    expect((await request(server()).post("/merchant/auth/login").send({ email: EMAIL, password: "wrong-password" })).body.message).not.toMatch(/suspended/);
    await request(server()).get("/v1/shop/corner").expect(404);
    const conversations = app.get(ConversationService);
    for (const ev of parseWebhook(fixtures.textMessageWebhook("hi", { phoneNumberId: PHONE_ID, from: "971500001111", profileName: "Noor" }))) await conversations.handleEvent(ev);
    expect(sender.sent).toHaveLength(0);

    await post("/merchant/admin/tenants/tenant_seed/status", auth, { status: "active" }).expect(200);
    await request(server()).post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200);
    await request(server()).get("/v1/shop/corner").expect(200);
    for (const ev of parseWebhook(fixtures.textMessageWebhook("hi", { phoneNumberId: PHONE_ID, from: "971500002222", profileName: "Noor" }))) await conversations.handleEvent(ev);
    expect(sender.sent.length).toBeGreaterThan(0);
  });

  it("archives a merchant and gives its number back to the pool; owners only", async () => {
    const owner = await operatorAuth(app, "owner");
    const number = (await post("/merchant/admin/numbers", owner.auth, { phoneNumberId: "300000000000009", wabaId: "400000000000009", displayPhone: "+971 50 999 9999", accessToken: "EAAB-a-long-enough-system-user-token" }).expect(201)).body;
    await post(`/merchant/admin/numbers/${number.id}/assign`, owner.auth, { tenantId: "tenant_seed" }).expect(200);
    expect((await get("/merchant/admin/tenants/tenant_seed", owner.auth).expect(200)).body.numbers).toHaveLength(1);

    const archived = (await post("/merchant/admin/tenants/tenant_seed/status", owner.auth, { status: "archived", reason: "Closed the shop" }).expect(200)).body;
    expect(archived.account.status).toBe("archived");
    expect(archived.numbers).toHaveLength(0);
    const pool = (await get("/merchant/admin/overview", owner.auth).expect(200)).body.numbers;
    expect(pool.find((n: { id: string }) => n.id === number.id).tenantId).toBeNull();
    // Nothing was deleted: the merchant and its people are still there to read and to export.
    expect((await get("/merchant/admin/tenants/tenant_seed", owner.auth).expect(200)).body.users).toHaveLength(1);
  });

  it("opens a merchant for support: with a reason, on the record, for a while, and never as a way in for good", async () => {
    const support = await operatorAuth(app, "support");
    await post("/merchant/admin/tenants/tenant_seed/open", support.auth, {}).expect(400);
    await post("/merchant/admin/tenants/tenant_seed/open", support.auth, { reason: "x" }).expect(400);
    const opened = await post("/merchant/admin/tenants/tenant_seed/open", support.auth, { reason: "Owner cannot find the offers page" }).expect(200);
    expect(opened.body.user).toMatchObject({ email: EMAIL, role: "owner", tenantId: "tenant_seed", support: { operatorName: "Op support" } });
    const cookie = /ordr_session=([^;]+)/.exec(opened.headers["set-cookie"]![0]!)![1]!;
    const session = `Bearer ${decodeURIComponent(cookie)}`;

    // It is the merchant's dashboard, marked as a support session.
    expect((await get("/merchant/me", session).expect(200)).body.user.support).toMatchObject({ operatorId: support.operator.id });
    // It is not a way into the admin area, and it cannot be turned into the owner's own login.
    await get("/merchant/admin/me", session).expect(401);
    await post("/merchant/auth/refresh", session).expect(403);

    // What the operator changes in there is written down under their name.
    await post("/merchant/users", session, { email: "new@corner.test", name: "New", role: "staff" }).expect(201);
    const owner = await operatorAuth(app, "owner");
    const entries = (await get("/merchant/admin/audit?tenantId=tenant_seed", owner.auth).expect(200)).body.entries as Array<{ action: string; summary: string; operatorEmail: string; ok: boolean }>;
    // Newest first: the new user, the opening itself, and the two refused openings.
    expect(entries.map((e) => e.action)).toEqual(["support.change", "merchant.open", "merchant.open", "merchant.open"]);
    expect(entries.map((e) => e.ok)).toEqual([true, true, false, false]);
    expect(entries[0]).toMatchObject({ operatorEmail: support.operator.email, summary: "In a support session: POST /merchant/users" });
    expect(entries[1]!.summary).toBe(`Opened Corner Shop as ${EMAIL}: Owner cannot find the offers page`);
    expect(JSON.stringify(entries)).not.toContain("temporaryPassword");

    // It works on a suspended merchant too, and ends the moment the operator's access does.
    await post("/merchant/admin/tenants/tenant_seed/status", owner.auth, { status: "suspended", reason: "Checking a complaint" }).expect(200);
    await get("/merchant/me", session).expect(200);
    await patch(`/merchant/admin/operators/${support.operator.id}`, owner.auth, { isActive: false }).expect(200);
    await get("/merchant/me", session).expect(401);
  });
});
