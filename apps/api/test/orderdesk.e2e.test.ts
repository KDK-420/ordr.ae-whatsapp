import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemoryTenantRepository } from "../src/adapters/memory";
import { InMemoryDeskRepository } from "../src/adapters/memory-desk";
import { AppModule, seedTenantFromConfig } from "../src/app.module";
import { loadConfig } from "../src/config";
import type { OrderReader, ReadInput, ReadResult } from "../src/orderdesk/reader";
import { readByRules } from "../src/orderdesk/reader";
import { workbook } from "./helpers/xlsx";

const EMAIL = "owner@distributor.test";
const PASSWORD = "very-secret-password";
const TENANT = "tenant_seed";
const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64");

const LIST = ["Item Code,Description,Pack Size,UOM,Arabic name", "W-500,Drinking Water,24 x 500 ml,Carton,ماء صغير", "W-1500,Drinking Water,12 x 1.5 L,Carton,ماء كبير", "R-20,Basmati Rice,20 kg,Bag,أرز بسمتي", "S-50,White Sugar,50 kg,Bag,سكر", "O-5,Sunflower Oil,4 x 5 L,Carton,زيت", ",No code here,,,", "R-20,Basmati Rice again,20 kg,Bag,"].join("\r\n");

/** Stands in for the assistant: reads text by the rules, and "reads" a PDF as a fixed order. */
class FakeReader implements OrderReader {
  readonly smart = true;
  inputs: ReadInput[] = [];
  async read(input: ReadInput): Promise<ReadResult> {
    this.inputs.push(input);
    if (input.source === "pdf") return { ...readByRules({ ...input, source: "text", text: "5 bags basmati rice\n3 ctn water 500ml" }), reader: "assistant", customer: "Al Noor Restaurant", notice: null };
    return { ...readByRules(input), reader: "assistant", notice: null };
  }
}

function setup(blueprint = "distributor") {
  const state = {} as { app: INestApplication; repo: InMemoryDeskRepository; reader: FakeReader; auth: { authorization: string } };
  const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_PHONE_NUMBER_ID: "200000000000000", SEED_BLUEPRINT_ID: blueprint, SEED_TENANT_NAME: "Gulf Supplies", SEED_TENANT_SLUG: "gulf", SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: PASSWORD, SEED_ADMIN_NAME: "Layla Owner", AUTH_SECRET: "test-auth-secret-0123456789" });
  beforeEach(async () => {
    state.repo = new InMemoryDeskRepository();
    state.reader = new FakeReader();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.register({ config, overrides: { desk: state.repo, orderReader: state.reader, tenants: new InMemoryTenantRepository([seedTenantFromConfig(config)]) } })] }).compile();
    state.app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await state.app.init();
    const token = (await request(state.app.getHttpServer()).post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200)).body.token as string;
    state.auth = { authorization: `Bearer ${token}` };
  });
  afterEach(async () => {
    await state.app.close();
  });
  const http = () => request(state.app.getHttpServer());
  return {
    state,
    get: (path: string) => http().get(path).set(state.auth),
    post: (path: string, body: unknown = {}) => http().post(path).set(state.auth).send(body as object),
    patch: (path: string, body: unknown = {}) => http().patch(path).set(state.auth).send(body as object),
    del: (path: string) => http().delete(path).set(state.auth),
    anonymous: http,
  };
}

