import type { Category, Offering } from "@ordr/domain";
import type { SalesSeed } from "../adapters/memory-sales";
import type { SalesMember, SalesRole } from "../sales/types";

export interface SalesDemo {
  categories: Category[];
  offerings: Offering[];
  /** The example team. Their numbers are demo numbers, so no message ever leaves the platform. */
  seed: SalesSeed & { members: SalesMember[] };
  /** The letterhead and terms printed on a quotation. */
  settings: Record<string, unknown>;
  /** Made-up customers, enquiries and quotations for a demo, so the screens are not empty. Never loaded for a real company. */
  sample: SalesSample;
}

export interface SalesSampleQuotation {
  lines: Array<{ productId: string; quantity: number; discountPercent?: number }>;
  /** How far it got: left as a draft, waiting for the manager, approved, sent to the customer, won or lost. */
  state: "draft" | "waiting" | "approved" | "sent" | "won" | "lost";
  lostReason?: string;
}

export interface SalesSample {
  leads: Array<{
    /** Demo id of the team member who brought it. */
    by: string;
    company: string;
    website?: string;
    trn?: string;
    city: string;
    industry: string;
    source: string;
    contact: { name: string; title: string; phone: string; email?: string };
    enquiry?: { title: string; project?: string; location?: string; details?: string; valueMinor?: number; followUpInDays?: number; followUpNote?: string; stage?: string; priority?: "low" | "normal" | "high" };
    note?: string;
    quotation?: SalesSampleQuotation;
  }>;
}

/**
 * Demo building materials supplier: a price list of bagged dry mix products with a unit, a code
 * and a lowest price each, a sales team of three agents, a manager and a coordinator, and a
 * month of made-up leads. Ids are stable so tests can use them.
 */
