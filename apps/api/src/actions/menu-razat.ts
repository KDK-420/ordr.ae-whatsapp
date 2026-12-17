import type { Category, Offering } from "@ordr/domain";

/**
 * RAZAT Cafe's real menu, copied from the cafe's Talabat page. Prices are the regular prices
 * (the struck-through ones on Talabat), in fils, as the page shows them: VAT is added on top the
 * way the shop's other prices are. Photos are the cafe's own, shipped with the dashboard in `public/art/razat/<group>/<name>.jpg`.
 */
export function razatMenu(tenantId: string): Pick<{ categories: Category[]; offerings: Offering[] }, "categories" | "offerings"> {
  const groups: Array<{ id: string; dir: string; name: string; ar: string; items: Array<[name: string, description: string | undefined, priceMinor: number]> }> = [
    {
      id: "rz_hot",
      dir: "hot-coffee",
      name: "Hot Coffee",
      ar: "قهوة ساخنة",
      items: [
        ["V60", "Drip coffee", 2000],
        ["Spanish Latte", "Made with espresso, steamed milk, and a touch of cinnamon", 2000],
        ["Spanish Cortado", "Coffee drink made with espresso and steamed milk", 2000],
        ["Cortado", "Rich coffee and creamy milk, freshly brewed espresso and steamed milk with foam", 2000],
        ["Picholo", "A delightful small cup of rich aromatic coffee perfectly brewed to deliver bold flavor and warmth in every sip", 2000],
        ["Macchiato", "Rich and creamy crafted macchiato, made with expertly brewed espresso, topped with velvety foam", 2000],
        ["Americano", "Made with freshly brewed espresso and hot water", 2000],
        ["Espresso", "Freshly brewed espresso.", 1500],
        ["Salt Caramel", "Smooth and rich coffee infused with sweet caramel and a delicate hint of sea salt creating a perfectly balanced warm beverage", 2000],
        ["Latte", "Made with espresso and steamed milk", 2000],
        ["Flat White", "Double shot of espresso and steamed milk", 2000],
        ["Cappuccino", "Made with espresso and steamed milk creating rich, velvety taste.", 2000],
        ["Hot Chocolate", "Rich and velvety hot chocolate, made with cocoa powder", 2000],
        ["White Mocha", "Made with espresso shots, steamed milk and velvety whipped cream", 2000],
        ["Dark Mocha", "Espresso, Cocoa powder, Milk, Sugar, Vanilla extract", 2000],
        ["Pistachio Latte", "A rich and creamy pistachio-infused latte blending smooth espresso with velvety steamed milk and aromatic pistachio flavor for a delightful warm beverage", 2000],
        ["Saffron Latte", "A luxurious blend of rich espresso infused with aromatic saffron creating a warm and indulgent coffee experience with subtle floral notes and smooth velvety texture", 2000],
        ["Hot Matcha Tea", "Smooth and vibrant hot matcha tea expertly whisked to creamy perfection. A traditional Japanese green tea blend served steaming hot with a delicate earthy flavor and natural sweetness", 2000],
      ],
    },
    {
      id: "rz_cold",
      dir: "cold-coffee",
      name: "Cold Coffee",
      ar: "قهوة باردة",
      items: [
        ["Cold V60", "Coffee that is made using the V60 pour-over method and cold water.", 2000],
        ["Cold Spanish Latte", "Rich espresso, sweetened and served over ice", 2000],
        ["Cold Americano", "Espresso, cold water, and ice.", 2000],
        ["Cold Latte", "Espresso, cold milk, ice, sweetener", 2000],
        ["Cold Salt Caramel", "Smooth espresso chilled and blended with rich caramel sauce and a hint of sea salt creating a perfectly balanced cold beverage with creamy texture and indulgent flavor", 2000],
        ["Cold White Mocha", "A refreshing chilled coffee beverage with a touch of white chocolate.", 2000],
        ["Cold Dark Mocha", "A cold and dark mocha.", 2000],
        ["Pistachio", "Rich, buttery flavor and a hint of sweetness", 2000],
        ["Acai Smoothie", "Refreshing acai smoothie blended with fresh fruits and creamy yogurt served ice cold for a delightful tropical experience", 2000],
        ["Cold Salted Caramel Beverage", "Smooth cold brew coffee infused with rich salted caramel sweetness and creamy texture served over ice for a refreshing indulgence", 2000],
        ["Mango Matcha Beverage", "A refreshing blend of vibrant matcha green tea combined with sweet tropical mango flavors creating a smooth and invigorating cold beverage", 2000],
        ["Strawberry Matcha", "A refreshing blend of vibrant matcha green tea infused with sweet strawberry flavors served chilled over ice for the perfect cool beverage", 2000],
        ["Cold Matcha Tea", "Refreshing cold matcha beverage crafted with premium powdered green tea whisked to silky perfection and served chilled over ice for an invigorating taste", 2000],
        ["Cold Saffron Latte", "A luxurious blend of rich espresso infused with aromatic saffron threads and smooth cold milk creating an elegant and distinctive flavor", 2000],
      ],
    },
    {
      id: "rz_sweets",
      dir: "sweets",
      name: "Sweets",
      ar: "حلويات",
      items: [
        ["Mini Pancake Nutella", "Mini pancakes topped with Nutella.", 2000],
        ["Umm Ali", "Umm Ali with hot milk and Kinder chocolate", 2800],
        ["Vanilla Cookies", "Delightful vanilla cookies with a soft tender crumb and rich vanilla flavor. Perfect for tea time or as a sweet treat any time of day", 1500],
        ["Chocolate Cookies", "Delicious chocolate cookies with rich cocoa flavor and a perfect crispy exterior paired with a soft chewy center. A delightful treat for any occasion", 1500],
        ["Cheesecake", "Creamy and rich cheesecake with a buttery graham cracker crust topped with fresh berries and a smooth vanilla glaze", 2500],
        ["Chocolate Cake", "Decadent chocolate cake with rich layers of moist dark chocolate sponge and smooth ganache frosting. A classic dessert that melts in your mouth with every bite.", 2500],
        ["Snickers Cake", "Delicious Snickers cake featuring layers of moist sponge cake with creamy filling and a delightful crunch in every bite. A perfect treat for any occasion", 2500],
      ],
    },
    {
      id: "rz_drinks",
      dir: "drinks",
      name: "Drinks",
      ar: "مشروبات",
      items: [
        ["Strawberry Mojito", "Made with fresh strawberries, mint leaves, lime juice and a splash of soda", 1500],
        ["Blue Berry Mojito", undefined, 1500],
        ["Mix Berry Mojito", "Mojito", 1500],
        ["Red Bull Passion Fruit", "Mojito", 1500],
        ["Red Bull Strawberry", "Mojito", 1500],
        ["Red Bull Blueberry", "Mojito", 1500],
        ["Mojito Passion Fruit", "Mojito", 1500],
      ],
    },
    {
      id: "rz_soft",
      dir: "soft-drinks",
      name: "Soft Drinks",
      ar: "مشروبات غازية",
      items: [
        ["Pepsi", "Carbonated soft drink", 400],
        ["Fanta", "Carbonated soft drink", 400],
        ["Coke", "Carbonated soft drink", 400],
        ["7-up", "Soft drink.", 400],
        ["Water", "Mineral water", 250],
        ["Mountain Dew", "High caffeine content soft drink and a unique combination of flavors", 400],
      ],
    },
  ];

  /** Items whose photo file is named differently from the item (the names were tidied on the way in). */
  const photoName: Record<string, string> = { "Cold Saffron Latte": "saffron-latte", "Red Bull Passion Fruit": "red-bull-fashion-frit", "Mojito Passion Fruit": "mojito-pasionfruit" };
  const slug = (name: string) => photoName[name] ?? name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  const categories: Category[] = groups.map((g, i) => ({ id: g.id, tenantId, name: { en: g.name, ar: g.ar }, sortOrder: i + 1, isActive: true }));
  const offerings: Offering[] = [];
  let order = 0;
  for (const g of groups) {
    for (const [name, description, priceMinor] of g.items) {
      offerings.push({
        id: `${g.id}_${++order}`,
        tenantId,
        categoryId: g.id,
        type: "product",
        name: { en: name },
        ...(description ? { description: { en: description } } : {}),
        priceMinor,
        currency: "AED",
        imageUrl: `/art/razat/${g.dir}/${slug(name)}.jpg`,
        sortOrder: order,
        isActive: true,
        modifierGroups: [],
      });
    }
  }
  return { categories, offerings };
}
