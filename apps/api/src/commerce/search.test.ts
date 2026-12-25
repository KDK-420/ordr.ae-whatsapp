import { getBlueprint } from "@ordr/blueprints";
import type { Category, Offering } from "@ordr/domain";
import { describe, expect, it } from "vitest";
import { InMemoryCatalogRepository, InMemoryEventBus, InMemoryOrderRepository, InMemoryOutboxStore } from "../adapters/memory-catalog";
import { InMemoryCartRepository, InMemoryPaymentIntentRepository, InMemoryWebhookReceiptRepository } from "../adapters/memory-commerce";
import { InMemoryTenantRepository } from "../adapters/memory";
import { seedTenantFromConfig } from "../app.module";
import { loadConfig } from "../config";
import { OrderService } from "../orders/order.service";
import { MockPaymentProvider } from "../payments/payment-provider";
import { CommerceService, searchText, wordForms } from "./commerce.service";

/** A fruit shop laid out like the 420 shop: whole fruit on one shelf, plates and baskets of cut fruit on another. */
function setup(extraFruits = 0) {
  const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", SEED_BLUEPRINT_ID: "grocery", SEED_TENANT_NAME: "Fruit Shop" });
  const seed = seedTenantFromConfig(config);
  const t = seed.tenant.id;
  const categories: Category[] = [
    { id: "fruits", tenantId: t, name: { en: "Fruits", ar: "فواكه" }, sortOrder: 1, isActive: true },
    { id: "plates", tenantId: t, name: { en: "Plates, baskets & cut fruit", ar: "أطباق وسلال ومقطّعات" }, sortOrder: 2, isActive: true },
  ];
  const item = (id: string, categoryId: string, en: string, ar: string, sortOrder: number): Offering => ({ id, tenantId: t, categoryId, type: "product", name: { en, ar }, priceMinor: 1000 * sortOrder, currency: "AED", sortOrder, isActive: true, modifierGroups: [] });
  const offerings: Offering[] = [
    item("dragon", "fruits", "Dragon Fruit", "فاكهة التنين", 1),
    item("passion", "fruits", "Passion Fruit", "باشن فروت", 2),
    item("banana", "fruits", "Bananas, 1 kg", "موز، 1 كغ", 3),
    item("basket8", "plates", "Fruit Basket 8 kg", "سلة فواكه 8 كيلو", 1),
    item("basket10", "plates", "Fruit Basket 10 kg", "سلة فواكه 10 كيلو", 2),
    item("berries", "plates", "Berries & Strawberry Plate Large", "طبق توت وفراولة كبير", 3),
    item("heart", "plates", "Beating Heart Plate Small", "طبق القلب النابض صغير", 4),
    item("mango", "plates", "Mango Plate", "طبق مانجو", 5),
    item("apple", "plates", "Apple Plate", "صحن تفاح", 6),
    // A real fruit shelf is longer than the plates shelf.
    ...Array.from({ length: extraFruits }, (_, i) => item(`fruit${i}`, "fruits", `Fruit No ${i}, 1 kg`, `فاكهة رقم ${i}، 1 كغ`, 10 + i)),
  ];
  const catalog = new InMemoryCatalogRepository(categories, offerings);
  const orders = new InMemoryOrderRepository();
  const orderService = new OrderService(orders, new InMemoryTenantRepository([seed]), { get: getBlueprint }, new InMemoryEventBus(), new InMemoryOutboxStore());
  const commerce = new CommerceService(config, catalog, new InMemoryCartRepository(), orders, new InMemoryPaymentIntentRepository(), new InMemoryWebhookReceiptRepository(), new MockPaymentProvider("secret-secret-secret", "http://localhost:3001"), { get: getBlueprint }, new InMemoryEventBus(), orderService);
  return { commerce, tenantId: t };
}

const ids = (r: { matches: Array<{ offering: { id: string } }> }) => r.matches.map((m) => m.offering.id);

describe("product search", () => {
  it("puts the cut fruit shelf before a fruit that only has one of the words in its name", async () => {
    const { commerce, tenantId } = setup();
    const [r] = await commerce.searchMany(tenantId, ["cut fruits"], { limit: 5, plainFirst: true });
    // Every product on the "cut fruit" shelf carries both words; Dragon Fruit and Passion Fruit carry one.
    expect(ids(r!)).toEqual(["basket8", "basket10", "mango", "apple", "berries"]);
    expect(ids(r!)).not.toContain("dragon");
    // All six on the shelf carry both words: one of them left out by the limit of five. The whole fruits do not count.
    expect(r!.total).toBe(6);
    expect(r!.matches[0]!.categoryName).toEqual({ en: "Plates, baskets & cut fruit", ar: "أطباق وسلال ومقطّعات" });
  });

  it("finds cut fruit in Arabic, with or without the shadda", async () => {
    const { commerce, tenantId } = setup(10);
    const [plain, marked, basket] = await commerce.searchMany(tenantId, ["فواكه مقطعة", "فواكه مقطّعة", "سلة فواكه مقطعة"], { limit: 6 });
    // The Arabic shelf name says "cut" (مقطّعات) but not "fruit": the baskets carry both words, the plates the rarer one,
    // and both come before the whole fruits, which carry only the common one.
    for (const r of [plain!, marked!]) expect(ids(r).sort()).toEqual(["apple", "basket10", "basket8", "berries", "heart", "mango"]);
    expect(ids(basket!).slice(0, 2)).toEqual(["basket8", "basket10"]);
  });

  it("keeps plain searches as they were", async () => {
    const { commerce, tenantId } = setup();
    const [dragon, banana, fruitBasket] = await commerce.searchMany(tenantId, ["dragon fruit", "banana", "fruit basket"], { limit: 5, plainFirst: true });
    expect(ids(dragon!)[0]).toBe("dragon");
    expect(ids(banana!)).toEqual(["banana"]);
    expect(banana!.total).toBe(1);
    expect(ids(fruitBasket!).slice(0, 2)).toEqual(["basket8", "basket10"]);
  });

  it("compares Arabic without marks and with one spelling of alef, ya and ta marbuta", () => {
    expect(searchText("أطباق وسلال ومقطّعات")).toBe("اطباق وسلال ومقطعات");
    expect(searchText("سلة مُشكّلة إلى")).toBe("سله مشكله الي");
    expect(wordForms("مقطعة")).toEqual(expect.arrayContaining(["مقطعة", "مقطعه", "مقطع"]));
    expect(wordForms("الفواكه")).toEqual(expect.arrayContaining(["فواكه"]));
    // Short words keep their ending: "سلة" is not cut to two letters.
    expect(wordForms("سلة")).toEqual(["سلة", "سله"]);
    // English is untouched.
    expect(wordForms("tomatoes")).toEqual(expect.arrayContaining(["tomatoes", "tomatoe", "tomato"]));
  });
});