describe("order desk for a distributor", () => {
  const t = setup();
  const importList = () => t.post("/merchant/desk/products/import", { filename: "products.csv", data: b64(LIST) }).expect(200);

  it("is part of the distributor business type, with its own page set", async () => {
    const me = (await t.get("/merchant/me").expect(200)).body;
    expect(me.tenant).toMatchObject({ blueprintId: "distributor", modules: ["orderdesk"] });
    await t.anonymous().get("/merchant/desk/overview").expect(401);
    expect((await t.get("/merchant/desk/overview").expect(200)).body).toMatchObject({ products: 0, assistant: true, orders: [] });
  });

  it("finds the columns of a product list, says what an import would do, then does it", async () => {
    const preview = (await t.post("/merchant/desk/products/import", { filename: "products.csv", data: b64(LIST), dryRun: true }).expect(200)).body;
    expect(preview).toMatchObject({ dryRun: true, columns: ["Item Code", "Description", "Pack Size", "UOM", "Arabic name"], mapping: { code: 0, name: 1, pack: 2, unit: 3, keywords: 4 }, rows: 7, created: 5, updated: 0 });
    expect(preview.skipped).toEqual([{ row: 7, reason: "no product code" }, { row: 8, reason: "the code R-20 is already on an earlier row" }]);
    expect(preview.sample[0]).toEqual({ code: "W-500", name: "Drinking Water", pack: "24 x 500 ml", unit: "Carton", keywords: "ماء صغير" });
    expect((await t.get("/merchant/desk/products").expect(200)).body.total).toBe(0);

    expect((await importList()).body).toMatchObject({ dryRun: false, created: 5, updated: 0 });
    // The same file again adds nothing: known codes are updated.
    expect((await importList()).body).toMatchObject({ created: 0, updated: 5 });
    const list = (await t.get("/merchant/desk/products?q=rice").expect(200)).body;
    expect(list).toMatchObject({ total: 1, products: [{ code: "R-20", name: "Basmati Rice", pack: "20 kg", unit: "Bag" }] });
    expect((await t.get(`/merchant/desk/products/search?q=${encodeURIComponent("أرز")}`).expect(200)).body.products[0].code).toBe("R-20");
  });

  it("imports an Excel list with the columns chosen by hand", async () => {
    const file = workbook([["Ref", "Product", "Size"], ["X1", "Tile Adhesive", "20 kg"], ["X2", "Wall Putty", "20 kg"]]);
    const preview = (await t.post("/merchant/desk/products/import", { filename: "list.xlsx", data: b64(file), dryRun: true }).expect(200)).body;
    expect(preview.mapping).toMatchObject({ code: 0, name: 1, pack: 2, unit: -1 });
    const done = (await t.post("/merchant/desk/products/import", { filename: "list.xlsx", data: b64(file), mapping: { code: 0, name: 1, pack: -1 } }).expect(200)).body;
    expect(done).toMatchObject({ created: 2 });
    expect((await t.get("/merchant/desk/products").expect(200)).body.products[0]).toMatchObject({ code: "X1", pack: null });
    await t.post("/merchant/desk/products/import", { filename: "old.xls", data: b64(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0])) }).expect(400);
  });

  it("reads a pasted order into a draft, keeps the original, and records what a person decides", async () => {
    await t.post("/merchant/desk/orders", { source: "text", text: "5 bags rice" }).expect(409);
    await importList();
    const text = "Good morning\n10 ctn water 500ml\n5 bags basmati rice\n2 ctn water\n100 kg sugar\n3 ctn oil";
    const created = (await t.post("/merchant/desk/orders", { source: "text", text, customer: "Corner Café" }).expect(201)).body;
    const order = created.order;
    expect(order).toMatchObject({ number: 1, customer: "Corner Café", source: "text", text, reader: "assistant", status: "draft", waiting: 5, createdByName: "Layla Owner", hasFile: false });
    expect(order.tenantId).toBeUndefined();
    const [water, rice, anyWater, sugar, oil] = order.lines;
    expect(water).toMatchObject({ asWritten: "10 ctn water 500ml", draft: { product: { code: "W-500" }, quantity: 10, unit: "carton" }, confidence: "high", flags: [], review: "pending" });
    expect(anyWater).toMatchObject({ confidence: "low", flags: ["product"] });
    expect(anyWater.alternatives.length).toBe(1);
    expect(sugar).toMatchObject({ draft: { product: { code: "S-50" }, quantity: 2, unit: "bag" }, confidence: "medium" });

    // Finishing is refused while lines wait.
    expect((await t.post(`/merchant/desk/orders/${order.id}/finish`).expect(409)).body.message).toContain("5 lines are still waiting");
    // Everything without a flag is right, except the oil: the customer wanted 4.
    let now = (await t.post(`/merchant/desk/orders/${order.id}/confirm-unflagged`).expect(200)).body.order;
    expect(now.lines.map((l: { review: string }) => l.review)).toEqual(["confirmed", "confirmed", "pending", "confirmed", "confirmed"]);
    await t.patch(`/merchant/desk/orders/${order.id}/lines/${oil.id}`, { action: "change", quantity: 4 }).expect(200);
    // The flagged water was the large bottle.
    const other = anyWater.alternatives[0];
    expect([anyWater.draft.product.code, other.code].sort()).toEqual(["W-1500", "W-500"]);
    now = (await t.patch(`/merchant/desk/orders/${order.id}/lines/${anyWater.id}`, { action: "change", productId: other.id }).expect(200)).body.order;
    expect(now.lines[2]).toMatchObject({ review: "changed", final: { product: { code: other.code }, quantity: 2, unit: "carton" }, outcome: { kind: "flagged", result: "fixed" } });
    expect(now.lines[4]).toMatchObject({ review: "changed", final: { quantity: 4 }, outcome: { kind: "matched", result: "wrong", wrong: ["quantity"] } });
    // The reader also missed a line the customer mentioned on the phone.
    now = (await t.post(`/merchant/desk/orders/${order.id}/lines`, { productId: rice.draft.product.id, quantity: 1, asWritten: "one more rice" }).expect(201)).body.order;
    expect(now.lines[5]).toMatchObject({ origin: "reviewer", final: { product: { code: "R-20" }, quantity: 1, unit: "bag" }, outcome: { kind: "missed" } });
    await t.patch(`/merchant/desk/orders/${order.id}/lines/${water.id}`, { action: "change", productId: "nope" }).expect(400);

    const done = (await t.post(`/merchant/desk/orders/${order.id}/finish`).expect(200)).body.order;
    expect(done).toMatchObject({ status: "reviewed", reviewedByName: "Layla Owner", waiting: 0 });
    expect(done.tally).toMatchObject({ lines: 5, matched: 4, flagged: 1, reviewed: 5, correct: 3, wrong: 1, missed: 1, flaggedFixed: 1, accuracy: 0.75 });
    // A finished check does not change until it is reopened.
    await t.patch(`/merchant/desk/orders/${order.id}/lines/${water.id}`, { action: "remove" }).expect(409);
    await t.post(`/merchant/desk/orders/${order.id}/reopen`).expect(200);
    await t.patch(`/merchant/desk/orders/${order.id}/lines/${water.id}`, { action: "reset" }).expect(200);

    const report = (await t.get("/merchant/desk/report").expect(200)).body;
    expect(report.total).toMatchObject({ orders: 1, lines: 5, matched: 4, flagged: 1, reviewed: 4, correct: 2, wrong: 1, missed: 1 });
    expect(report.wrongKinds).toEqual({ product: 0, quantity: 1, unit: 0, notOrdered: 0 });
    expect(report.bySource).toHaveLength(1);
    expect(report.byConfidence.find((c: { confidence: string }) => c.confidence === "low")).toMatchObject({ lines: 1, flagged: 1 });

    const csv = await t.get("/merchant/desk/report/export").expect(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.text).toContain("Order,Customer,Received as");
    expect(csv.text).toContain("3 ctn oil,O-5,Sunflower Oil,3,carton,high,,,O-5,Sunflower Oil,4,carton,\"Matched, wrong\",quantity");
    expect(csv.text).toContain("Missed by the reader");
  });

  it("reads an Excel order by its columns and a PDF through the assistant, and serves the original PDF only to the company", async () => {
    await importList();
    const sheet = workbook([["PO 5521", null, null], ["Code", "Item", "Qty"], ["R-20", "Basmati rice 20kg", 12], [null, "Sugar", 3], [null, "Total", 15]]);
    const excel = (await t.post("/merchant/desk/orders", { source: "excel", filename: "po-5521.xlsx", data: b64(sheet) }).expect(201)).body.order;
    expect(excel).toMatchObject({ source: "excel", filename: "po-5521.xlsx", cells: [["PO 5521", "", ""], ["Code", "Item", "Qty"], ["R-20", "Basmati rice 20kg", "12"], ["", "Sugar", "3"], ["", "Total", "15"]] });
    expect(excel.lines.map((l: { draft: { product: { code: string } | null; quantity: number } }) => [l.draft.product?.code, l.draft.quantity])).toEqual([["R-20", 12], ["S-50", 3]]);

    const pdfBytes = Buffer.from("%PDF-1.4\n% a test file\n");
    const pdf = (await t.post("/merchant/desk/orders", { source: "pdf", filename: "order.pdf", data: b64(pdfBytes) }).expect(201)).body.order;
    expect(pdf).toMatchObject({ number: 2, source: "pdf", customer: "Al Noor Restaurant", hasFile: true, text: null });
    expect(t.state.reader.inputs.at(-1)!.pdf!.equals(pdfBytes)).toBe(true);
    const file = await t.get(`/merchant/desk/orders/${pdf.id}/file`).expect(200);
    expect(file.headers["content-type"]).toBe("application/pdf");
    expect(file.headers["x-content-type-options"]).toBe("nosniff");
    await t.anonymous().get(`/merchant/desk/orders/${pdf.id}/file`).expect(401);
    await t.get(`/merchant/desk/orders/${excel.id}/file`).expect(404);
    await t.post("/merchant/desk/orders", { source: "pdf", filename: "x.pdf", data: b64("not a pdf at all") }).expect(400);

    // Another company never sees it, by any id.
    expect(await t.state.repo.findOrder("tenant_other", pdf.id)).toBeNull();
    expect(await t.state.repo.listOrders("tenant_other")).toEqual([]);
    expect((await t.state.repo.listOrders(TENANT)).map((o) => o.text)).toEqual([null, null]);

    await t.del(`/merchant/desk/orders/${pdf.id}`).expect(200);
    expect(t.state.repo.files).toHaveLength(0);
    await t.get(`/merchant/desk/orders/${pdf.id}`).expect(404);
  });

  it("refuses an order with nothing in it, and loads the sample list on request", async () => {
    expect((await t.post("/merchant/desk/products/sample").expect(200)).body.created).toBeGreaterThan(100);
    expect((await t.post("/merchant/desk/orders", { source: "text", text: "Good morning, how are you today?" }).expect(400)).body.message).toContain("No order lines");
    const overview = (await t.get("/merchant/desk/overview").expect(200)).body;
    expect(overview.samples.length).toBe(3);
    expect((await t.del("/merchant/desk/products").expect(200)).body.removed).toBeGreaterThan(100);
  });
});

describe("order desk on another business type", () => {
  const t = setup("restaurant");
  it("is refused", async () => {
    await t.get("/merchant/desk/overview").expect(403);
    await t.post("/merchant/desk/orders", { source: "text", text: "5 bags rice" }).expect(403);
  });
});
