import { eq } from 'drizzle-orm';
import type { Role } from '@tableflow/shared';
import { base62Token, hashPassword } from '../lib/crypto';
import { schema, type Database } from './client';

/** Rupees → paisa. */
const rs = (rupees: number) => Math.round(rupees * 100);

interface SeedItem {
  name: string;
  description: string;
  price: number;
  prep: number;
  veg?: boolean;
  spice?: number;
  allergens?: string[];
  tags?: string[];
  groups?: { name: string; min: number; max: number; options: [string, number][] }[];
}

interface SeedCategory {
  name: string;
  description?: string;
  station?: 'KITCHEN' | 'BAR';
  window?: [string, string];
  items: SeedItem[];
}

const SPICE = {
  name: 'Spice level',
  min: 1,
  max: 1,
  options: [
    ['Mild', 0],
    ['Medium', 0],
    ['Desi hot', 0],
  ] as [string, number][],
};

export const DEMO_MENU: SeedCategory[] = [
  {
    name: 'Breakfast',
    description: 'Served 8am to noon',
    window: ['08:00', '12:00'],
    items: [
      {
        name: 'Halwa Puri Platter',
        description: 'Two puris, suji halwa, chana and aloo bhujia',
        price: rs(650),
        prep: 12,
        veg: true,
        tags: ['bestseller'],
        allergens: ['gluten'],
      },
      {
        name: 'Anda Paratha',
        description: 'Flaky lachha paratha with a masala omelette',
        price: rs(450),
        prep: 10,
        allergens: ['gluten', 'egg', 'dairy'],
      },
    ],
  },
  {
    name: 'Starters',
    items: [
      {
        name: 'Chicken Malai Boti',
        description: 'Cream and cardamom marinated chicken, charred over coal',
        price: rs(1150),
        prep: 18,
        spice: 1,
        allergens: ['dairy'],
        tags: ['bestseller'],
      },
      {
        name: 'Seekh Kebab (4 pcs)',
        description: 'Hand-minced beef with green chilli and coriander',
        price: rs(1050),
        prep: 15,
        spice: 2,
      },
      {
        name: 'Fish Pakora',
        description: 'Ajwain-spiced river sole fritters with imli chutney',
        price: rs(1250),
        prep: 14,
        spice: 1,
        allergens: ['fish', 'gluten'],
      },
      {
        name: 'Dahi Bhallay',
        description: 'Lentil dumplings in whipped yoghurt, tamarind and chaat masala',
        price: rs(450),
        prep: 5,
        veg: true,
        allergens: ['dairy'],
      },
      {
        name: 'Samosa Chaat',
        description: 'Crushed samosa, chickpeas, chutneys and sev',
        price: rs(420),
        prep: 6,
        veg: true,
        spice: 1,
        allergens: ['gluten'],
      },
    ],
  },
  {
    name: 'Karahi & Handi',
    description: 'Cooked to order in iron karahis',
    items: [
      {
        name: 'Chicken Karahi',
        description: 'Tomato, ginger and green chilli, finished with fresh coriander',
        price: rs(1800),
        prep: 25,
        spice: 2,
        tags: ['signature'],
        groups: [
          {
            name: 'Size',
            min: 1,
            max: 1,
            options: [
              ['Half (serves 2)', 0],
              ['Full (serves 4)', rs(1400)],
            ],
          },
          {
            name: 'Style',
            min: 1,
            max: 1,
            options: [
              ['Classic', 0],
              ['White (makhni)', rs(250)],
            ],
          },
          SPICE,
        ],
      },
      {
        name: 'Mutton Karahi',
        description: 'Bone-in mutton, slow cooked with black pepper',
        price: rs(2900),
        prep: 35,
        spice: 2,
        tags: ['chef-special'],
        groups: [
          {
            name: 'Size',
            min: 1,
            max: 1,
            options: [
              ['Half (serves 2)', 0],
              ['Full (serves 4)', rs(2500)],
            ],
          },
          SPICE,
        ],
      },
      {
        name: 'Daal Makhni',
        description: 'Black lentils simmered overnight with butter',
        price: rs(950),
        prep: 10,
        veg: true,
        allergens: ['dairy'],
      },
      {
        name: 'Palak Paneer',
        description: 'Spinach puree with house-made paneer',
        price: rs(1150),
        prep: 12,
        veg: true,
        spice: 1,
        allergens: ['dairy'],
      },
    ],
  },
  {
    name: 'From the Grill',
    items: [
      {
        name: 'Mixed Grill Platter',
        description: 'Malai boti, seekh, behari boti and tandoori chicken with naan',
        price: rs(3450),
        prep: 30,
        spice: 2,
        tags: ['chef-special'],
        allergens: ['dairy', 'gluten'],
      },
      {
        name: 'Beef Behari Boti',
        description: 'Papaya-tenderised beef with mustard oil and spices',
        price: rs(1350),
        prep: 20,
        spice: 3,
      },
      {
        name: 'Tandoori Chicken',
        description: 'Yoghurt and Kashmiri chilli marinade, clay oven roasted',
        price: rs(750),
        prep: 22,
        spice: 2,
        allergens: ['dairy'],
        groups: [
          {
            name: 'Portion',
            min: 1,
            max: 1,
            options: [
              ['Quarter', 0],
              ['Half', rs(550)],
            ],
          },
        ],
      },
      {
        name: 'Lamb Chops',
        description: 'Four chops, rosemary and kasuri methi rub',
        price: rs(3200),
        prep: 25,
        spice: 1,
        tags: ['new'],
      },
    ],
  },
  {
    name: 'Rice & Breads',
    items: [
      {
        name: 'Chicken Biryani',
        description: 'Sindhi-style with aloo, plum and saffron',
        price: rs(950),
        prep: 10,
        spice: 2,
        tags: ['bestseller'],
      },
      {
        name: 'Garlic Naan',
        description: 'Butter and roasted garlic',
        price: rs(180),
        prep: 6,
        veg: true,
        allergens: ['gluten', 'dairy'],
      },
      {
        name: 'Roghni Naan',
        description: 'Sesame topped, brushed with ghee',
        price: rs(150),
        prep: 6,
        veg: true,
        allergens: ['gluten', 'sesame', 'dairy'],
      },
      {
        name: 'Tandoori Roti',
        description: 'Whole wheat, straight from the tandoor',
        price: rs(60),
        prep: 4,
        veg: true,
        allergens: ['gluten'],
      },
    ],
  },
  {
    name: 'Drinks',
    station: 'BAR',
    items: [
      {
        name: 'Mint Margarita',
        description: 'Fresh mint, lime and crushed ice',
        price: rs(450),
        prep: 4,
        veg: true,
        tags: ['bestseller'],
      },
      {
        name: 'Lassi',
        description: 'Thick churned yoghurt',
        price: rs(380),
        prep: 4,
        veg: true,
        allergens: ['dairy'],
        groups: [
          {
            name: 'Flavour',
            min: 1,
            max: 1,
            options: [
              ['Sweet', 0],
              ['Salted', 0],
              ['Mango', rs(120)],
            ],
          },
        ],
      },
      {
        name: 'Kashmiri Chai',
        description: 'Pink tea with pistachio and almond',
        price: rs(350),
        prep: 6,
        veg: true,
        allergens: ['dairy', 'nuts'],
      },
      {
        name: 'Mineral Water',
        description: 'Chilled',
        price: rs(120),
        prep: 1,
        veg: true,
        groups: [
          {
            name: 'Size',
            min: 1,
            max: 1,
            options: [
              ['Small', 0],
              ['Large', rs(80)],
            ],
          },
        ],
      },
      { name: 'Soft Drink', description: 'Chilled can', price: rs(200), prep: 1, veg: true },
    ],
  },
  {
    name: 'Desserts',
    items: [
      {
        name: 'Kheer',
        description: 'Slow-cooked rice pudding with cardamom and pistachio',
        price: rs(450),
        prep: 3,
        veg: true,
        allergens: ['dairy', 'nuts'],
      },
      {
        name: 'Gulab Jamun (2 pcs)',
        description: 'Warm, in rose syrup',
        price: rs(400),
        prep: 3,
        veg: true,
        allergens: ['dairy', 'gluten'],
      },
      {
        name: 'Gajar Halwa',
        description: 'Winter carrots, khoya and ghee',
        price: rs(550),
        prep: 4,
        veg: true,
        allergens: ['dairy', 'nuts'],
        tags: ['new'],
      },
      {
        name: 'Kulfi',
        description: 'Traditional frozen milk dessert',
        price: rs(380),
        prep: 2,
        veg: true,
        allergens: ['dairy', 'nuts'],
        groups: [
          {
            name: 'Extras',
            min: 0,
            max: 2,
            options: [
              ['Falooda', rs(150)],
              ['Extra pistachio', rs(100)],
            ],
          },
        ],
      },
    ],
  },
];

