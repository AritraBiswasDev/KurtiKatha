import crypto from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import { eq } from 'drizzle-orm';

// Load local env file when executed via `tsx src/db/seed.ts`
try {
  process.loadEnvFile('.env.local');
} catch {
  try {
    process.loadEnvFile('.env');
  } catch {
    // Environment variables provided externally
  }
}

async function main() {
  const { db } = await import('./index');
  const {
    categories,
    products,
    productVariants,
    users,
    accounts,
    addresses,
    invoiceSequences,
  } = await import('./schema');
  const { logger } = await import('../lib/logger');

  logger.info('Starting KurtiKatha v2 database seed...');

  // 1. Seed Categories
  const categorySeeds = [
    {
      name: 'Daily Cotton Kurtis',
      slug: 'daily-cotton-kurtis',
      imageUrl: 'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=800&q=80',
    },
    {
      name: 'Festive Anarkali Sets',
      slug: 'festive-anarkali-sets',
      imageUrl: 'https://images.unsplash.com/photo-1583391733956-3750e0ff4e8b?auto=format&fit=crop&w=800&q=80',
    },
    {
      name: 'Lucknowi Chikankari',
      slug: 'lucknowi-chikankari',
      imageUrl: 'https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?auto=format&fit=crop&w=800&q=80',
    },
    {
      name: 'Office & Straight Kurtis',
      slug: 'office-straight-kurtis',
      imageUrl: 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=800&q=80',
    },
  ];

  const categoryMap = new Map<string, string>();
  for (const cat of categorySeeds) {
    const [inserted] = await db
      .insert(categories)
      .values(cat)
      .onConflictDoUpdate({
        target: categories.slug,
        set: { name: cat.name, imageUrl: cat.imageUrl },
      })
      .returning({ id: categories.id, slug: categories.slug });

    if (inserted) {
      categoryMap.set(inserted.slug, inserted.id);
    }
  }

  // 2. Seed 10 Realistic Kurtis (5 in 5% GST slab <= ₹1,050 MRP, 5 in 12% GST slab > ₹1,050 MRP)
  const productSeeds = [
    // --- 5% GST Slab (Taxable <= ₹1,000 / MRP <= ₹1,050) ---
    {
      title: 'Jaipur Sanganeri Block-Print Cotton Kurti',
      slug: 'jaipur-sanganeri-block-print-cotton-kurti',
      description:
        'Hand-printed in Sanganer using breathable 60s cambric cotton. Features delicate floral motifs, mandarin collar, and side slits for effortless all-day Indian summer comfort.',
      fabric: 'Pure Cambric Cotton',
      occasion: 'Daily Wear',
      hsnCode: '6206',
      weightGrams: 280,
      priceInPaise: 79900, // ₹799 -> 5% GST
      compareAtPaise: 119900,
      categorySlug: 'daily-cotton-kurtis',
      color: 'Ivory & Terracotta',
      skuPrefix: 'KK-SNG-01',
      images: [
        {
          url: 'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=900&q=85',
          alt: 'Jaipur Sanganeri Block-Print Cotton Kurti front view',
        },
      ],
    },
    {
      title: 'Shantiniketan Kantha Stitch Straight Kurti',
      slug: 'shantiniketan-kantha-stitch-straight-kurti',
      description:
        'Inspired by Bengal heritage hand-stitching, this soft slub cotton kurti showcases subtle running-stitch placket detailing with wooden buttons.',
      fabric: 'Handloom Slub Cotton',
      occasion: 'Casual & College',
      hsnCode: '6206',
      weightGrams: 310,
      priceInPaise: 89900, // ₹899 -> 5% GST
      compareAtPaise: 139900,
      categorySlug: 'daily-cotton-kurtis',
      color: 'Mustard & Maroon',
      skuPrefix: 'KK-KNT-02',
      images: [
        {
          url: 'https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?auto=format&fit=crop&w=900&q=85',
          alt: 'Shantiniketan Kantha Stitch Straight Kurti',
        },
      ],
    },
    {
      title: 'Ballygunge Indigo Handloom Everyday Kurti',
      slug: 'ballygunge-indigo-handloom-everyday-kurti',
      description:
        'Deep natural indigo dyed cotton kurti tailored with three-quarter sleeves and deep utility pockets. Pre-washed for zero shrinkage.',
      fabric: '100% Handspun Cotton',
      occasion: 'Workwear',
      hsnCode: '6206',
      weightGrams: 320,
      priceInPaise: 94900, // ₹949 -> 5% GST
      compareAtPaise: 149900,
      categorySlug: 'office-straight-kurtis',
      color: 'Deep Indigo',
      skuPrefix: 'KK-IND-03',
      images: [
        {
          url: 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=900&q=85',
          alt: 'Ballygunge Indigo Handloom Everyday Kurti',
        },
      ],
    },
    {
      title: 'Mulmul Floral Summer Breeze A-Line Kurti',
      slug: 'mulmul-floral-summer-breeze-a-line-kurti',
      description:
        'Featherlight Bengali mulmul cotton A-line silhouette lined with soft voile. Designed specifically for humid Indian summers.',
      fabric: 'Pure Mulmul Cotton',
      occasion: 'Day Outing',
      hsnCode: '6206',
      weightGrams: 260,
      priceInPaise: 99900, // ₹999 -> 5% GST
      compareAtPaise: 159900,
      categorySlug: 'daily-cotton-kurtis',
      color: 'Rose Blush',
      skuPrefix: 'KK-MUL-04',
      images: [
        {
          url: 'https://images.unsplash.com/photo-1583391733956-3750e0ff4e8b?auto=format&fit=crop&w=900&q=85',
          alt: 'Mulmul Floral Summer Breeze A-Line Kurti',
        },
      ],
    },
    {
      title: 'Bagru Handblock Rust Cotton Office Kurti',
      slug: 'bagru-handblock-rust-cotton-office-kurti',
      description:
        'Crisp straight-cut office kurti featuring earthy Bagru geometric woodblock prints, notched V-neck, and breathable cotton comfort.',
      fabric: 'Cotton Poplin',
      occasion: 'Office Wear',
      hsnCode: '6206',
      weightGrams: 330,
      priceInPaise: 105000, // ₹1,050 -> Exact 5% GST upper boundary (105000/1.05 = 100000)
      compareAtPaise: 165000,
      categorySlug: 'office-straight-kurtis',
      color: 'Terracotta Rust',
      skuPrefix: 'KK-BGR-05',
      images: [
        {
          url: 'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=900&q=85',
          alt: 'Bagru Handblock Rust Cotton Office Kurti',
        },
      ],
    },

    // --- 12% GST Slab (Taxable > ₹1,000 / MRP > ₹1,050) ---
    {
      title: 'Lucknowi Hand-Embroidered Chikankari Kurti',
      slug: 'lucknowi-hand-embroidered-chikankari-kurti',
      description:
        'Authentic Bakhiya and Phanda chikankari needlework on soft pastel modal-cotton, finished with scalloped hems and tonal pearl highlights.',
      fabric: 'Modal Cotton',
      occasion: 'Semi-Festive',
      hsnCode: '6206',
      weightGrams: 360,
      priceInPaise: 129900, // ₹1,299 -> 12% GST
      compareAtPaise: 199900,
      categorySlug: 'lucknowi-chikankari',
      color: 'Cream Ivory',
      skuPrefix: 'KK-CHK-06',
      images: [
        {
          url: 'https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?auto=format&fit=crop&w=900&q=85',
          alt: 'Lucknowi Hand-Embroidered Chikankari Kurti',
        },
      ],
    },
    {
      title: 'Gariahat Crimson Silk-Blend Festive Kurti',
      slug: 'gariahat-crimson-silk-blend-festive-kurti',
      description:
        'Signature KurtiKatha crimson festive kurti crafted in luminous viscose-silk blend with antique gold gotta-patti neckline.',
      fabric: 'Chanderi Silk Blend',
      occasion: 'Puja & Festive',
      hsnCode: '6206',
      weightGrams: 400,
      priceInPaise: 149900, // ₹1,499 -> 12% GST
      compareAtPaise: 229900,
      categorySlug: 'festive-anarkali-sets',
      color: 'Crimson Maroon',
      skuPrefix: 'KK-CRM-07',
      images: [
        {
          url: 'https://images.unsplash.com/photo-1583391733956-3750e0ff4e8b?auto=format&fit=crop&w=900&q=85',
          alt: 'Gariahat Crimson Silk-Blend Festive Kurti',
        },
      ],
    },
    {
      title: 'Banarasi Zari Border Anarkali Kurti',
      slug: 'banarasi-zari-border-anarkali-kurti',
      description:
        'Flared 16-kali festive Anarkali trimmed with woven Banarasi zari borders and full cotton lining for graceful twirl and all-evening ease.',
      fabric: 'Banarasi Cotton Silk',
      occasion: 'Wedding & Sangeet',
      hsnCode: '6206',
      weightGrams: 520,
      priceInPaise: 179900, // ₹1,799 -> 12% GST
      compareAtPaise: 279900,
      categorySlug: 'festive-anarkali-sets',
      color: 'Saffron Gold',
      skuPrefix: 'KK-BNR-08',
      images: [
        {
          url: 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=900&q=85',
          alt: 'Banarasi Zari Border Anarkali Kurti',
        },
      ],
    },
    {
      title: 'Chanderi Tissue Ivory Mirror-Work Kurti Set',
      slug: 'chanderi-tissue-ivory-mirror-work-kurti-set',
      description:
        'Heirloom-inspired Chanderi tissue kurti paired with straight cotton pants, accented by hand-tacked real mirror embroidery on the yoke.',
      fabric: 'Chanderi Tissue',
      occasion: 'Festive & Reception',
      hsnCode: '6206',
      weightGrams: 580,
      priceInPaise: 219900, // ₹2,199 -> 12% GST
      compareAtPaise: 329900,
      categorySlug: 'festive-anarkali-sets',
      color: 'Champagne Ivory',
      skuPrefix: 'KK-CHD-09',
      images: [
        {
          url: 'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=900&q=85',
          alt: 'Chanderi Tissue Ivory Mirror-Work Kurti Set',
        },
      ],
    },
    {
      title: 'Royal Maroon Velvet-Yoke Puja Anarkali',
      slug: 'royal-maroon-velvet-yoke-puja-anarkali',
      description:
        'Regal Durga Puja special Anarkali featuring a micro-velvet zardozi-inspired yoke and breathable cotton-silk flare.',
      fabric: 'Cotton Silk & Velvet',
      occasion: 'Durga Puja & Diwali',
      hsnCode: '6206',
      weightGrams: 640,
      priceInPaise: 249900, // ₹2,499 -> 12% GST
      compareAtPaise: 369900,
      categorySlug: 'festive-anarkali-sets',
      color: 'Royal Maroon',
      skuPrefix: 'KK-RYL-10',
      images: [
        {
          url: 'https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?auto=format&fit=crop&w=900&q=85',
          alt: 'Royal Maroon Velvet-Yoke Puja Anarkali',
        },
      ],
    },
  ];

  const sizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL'] as const;

  for (const item of productSeeds) {
    const categoryId = categoryMap.get(item.categorySlug);
    if (!categoryId) {
      throw new Error(`Category missing for slug: ${item.categorySlug}`);
    }

    const [prod] = await db
      .insert(products)
      .values({
        title: item.title,
        slug: item.slug,
        description: item.description,
        fabric: item.fabric,
        occasion: item.occasion,
        hsnCode: item.hsnCode,
        weightGrams: item.weightGrams,
        priceInPaise: item.priceInPaise,
        compareAtPaise: item.compareAtPaise,
        categoryId,
        images: item.images,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: products.slug,
        set: {
          title: item.title,
          description: item.description,
          fabric: item.fabric,
          occasion: item.occasion,
          hsnCode: item.hsnCode,
          weightGrams: item.weightGrams,
          priceInPaise: item.priceInPaise,
          compareAtPaise: item.compareAtPaise,
          categoryId,
          images: item.images,
          isActive: true,
        },
      })
      .returning({ id: products.id });

    if (prod) {
      for (const size of sizes) {
        const sku = `${item.skuPrefix}-${size}`;
        const defaultStock = size === 'XS' ? 4 : size === 'XXL' ? 8 : 18;
        await db
          .insert(productVariants)
          .values({
            productId: prod.id,
            size,
            color: item.color,
            sku,
            stock: defaultStock,
          })
          .onConflictDoNothing({ target: productVariants.sku });
      }
    }
  }

  // 3. Seed Admin & Sample Customer Users (Better Auth Credential Accounts)
  const seedUsers = [
    {
      id: 'seed_admin_kurtikatha',
      name: 'KurtiKatha Store Admin',
      email: 'admin@kurtikatha.in',
      role: 'ADMIN' as const,
      passwordPlain: 'Admin@KurtiKatha2026',
    },
    {
      id: 'seed_customer_ananya',
      name: 'Ananya Chatterjee',
      email: 'ananya@example.in',
      role: 'CUSTOMER' as const,
      passwordPlain: 'Customer@2026',
    },
  ];

  for (const u of seedUsers) {
    const existing = await db.query.users.findFirst({
      where: eq(users.email, u.email),
    });

    if (!existing) {
      const hashedPassword = await hashPassword(u.passwordPlain);
      await db.insert(users).values({
        id: u.id,
        name: u.name,
        email: u.email,
        emailVerified: true,
        role: u.role,
      });

      await db.insert(accounts).values({
        id: crypto.randomUUID(),
        accountId: u.id,
        providerId: 'credential',
        userId: u.id,
        password: hashedPassword,
      });

      if (u.role === 'CUSTOMER') {
        await db.insert(addresses).values({
          fullName: 'Ananya Chatterjee',
          phone: '9830011223',
          line1: '42 Rashbehari Avenue, Kalighat',
          line2: 'Near Lake Mall',
          city: 'Kolkata',
          state: 'West Bengal',
          stateCode: '19',
          pincode: '700029',
          isDefault: true,
          userId: u.id,
        });
      }
    }
  }

  // 4. Initialize current Indian Financial Year Invoice Sequence if absent
  await db
    .insert(invoiceSequences)
    .values({
      financialYear: '26-27',
      lastSeq: 0,
    })
    .onConflictDoNothing({ target: invoiceSequences.financialYear });

  logger.info('KurtiKatha v2 seed completed (4 categories, 10 kurtis across 5%/12% GST slabs, 60 variants).');
  process.exit(0);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
