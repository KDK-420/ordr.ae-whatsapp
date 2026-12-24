import type { Offering, Tenant } from "@ordr/domain";
import { localized } from "@ordr/domain";
import { counterUnit } from "./counter.i18n";
import { DEFAULT_LABEL_SETTINGS, LabelCatalogue, type LabelProduct, type LabelSettings } from "./label";
import { DEFAULT_RECEIPT_SETTINGS, type ReceiptSettings } from "./receipt";
import type { SaleProduct } from "./sale";

/**
 * One reading of the tenant's catalogue, shaped for each of the counter's three jobs: the grid the
 * screen draws, the label reader, and the sale. All three must agree on what a product's id and
 * price are, so they are built together and from the same rows.
 */
export class CounterCatalogue {
  /** Keyed the way the screen keys a product: its own code if it has one, else its row id. */
  private readonly byKey = new Map<string, SaleProduct>();
  readonly labels: LabelCatalogue;

  constructor(offerings: Offering[], tenant: Tenant) {
    const fallback = tenant.defaultLanguage;
    const labelProducts: LabelProduct[] = [];
    for (const o of offerings) {
      const key = o.code ?? o.id;
      const unit = counterUnit(o.unit, o.soldBy);
      const price = counterPrice(o);
      this.byKey.set(key, {
        id: key,
        nameEn: localized(o.name, "en", fallback),
        nameAr: localized(o.name, "ar", fallback),
        unit,
        price,
      });
      labelProducts.push({ id: key, plu: o.plu ?? undefined, sku: o.sku ?? undefined, unit, price, shown: o.isActive });
    }
    this.labels = new LabelCatalogue(labelProducts);
  }

  /** The product a basket line names, or undefined when the id is not one. */
  product(id: string): SaleProduct | undefined {
    return this.byKey.get(id);
  }
}

/** The counter price in AED: the shop price when it is set and above zero, else the ordinary one. */
export function counterPrice(o: Offering): number | null {
  const shop = o.shopPriceMinor;
  const minor = typeof shop === "number" && shop > 0 ? shop : o.priceMinor;
  if (typeof minor !== "number" || minor <= 0) return null;
  return Math.round(minor) / 100;
}

/** Whatever the tenant has saved under `settings.counter`, with nothing assumed about its shape. */
const counterSettings = (tenant: Tenant): Record<string, unknown> => {
  const s = tenant.settings as { counter?: unknown } | null | undefined;
  return s?.counter !== null && typeof s?.counter === "object" ? (s.counter as Record<string, unknown>) : {};
};

const text = (v: unknown, fallback: string): string => (typeof v === "string" ? v : fallback);
const num = (v: unknown, fallback: number): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/** Where the numbers sit on this tenant's scale labels. Unset, the shop's own layout is assumed. */
export function labelSettings(tenant: Tenant): LabelSettings {
  const c = counterSettings(tenant).label;
  const l = c !== null && typeof c === "object" ? (c as Record<string, unknown>) : {};
  const pieces = Array.isArray(l.scalePieces) ? l.scalePieces.filter((n): n is number => typeof n === "number") : DEFAULT_LABEL_SETTINGS.scalePieces;
  return {
    prefix: text(l.prefix, DEFAULT_LABEL_SETTINGS.prefix),
    pluStart: num(l.pluStart, DEFAULT_LABEL_SETTINGS.pluStart),
    pluLen: num(l.pluLen, DEFAULT_LABEL_SETTINGS.pluLen),
    valStart: num(l.valStart, DEFAULT_LABEL_SETTINGS.valStart),
    valLen: num(l.valLen, DEFAULT_LABEL_SETTINGS.valLen),
    valKind: l.valKind === "weight" ? "weight" : "price",
    scalePieces: pieces,
    zeroScaleFallback: typeof l.zeroScaleFallback === "number" ? l.zeroScaleFallback : undefined,
  };
}

/**
 * What the invoice says. A tenant that is registered for VAT sets its rate and its number here and
 * the slip shows the tax inside the total; one that is not leaves them out, and the slip says the
 * price is final. Nothing is assumed about either: the default is no VAT.
 */
export function receiptSettings(tenant: Tenant): ReceiptSettings {
  const c = counterSettings(tenant).receipt;
  const r = c !== null && typeof c === "object" ? (c as Record<string, unknown>) : {};
  const vat = num(r.vatPercent, 0);
  const registered = vat > 0;
  return {
    shopEn: text(r.shopEn, tenant.name),
    shopAr: text(r.shopAr, ""),
    address: text(r.address, ""),
    phone: text(r.phone, ""),
    trn: text(r.trn, ""),
    // A registered tenant's invoice is a tax invoice; every other one is simply an invoice.
    titleEn: text(r.titleEn, registered ? "Tax Invoice" : DEFAULT_RECEIPT_SETTINGS.titleEn),
    titleAr: text(r.titleAr, registered ? "فاتورة ضريبية" : DEFAULT_RECEIPT_SETTINGS.titleAr),
    vatPercent: vat >= 0 && vat < 100 ? vat : 0,
    footer: text(r.footer, ""),
    logoUrl: text(r.logoUrl, ""),
    timezone: tenant.timezone,
  };
}
