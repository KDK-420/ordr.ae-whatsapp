import type { Category, Offering } from "@ordr/domain";
import { asasCatalog } from "./catalog-asas";

/** What a grocery demo sets on the business besides its catalog: delivery terms and the facts the assistant shares. */
export interface GroceryDemo {
  categories: Category[];
  offerings: Offering[];
  settings: Record<string, unknown>;
}

type Row = [name: string, ar: string, priceMinor: number];

/** A small made-up shop: enough everyday items to try a shopping list on. */
const EXAMPLE: Array<{ name: string; ar: string; items: Row[] }> = [
  {
    name: "Fruit and vegetables",
    ar: "فواكه وخضروات",
    items: [
      ["Bananas, 1 kg", "موز، ١ كغ", 650],
      ["Red apples, 1 kg", "تفاح أحمر، ١ كغ", 850],
      ["Oranges, 1 kg", "برتقال، ١ كغ", 700],
      ["Tomatoes, 1 kg", "طماطم، ١ كغ", 550],
      ["Cucumbers, 500 g", "خيار، ٥٠٠ غ", 350],
      ["Onions, 1 kg", "بصل، ١ كغ", 300],
      ["Potatoes, 1 kg", "بطاطس، ١ كغ", 400],
      ["Lemons, 500 g", "ليمون، ٥٠٠ غ", 450],
      ["Fresh coriander, bunch", "كزبرة طازجة، حزمة", 150],
    ],
  },
  {
    name: "Dairy and eggs",
    ar: "ألبان وبيض",
    items: [
      ["Fresh milk full fat, 1 litre", "حليب طازج كامل الدسم، ١ لتر", 700],
      ["Fresh milk full fat, 2 litres", "حليب طازج كامل الدسم، ٢ لتر", 1250],
      ["Laban, 1 litre", "لبن، ١ لتر", 650],
      ["Plain yoghurt, 1 kg", "زبادي، ١ كغ", 775],
      ["White eggs medium, 30 pieces", "بيض أبيض وسط، ٣٠ حبة", 2100],
      ["White eggs large, 6 pieces", "بيض أبيض كبير، ٦ حبات", 650],
      ["Butter unsalted, 200 g", "زبدة غير مملحة، ٢٠٠ غ", 1150],
      ["Cheddar cheese slices, 200 g", "شرائح جبن شيدر، ٢٠٠ غ", 1250],
    ],
  },
  {
    name: "Bakery",
    ar: "مخبوزات",
    items: [
      ["White sliced bread, 600 g", "خبز أبيض شرائح، ٦٠٠ غ", 575],
      ["Brown sliced bread, 600 g", "خبز أسمر شرائح، ٦٠٠ غ", 625],
      ["Arabic bread, pack of 6", "خبز عربي، ٦ أرغفة", 300],
      ["Butter croissants, 4 pieces", "كرواسون بالزبدة، ٤ قطع", 900],
    ],
  },
  {
    name: "Pantry",
    ar: "مواد غذائية",
    items: [
      ["Basmati rice, 5 kg", "أرز بسمتي، ٥ كغ", 3950],
      ["Basmati rice, 1 kg", "أرز بسمتي، ١ كغ", 950],
      ["Sunflower oil, 1.5 litres", "زيت دوار الشمس، ١٫٥ لتر", 1750],
      ["White sugar, 2 kg", "سكر أبيض، ٢ كغ", 800],
      ["All purpose flour, 2 kg", "طحين متعدد الاستعمالات، ٢ كغ", 750],
      ["Table salt, 1 kg", "ملح طعام، ١ كغ", 200],
      ["Red lentils, 1 kg", "عدس أحمر، ١ كغ", 900],
      ["Tomato paste, 400 g", "معجون طماطم، ٤٠٠ غ", 450],
      ["Instant noodles chicken, pack of 5", "نودلز سريعة بالدجاج، ٥ عبوات", 600],
    ],
  },
  {
    name: "Drinks",
    ar: "مشروبات",
    items: [
      ["Drinking water, 1.5 litres x 6", "مياه شرب، ١٫٥ لتر × ٦", 900],
      ["Drinking water, 5 gallon bottle", "مياه شرب، عبوة ٥ جالون", 1000],
      ["Orange juice, 1 litre", "عصير برتقال، ١ لتر", 850],
      ["Black tea, 100 tea bags", "شاي أسود، ١٠٠ كيس", 1750],
      ["Instant coffee, 200 g", "قهوة سريعة التحضير، ٢٠٠ غ", 3250],
      ["Cola, 330 ml x 6", "كولا، ٣٣٠ مل × ٦", 1200],
    ],
  },
  {
    name: "Household",
    ar: "مستلزمات منزلية",
    items: [
      ["Dishwashing liquid, 1 litre", "سائل غسيل الأطباق، ١ لتر", 950],
      ["Laundry detergent powder, 3 kg", "مسحوق غسيل، ٣ كغ", 3450],
      ["Kitchen towels, 4 rolls", "مناديل مطبخ، ٤ لفات", 1450],
      ["Facial tissues, 5 boxes", "مناديل وجه، ٥ علب", 1500],
      ["Garbage bags large, 30 pieces", "أكياس نفايات كبيرة، ٣٠ كيساً", 1100],
    ],
  },
];

function exampleCatalog(tenantId: string): { categories: Category[]; offerings: Offering[] } {
  const categories: Category[] = [];
  const offerings: Offering[] = [];
  EXAMPLE.forEach((g, gi) => {
    const categoryId = `gro_cat_${gi + 1}`;
    categories.push({ id: categoryId, tenantId, name: { en: g.name, ar: g.ar }, sortOrder: gi + 1, isActive: true });
    g.items.forEach(([name, ar, priceMinor], i) => {
      offerings.push({ id: `gro_${gi + 1}_${i + 1}`, tenantId, categoryId, type: "product", name: { en: name, ar }, priceMinor, currency: "AED", sortOrder: i + 1, isActive: true, modifierGroups: [] });
    });
  });
  return { categories, offerings };
}

/**
 * Demo data for a grocery. The plain demo is a small made-up shop. The "asas" set is the real
 * catalogue of ASAS Al Madina Supermarket with the delivery terms its website states.
 */
export function demoGrocery(tenantId: string, set?: string): GroceryDemo {
  if (set === "asas") {
    return {
      ...asasCatalog(tenantId),
      settings: {
        deliveryFeeMinor: 0,
        facts: [
          "Open 24 hours a day, 7 days a week, for shopping and for delivery.",
          "Delivery is free on all orders. There is no delivery charge and no minimum order.",
          "Payment is cash on delivery.",
          "All prices are in AED and include VAT.",
          "Fresh produce weight may vary slightly from the pack size shown.",
          "If an item is not available when the order is packed, the team contacts the customer here before replacing it.",
        ],
      },
    };
  }
  return {
    ...exampleCatalog(tenantId),
    settings: {
      deliveryFeeMinor: 1000,
      facts: ["Delivery every day from 8 am to 11 pm, usually within 60 minutes.", "Delivery costs AED 10 per order.", "Payment is cash on delivery.", "All prices are in AED and include VAT."],
    },
  };
}
