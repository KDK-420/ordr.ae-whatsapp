import { getBlueprint } from "@ordr/blueprints";
import { describe, expect, it } from "vitest";
import { InMemoryTenantRepository } from "../adapters/memory";
import { FakeTemplateApi, InMemoryTemplateRepository } from "../adapters/templates";
import { seedTenantFromConfig } from "../app.module";
import { loadConfig } from "../config";
import { DEFAULT_TEMPLATES, TemplateService } from "./template.service";

function setup(blueprintId?: string) {
  const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", ...(blueprintId ? { SEED_BLUEPRINT_ID: blueprintId } : {}) });
  const seed = seedTenantFromConfig(config);
  const repo = new InMemoryTemplateRepository();
  const api = new FakeTemplateApi();
  const tenants = new InMemoryTenantRepository([seed]);
  const service = new TemplateService(repo, api, tenants, blueprintId ? { get: getBlueprint } : undefined);
  return { service, repo, api, tenants, tenantId: seed.tenant.id, wabaId: seed.channel.wabaId };
}

describe("TemplateService", () => {
  it("submits the default templates once per language and records Meta's answer", async () => {
    const { service, api, tenantId, wabaId } = setup();
    api.statusForNew = "PENDING";
    const first = await service.submitDefaults(tenantId, ["en", "ar", "fr"]);
    expect(first.map((t) => `${t.name}/${t.language}:${t.status}`)).toEqual([
      "ordr_order_status/en:pending",
      "ordr_order_status/ar:pending",
      "ordr_booking_reminder/en:pending",
      "ordr_booking_reminder/ar:pending",
      "ordr_handoff_alert/en:pending",
      "ordr_handoff_alert/ar:pending",
      "ordr_new_chat_alert/en:pending",
      "ordr_new_chat_alert/ar:pending",
      "ordr_new_order_alert/en:pending",
      "ordr_new_order_alert/ar:pending",
      "ordr_daily_summary/en:pending",
      "ordr_daily_summary/ar:pending",
    ]);
    expect(api.created.map((c) => c.wabaId)).toEqual(Array(12).fill(wabaId));
    expect(api.created[0]!.definition.body).toContain("{{1}}");

    // Submitting again does not resubmit templates already under review.
    await service.submitDefaults(tenantId, ["en", "ar"]);
    expect(api.created).toHaveLength(12);
  });

  it("syncs review statuses from Meta and then serves approved templates with fallbacks", async () => {
    const { service, api, tenantId } = setup();
    api.statusForNew = "PENDING";
    await service.submitDefaults(tenantId, ["en"]);
    expect(await service.approved(tenantId, "order_status", "en")).toBeNull();

    api.statusForNew = "APPROVED";
    const synced = await service.sync(tenantId);
    expect(synced[0]).toMatchObject({ status: "approved", metaId: "fake_1" });

    expect(await service.approved(tenantId, "order_status", "ar", ["en"])).toMatchObject({ language: "en" });
    expect(await service.approved(tenantId, "order_status", "ar")).toBeNull();
  });

  it("marks a template rejected when Meta refuses the submission", async () => {
    const { service, api, repo, tenantId } = setup();
    api.createTemplate = async () => {
      throw new Error("(#100) Invalid parameter");
    };
    await service.submitDefaults(tenantId, ["en"]);
    expect(repo.rows[0]).toMatchObject({ status: "rejected", rejectedReason: "(#100) Invalid parameter" });
  });

  it("renders positional parameters in the declared order", async () => {
    const { service, tenantId } = setup();
    await service.submitDefaults(tenantId, ["ar"]);
    const t = (await service.approved(tenantId, "order_status", "ar"))!;
    const message = service.render(t, { orderNumber: 7, status: "جاهز", total: "AED 12.00" });
    expect(message).toEqual({
      type: "template",
      template: {
        name: "ordr_order_status",
        language: { code: "ar" },
        components: [{ type: "body", parameters: [{ type: "text", text: "7" }, { type: "text", text: "جاهز" }, { type: "text", text: "AED 12.00" }] }],
      },
    });
  });

  it("uses a template the WhatsApp account already has instead of sending it again", async () => {
    const { service, api, tenantId, wabaId } = setup();
    // Another business on the same account sent this one in earlier.
    await api.createTemplate(wabaId, "tok", { name: "ordr_order_status", language: "en", category: "UTILITY", body: "x", examples: [] });
    const sent = await service.submitDefaults(tenantId, ["en"]);
    expect(api.created.filter((c) => c.definition.name === "ordr_order_status")).toHaveLength(1);
    expect(sent.find((t) => t.name === "ordr_order_status")).toMatchObject({ status: "approved", metaId: "fake_1" });
    expect(api.created).toHaveLength(6);
  });

  it("gives the team invitation Yes and No buttons, and a tap carries the answer", async () => {
    const { service, api, tenantId } = setup("events");
    const { templates, error } = await service.ensure(tenantId);
    expect(error).toBeUndefined();
    expect(templates.map((t) => t.name)).toContain("ordr_staff_invite");
    expect(api.created.find((c) => c.definition.name === "ordr_staff_invite" && c.definition.language === "en")!.definition.buttons).toEqual(["Yes, accept", "No, decline"]);
    expect(api.created.find((c) => c.definition.name === "ordr_staff_update")!.definition.buttons).toBeUndefined();

    const invite = (await service.approved(tenantId, "staff_invite", "en"))!;
    const message = service.render(invite, { tenant: "Demo", number: 42, when: "Sun 20 Dec", place: "Marina Hall", times: "18:00 to 23:00", role: "Barista" }, ["staff:yes:a1", "staff:no:a1"]) as { template: { components: Array<Record<string, unknown>> } };
    expect(message.template.components.slice(1)).toEqual([
      { type: "button", sub_type: "quick_reply", index: "0", parameters: [{ type: "payload", payload: "staff:yes:a1" }] },
      { type: "button", sub_type: "quick_reply", index: "1", parameters: [{ type: "payload", payload: "staff:no:a1" }] },
    ]);
  });

  it("sends the templates on its own and follows Meta's review, without anyone pressing a button", async () => {
    const { service, api, repo, tenantId } = setup();
    const at = (minutes: number) => new Date(Date.UTC(2026, 11, 7, 8, minutes));
    api.statusForNew = "PENDING";
    expect(await service.tick(at(0))).toBe(1);
    expect(repo.rows.length).toBeGreaterThan(0);
    expect(repo.rows.every((r) => r.tenantId === tenantId && r.status === "pending")).toBe(true);
    const created = api.created.length;

    // Under review: not asked again every minute.
    expect(await service.tick(at(1))).toBe(0);
    api.statusForNew = "APPROVED";
    expect(await service.tick(at(6))).toBe(1);
    expect(repo.rows.every((r) => r.status === "approved")).toBe(true);
    expect(api.created).toHaveLength(created);

    // Everything approved: nothing left to do.
    expect(await service.tick(at(600))).toBe(0);
  });

  it("sends them for a business whose website chat is older than its WhatsApp number", async () => {
    const { service, repo, tenants } = setup();
    const cafe = await tenants.create({ name: "Cafe", slug: "cafe", blueprintId: "restaurant" });
    await tenants.attachChannel(cafe.id, { provider: "web", phoneNumberId: "web_cafe", wabaId: "", displayPhone: "", accessToken: "" });
    // Website chat only: nothing to send to Meta.
    await service.tick(new Date(Date.UTC(2026, 11, 7, 8, 0)));
    expect(repo.rows.some((r) => r.tenantId === cafe.id)).toBe(false);

    await tenants.attachChannel(cafe.id, { phoneNumberId: "300000000000009", wabaId: "400000000000009", displayPhone: "+971 50 999 9999", accessToken: "tok" });
    expect((await tenants.list()).find((t) => t.tenant.id === cafe.id)!.channel!.provider).toBe("web");
    await service.tick(new Date(Date.UTC(2026, 11, 7, 8, 1)));
    expect(repo.rows.filter((r) => r.tenantId === cafe.id && r.status === "approved").length).toBeGreaterThan(0);
  });

  it("never starts or ends a template with a placeholder, which Meta refuses", () => {
    for (const def of DEFAULT_TEMPLATES) {
      for (const [language, body] of Object.entries(def.bodies)) {
        expect(/^\{\{\d+\}\}|\{\{\d+\}\}$/.test(body.trim()), `${def.name}/${language}`).toBe(false);
        expect(def.parameters.every((_, i) => body.includes(`{{${i + 1}}}`)), `${def.name}/${language} placeholders`).toBe(true);
      }
    }
  });

  it("drops a refusal reason once Meta approves", async () => {
    const { service, api, repo, tenantId } = setup();
    await service.submitDefaults(tenantId, ["en"]);
    await repo.setStatus(repo.rows[0]!.id, "approved", { rejectedReason: "NONE" });
    await service.ensure(tenantId);
    expect(repo.rows[0]).toMatchObject({ status: "approved", rejectedReason: undefined });
    expect(api.created).toHaveLength(6);
  });

  it("says so when the business has no WhatsApp number", async () => {
    const { service } = setup();
    expect(await service.ensure("nobody")).toEqual({ templates: [], error: "no WhatsApp number is connected yet" });
  });
});