export function demoSales(tenantId: string): SalesDemo {
  const categories: Category[] = [
    { id: "cat_adhesives", tenantId, name: { en: "Tile adhesives and grouts", ar: "لواصق وترويب البلاط" }, sortOrder: 1, isActive: true },
    { id: "cat_plasters", tenantId, name: { en: "Plasters and renders", ar: "اللياسة" }, sortOrder: 2, isActive: true },
    { id: "cat_mortars", tenantId, name: { en: "Mortars and screeds", ar: "المونة والأرضيات" }, sortOrder: 3, isActive: true },
    { id: "cat_waterproofing", tenantId, name: { en: "Waterproofing and repair", ar: "العزل والترميم" }, sortOrder: 4, isActive: true },
  ];

  const product = (id: string, categoryId: string, code: string, en: string, ar: string, unit: string, priceMinor: number, minPriceMinor: number, sortOrder: number): Offering => ({
    id,
    tenantId,
    categoryId,
    type: "product",
    name: { en, ar },
    priceMinor,
    currency: "AED",
    sortOrder,
    isActive: true,
    modifierGroups: [],
    code,
    unit,
    minPriceMinor,
  });

  const offerings: Offering[] = [
    product("prd_ta100", "cat_adhesives", "TA-100", "Tile adhesive standard C1", "لاصق بلاط عادي C1", "25 kg bag", 1400, 1250, 1),
    product("prd_ta200", "cat_adhesives", "TA-200", "Tile adhesive flexible C2TE", "لاصق بلاط مرن C2TE", "25 kg bag", 2600, 2300, 2),
    product("prd_ta300", "cat_adhesives", "TA-300", "Large format tile adhesive C2TES1", "لاصق بلاط للمقاسات الكبيرة", "25 kg bag", 3800, 3400, 3),
    product("prd_tg10", "cat_adhesives", "TG-10", "Tile grout, sanded", "ترويب بلاط", "5 kg bag", 1800, 1550, 4),
    product("prd_pl50", "cat_plasters", "PL-50", "Cement plaster, internal", "لياسة إسمنتية داخلية", "50 kg bag", 1250, 1100, 5),
    product("prd_pl60", "cat_plasters", "PL-60", "Cement plaster, external", "لياسة إسمنتية خارجية", "50 kg bag", 1450, 1280, 6),
    product("prd_sk20", "cat_plasters", "SK-20", "Skim coat, white", "معجون تنعيم أبيض", "20 kg bag", 2200, 1950, 7),
    product("prd_bm40", "cat_mortars", "BM-40", "Block jointing mortar", "مونة بناء الطابوق", "50 kg bag", 1100, 980, 8),
    product("prd_tb25", "cat_mortars", "TB-25", "Thin bed AAC block adhesive", "لاصق طابوق خفيف", "25 kg bag", 1600, 1420, 9),
    product("prd_fs50", "cat_mortars", "FS-50", "Floor screed", "خلطة أرضيات", "50 kg bag", 1350, 1200, 10),
    product("prd_sl25", "cat_mortars", "SL-25", "Self levelling compound", "خلطة تسوية ذاتية", "25 kg bag", 4200, 3700, 11),
    product("prd_wp20", "cat_waterproofing", "WP-20", "Cementitious waterproofing, two part", "عزل إسمنتي مكون من جزئين", "20 kg kit", 9500, 8400, 12),
    product("prd_rm25", "cat_waterproofing", "RM-25", "Concrete repair mortar", "مونة ترميم الخرسانة", "25 kg bag", 5200, 4600, 13),
    product("prd_ng25", "cat_waterproofing", "NG-25", "Non shrink grout", "جراوت غير منكمش", "25 kg bag", 3900, 3450, 14),
  ];

  const person = (n: number, name: string, role: SalesRole, discountLimitPercent: number | null = null): SalesMember => ({ id: `sm_${n}`, tenantId, name, phone: `00055502${String(n).padStart(2, "0")}`, role, discountLimitPercent, isActive: true, createdAt: new Date(0).toISOString() });
  const members: SalesMember[] = [
    person(1, "Faisal Rahman", "manager"),
    person(2, "Arun Nair", "agent"),
    person(3, "Omar Haddad", "agent"),
    person(4, "Bilal Sheikh", "agent", 3),
    person(5, "Mariam Yousef", "coordinator"),
  ];

  const settings: Record<string, unknown> = {
    sales: { quotation: { paymentTerms: "50% advance, balance before delivery", deliveryTerms: "Delivered to site within 3 working days of the confirmed order. Minimum order 100 bags.", notes: "Prices are per bag and exclude VAT. Pallets remain the property of the supplier." } },
  };

  const sample: SalesSample = {
    leads: [
      { by: "sm_2", company: "Al Noor Contracting LLC", website: "alnoorcontracting.example", trn: "100234567800003", city: "Dubai", industry: "Main contractor", source: "Site visit", contact: { name: "Rashid Al Marri", title: "Procurement Manager", phone: "0005557101", email: "rashid@alnoorcontracting.example" }, enquiry: { title: "Tile adhesive for 12 villas", project: "Al Furjan villas phase 2", location: "Al Furjan, Dubai", details: "About 2,400 bags of C2TE over three months. Wants a site demo first.", valueMinor: 6_240_000, followUpInDays: 1, followUpNote: "Call after the site demo", stage: "Negotiation", priority: "high" }, note: "Met on site. They buy from a competitor today and complain about late deliveries.", quotation: { lines: [{ productId: "prd_ta200", quantity: 2400, discountPercent: 8 }, { productId: "prd_tg10", quantity: 300 }], state: "waiting" } },
      { by: "sm_2", company: "Gulf Horizon Interiors", website: "gulfhorizon.example", city: "Dubai", industry: "Fit-out", source: "Visiting card", contact: { name: "Priya Menon", title: "Project Engineer", phone: "0005557102", email: "priya@gulfhorizon.example" }, enquiry: { title: "Self levelling for office fit-out", project: "Business Bay tower, floors 14 to 16", location: "Business Bay, Dubai", details: "1,800 m2 at 5 mm. Needs data sheet and method statement.", valueMinor: 1_890_000, followUpInDays: 0, followUpNote: "Send the data sheet", stage: "Quoted" }, quotation: { lines: [{ productId: "prd_sl25", quantity: 450, discountPercent: 3 }], state: "sent" } },
      { by: "sm_3", company: "Bin Saeed Building Materials Trading", city: "Sharjah", industry: "Trader", source: "Referral", contact: { name: "Saeed Bin Saeed", title: "Owner", phone: "0005557103" }, enquiry: { title: "Monthly stock of plaster and block mortar", location: "Industrial Area 6, Sharjah", details: "Wants a dealer price and 30 days credit.", valueMinor: 3_300_000, followUpInDays: 2, followUpNote: "Take the credit form", stage: "Qualified" }, quotation: { lines: [{ productId: "prd_pl50", quantity: 1500, discountPercent: 4 }, { productId: "prd_bm40", quantity: 1200, discountPercent: 4 }], state: "approved" } },
      { by: "sm_3", company: "Emirates Stone and Tile", website: "emiratesstone.example", city: "Abu Dhabi", industry: "Tile contractor", source: "Exhibition", contact: { name: "Hassan Jaber", title: "Operations Manager", phone: "0005557104", email: "hassan@emiratesstone.example" }, enquiry: { title: "Large format adhesive for mall flooring", project: "Reem Mall extension", location: "Al Reem Island, Abu Dhabi", details: "120 x 120 porcelain, 6,000 m2.", valueMinor: 4_560_000, followUpInDays: -2, followUpNote: "Ask about the sample result", stage: "Quoted", priority: "high" }, quotation: { lines: [{ productId: "prd_ta300", quantity: 1200 }], state: "sent" } },
      { by: "sm_4", company: "Skyline Waterproofing Works", city: "Ajman", industry: "Specialist contractor", source: "Phone call", contact: { name: "Imran Qureshi", title: "Site Supervisor", phone: "0005557105" }, enquiry: { title: "Waterproofing for roof and wet areas", project: "School building, Al Jurf", location: "Al Jurf, Ajman", details: "400 kits and repair mortar for the parapets.", valueMinor: 4_320_000, followUpInDays: 4, stage: "New" }, quotation: { lines: [{ productId: "prd_wp20", quantity: 400, discountPercent: 2 }, { productId: "prd_rm25", quantity: 100 }], state: "draft" } },
      { by: "sm_4", company: "Desert Rose Villas Development", website: "desertrosevillas.example", city: "Ras Al Khaimah", industry: "Developer", source: "Site visit", contact: { name: "Lina Farouk", title: "Purchasing Officer", phone: "0005557106", email: "lina@desertrosevillas.example" }, enquiry: { title: "Plaster and skim coat for 40 townhouses", project: "Desert Rose phase 1", location: "Al Hamra, Ras Al Khaimah", valueMinor: 5_150_000, followUpInDays: 6, stage: "Qualified" } },
      { by: "sm_2", company: "Marina Bay Contracting", city: "Dubai", industry: "Main contractor", source: "Referral", contact: { name: "George Thomas", title: "Quantity Surveyor", phone: "0005557107", email: "george@marinabaycontracting.example" }, enquiry: { title: "Floor screed for warehouse", project: "JAFZA warehouse W14", location: "Jebel Ali, Dubai", valueMinor: 2_700_000, stage: "Quoted" }, quotation: { lines: [{ productId: "prd_fs50", quantity: 2000 }], state: "won" } },
      { by: "sm_3", company: "Oasis Fit Out and Joinery", city: "Dubai", industry: "Fit-out", source: "Visiting card", contact: { name: "Tariq Mansour", title: "Managing Partner", phone: "0005557108" }, enquiry: { title: "Skim coat for hotel rooms", project: "Hotel refurbishment, Deira", location: "Deira, Dubai", valueMinor: 990_000, stage: "Quoted" }, quotation: { lines: [{ productId: "prd_sk20", quantity: 450 }], state: "lost", lostReason: "Price" } },
      { by: "sm_4", company: "Northern Emirates Blocks Factory", city: "Umm Al Quwain", industry: "Manufacturer", source: "Phone call", contact: { name: "Yousef Al Ali", title: "Factory Manager", phone: "0005557109" }, note: "Asked for a visit next month. No enquiry yet." },
    ],
  };

  return { categories, offerings, seed: { members }, settings, sample };
}