export const DEMO_STAFF: { name: string; email: string; role: Role }[] = [
  { name: 'Ayesha Malik', email: 'owner@ember-saffron.test', role: 'OWNER' },
  { name: 'Hamza Qureshi', email: 'manager@ember-saffron.test', role: 'MANAGER' },
  { name: 'Ustad Rafiq', email: 'kitchen@ember-saffron.test', role: 'KITCHEN' },
  { name: 'Bilal Ahmed', email: 'waiter@ember-saffron.test', role: 'WAITER' },
  { name: 'Sana Iqbal', email: 'cashier@ember-saffron.test', role: 'CASHIER' },
];

const DEMO_TABLES: { label: string; area: string; seats: number }[] = [
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ label: `T${n}`, area: 'Main Hall', seats: 4 })),
  ...[1, 2, 3, 4].map((n) => ({ label: `F${n}`, area: 'Family Hall', seats: 6 })),
  ...[1, 2].map((n) => ({ label: `R${n}`, area: 'Rooftop', seats: 2 })),
];

export const DEMO_SLUG = 'ember-and-saffron';

interface Log {
  info: (obj: unknown, msg?: string) => void;
}

/** Seeds the fictional demo restaurant. Idempotent: does nothing if it already exists. */
export async function seedDemo(
  db: Database,
  log: Log,
  password = process.env.SEED_PASSWORD ?? 'ember-demo-2026',
): Promise<string> {
  const [existing] = await db
    .select({ id: schema.restaurants.id })
    .from(schema.restaurants)
    .where(eq(schema.restaurants.slug, DEMO_SLUG));
  if (existing) return existing.id;

  const passwordHash = await hashPassword(password);
  const restaurantId = await db.transaction(async (tx) => {
    const [r] = await tx
      .insert(schema.restaurants)
      .values({
        slug: DEMO_SLUG,
        name: 'Ember & Saffron',
        tagline: 'Coal-fired grills and karahis from old Lahore',
        currency: 'PKR',
        timezone: 'Asia/Karachi',
        taxBps: 1600,
        serviceBps: 500,
        wifiSsid: 'EmberSaffron-Guest',
        wifiPassword: 'karahi2026',
        reportTime: '23:30',
        brandColor: '#c2410c',
      })
      .returning({ id: schema.restaurants.id });
    const rid = r!.id;

    await tx.insert(schema.users).values(DEMO_STAFF.map((s) => ({ ...s, restaurantId: rid, passwordHash })));
    await tx
      .insert(schema.diningTables)
      .values(DEMO_TABLES.map((t, i) => ({ ...t, restaurantId: rid, qrToken: base62Token(), sortOrder: i })));

    for (const [ci, c] of DEMO_MENU.entries()) {
      const [cat] = await tx
        .insert(schema.menuCategories)
        .values({
          restaurantId: rid,
          name: c.name,
          description: c.description ?? null,
          station: c.station ?? 'KITCHEN',
          availableFrom: c.window?.[0] ?? null,
          availableTo: c.window?.[1] ?? null,
          sortOrder: ci,
        })
        .returning({ id: schema.menuCategories.id });
      for (const [ii, it] of c.items.entries()) {
        const [item] = await tx
          .insert(schema.menuItems)
          .values({
            restaurantId: rid,
            categoryId: cat!.id,
            name: it.name,
            description: it.description,
            price: it.price,
            prepMinutes: it.prep,
            isVeg: it.veg ?? false,
            spiceLevel: it.spice ?? 0,
            allergens: it.allergens ?? [],
            tags: it.tags ?? [],
            sortOrder: ii,
          })
          .returning({ id: schema.menuItems.id });
        for (const [gi, g] of (it.groups ?? []).entries()) {
          const [group] = await tx
            .insert(schema.modifierGroups)
            .values({ itemId: item!.id, name: g.name, minSelect: g.min, maxSelect: g.max, sortOrder: gi })
            .returning({ id: schema.modifierGroups.id });
          await tx.insert(schema.modifierOptions).values(
            g.options.map(([name, priceDelta], oi) => ({
              groupId: group!.id,
              name,
              priceDelta,
              sortOrder: oi,
            })),
          );
        }
      }
    }
    return rid;
  });

  log.info(
    { restaurantId, logins: DEMO_STAFF.map((s) => `${s.role}: ${s.email}`) },
    `Seeded demo restaurant "Ember & Saffron" (password: ${password})`,
  );
  return restaurantId;
}
