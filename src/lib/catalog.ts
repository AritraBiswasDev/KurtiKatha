import { unstable_cache } from 'next/cache';
import { and, asc, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import { categories, products, productVariants, type ProductImage } from '@/db/schema';

export interface CatalogCategory {
  id: string;
  name: string;
  slug: string;
  imageUrl: string;
}

export interface CatalogProductSummary {
  id: string;
  title: string;
  slug: string;
  fabric: string;
  occasion: string;
  priceInPaise: number;
  compareAtPaise: number | null;
  images: ProductImage[];
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  totalStock: number;
  availableSizes: string[];
}

export interface CatalogProductDetail {
  id: string;
  title: string;
  slug: string;
  description: string;
  fabric: string;
  occasion: string;
  hsnCode: string;
  weightGrams: number;
  priceInPaise: number;
  compareAtPaise: number | null;
  images: ProductImage[];
  isActive: boolean;
  category: {
    id: string;
    name: string;
    slug: string;
  };
  variants: Array<{
    id: string;
    size: 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL';
    color: string;
    sku: string;
    stock: number;
  }>;
}

export interface ShopFilterParams {
  category?: string;
  size?: string;
  fabric?: string;
  priceBucket?: string;
  search?: string;
  sort?: string;
  page?: number;
  limit?: number;
}

const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

export const getCachedCategories = unstable_cache(
  async (): Promise<CatalogCategory[]> => {
    return db
      .select({
        id: categories.id,
        name: categories.name,
        slug: categories.slug,
        imageUrl: categories.imageUrl,
      })
      .from(categories)
      .orderBy(asc(categories.name));
  },
  ['catalog-categories'],
  { tags: ['categories'], revalidate: 3600 }
);

export const getCachedFeaturedProducts = unstable_cache(
  async (limit = 8): Promise<CatalogProductSummary[]> => {
    const rows = await db
      .select({
        id: products.id,
        title: products.title,
        slug: products.slug,
        fabric: products.fabric,
        occasion: products.occasion,
        priceInPaise: products.priceInPaise,
        compareAtPaise: products.compareAtPaise,
        images: products.images,
        categoryId: products.categoryId,
        categoryName: categories.name,
        categorySlug: categories.slug,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(eq(products.isActive, true))
      .orderBy(desc(products.createdAt))
      .limit(limit);

    if (rows.length === 0) return [];

    const productIds = rows.map((r) => r.id);
    const variants = await db
      .select({
        productId: productVariants.productId,
        size: productVariants.size,
        stock: productVariants.stock,
      })
      .from(productVariants)
      .where(sql`${productVariants.productId} IN (${sql.join(productIds.map((id) => sql`${id}`), sql`, `)})`);

    const variantMap = new Map<string, { totalStock: number; sizes: Set<string> }>();
    for (const v of variants) {
      const entry = variantMap.get(v.productId) ?? { totalStock: 0, sizes: new Set<string>() };
      entry.totalStock += v.stock;
      if (v.stock > 0) entry.sizes.add(v.size);
      variantMap.set(v.productId, entry);
    }

    return rows.map((r) => {
      const vInfo = variantMap.get(r.id);
      return {
        ...r,
        totalStock: vInfo?.totalStock ?? 0,
        availableSizes: SIZE_ORDER.filter((s) => vInfo?.sizes.has(s)),
      };
    });
  },
  ['catalog-featured-products'],
  { tags: ['products'], revalidate: 1800 }
);

export const getCachedShopCatalog = unstable_cache(
  async (
    params: ShopFilterParams
  ): Promise<{
    items: CatalogProductSummary[];
    totalCount: number;
    page: number;
    totalPages: number;
    fabrics: string[];
  }> => {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(24, Math.max(1, params.limit ?? 12));
    const offset = (page - 1) * limit;

    const conditions = [eq(products.isActive, true)];

    if (params.category && params.category !== 'all') {
      conditions.push(eq(categories.slug, params.category));
    }

    if (params.fabric) {
      conditions.push(ilike(products.fabric, `%${params.fabric}%`));
    }

    if (params.search) {
      const q = `%${params.search.trim()}%`;
      conditions.push(
        or(ilike(products.title, q), ilike(products.fabric, q), ilike(products.occasion, q))!
      );
    }

    if (params.priceBucket === 'under-1050') {
      conditions.push(lte(products.priceInPaise, 105_000));
    } else if (params.priceBucket === '1051-1800') {
      conditions.push(gte(products.priceInPaise, 105_100), lte(products.priceInPaise, 180_000));
    } else if (params.priceBucket === 'above-1800') {
      conditions.push(gte(products.priceInPaise, 180_100));
    }

    if (params.size && SIZE_ORDER.includes(params.size)) {
      conditions.push(
        sql`EXISTS (
          SELECT 1 FROM product_variants pv
          WHERE pv.product_id = ${products.id}
            AND pv.size = ${params.size}
            AND pv.stock > 0
        )`
      );
    }

    const whereClause = and(...conditions);

    const orderByClause =
      params.sort === 'price_asc'
        ? asc(products.priceInPaise)
        : params.sort === 'price_desc'
          ? desc(products.priceInPaise)
          : desc(products.createdAt);

    const [countResult, rows, fabricRows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(products)
        .innerJoin(categories, eq(products.categoryId, categories.id))
        .where(whereClause),
      db
        .select({
          id: products.id,
          title: products.title,
          slug: products.slug,
          fabric: products.fabric,
          occasion: products.occasion,
          priceInPaise: products.priceInPaise,
          compareAtPaise: products.compareAtPaise,
          images: products.images,
          categoryId: products.categoryId,
          categoryName: categories.name,
          categorySlug: categories.slug,
        })
        .from(products)
        .innerJoin(categories, eq(products.categoryId, categories.id))
        .where(whereClause)
        .orderBy(orderByClause)
        .limit(limit)
        .offset(offset),
      db
        .selectDistinct({ fabric: products.fabric })
        .from(products)
        .where(eq(products.isActive, true))
        .orderBy(asc(products.fabric)),
    ]);

    const totalCount = countResult[0]?.count ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / limit));

    if (rows.length === 0) {
      return {
        items: [],
        totalCount,
        page,
        totalPages,
        fabrics: fabricRows.map((f) => f.fabric),
      };
    }

    const productIds = rows.map((r) => r.id);
    const variants = await db
      .select({
        productId: productVariants.productId,
        size: productVariants.size,
        stock: productVariants.stock,
      })
      .from(productVariants)
      .where(sql`${productVariants.productId} IN (${sql.join(productIds.map((id) => sql`${id}`), sql`, `)})`);

    const variantMap = new Map<string, { totalStock: number; sizes: Set<string> }>();
    for (const v of variants) {
      const entry = variantMap.get(v.productId) ?? { totalStock: 0, sizes: new Set<string>() };
      entry.totalStock += v.stock;
      if (v.stock > 0) entry.sizes.add(v.size);
      variantMap.set(v.productId, entry);
    }

    return {
      items: rows.map((r) => {
        const vInfo = variantMap.get(r.id);
        return {
          ...r,
          totalStock: vInfo?.totalStock ?? 0,
          availableSizes: SIZE_ORDER.filter((s) => vInfo?.sizes.has(s)),
        };
      }),
      totalCount,
      page,
      totalPages,
      fabrics: fabricRows.map((f) => f.fabric),
    };
  },
  ['catalog-shop'],
  { tags: ['products', 'categories'], revalidate: 1800 }
);

export async function getCachedProductBySlug(slug: string): Promise<CatalogProductDetail | null> {
  const cachedFn = unstable_cache(
    async (): Promise<CatalogProductDetail | null> => {
      const [row] = await db
        .select({
          id: products.id,
          title: products.title,
          slug: products.slug,
          description: products.description,
          fabric: products.fabric,
          occasion: products.occasion,
          hsnCode: products.hsnCode,
          weightGrams: products.weightGrams,
          priceInPaise: products.priceInPaise,
          compareAtPaise: products.compareAtPaise,
          images: products.images,
          isActive: products.isActive,
          categoryId: categories.id,
          categoryName: categories.name,
          categorySlug: categories.slug,
        })
        .from(products)
        .innerJoin(categories, eq(products.categoryId, categories.id))
        .where(and(eq(products.slug, slug), eq(products.isActive, true)))
        .limit(1);

      if (!row) return null;

      const variants = await db
        .select({
          id: productVariants.id,
          size: productVariants.size,
          color: productVariants.color,
          sku: productVariants.sku,
          stock: productVariants.stock,
        })
        .from(productVariants)
        .where(eq(productVariants.productId, row.id));

      variants.sort((a, b) => SIZE_ORDER.indexOf(a.size) - SIZE_ORDER.indexOf(b.size));

      return {
        id: row.id,
        title: row.title,
        slug: row.slug,
        description: row.description,
        fabric: row.fabric,
        occasion: row.occasion,
        hsnCode: row.hsnCode,
        weightGrams: row.weightGrams,
        priceInPaise: row.priceInPaise,
        compareAtPaise: row.compareAtPaise,
        images: row.images,
        isActive: row.isActive,
        category: {
          id: row.categoryId,
          name: row.categoryName,
          slug: row.categorySlug,
        },
        variants,
      };
    },
    [`catalog-product-${slug}`],
    { tags: [`product:${slug}`, 'products'], revalidate: 1800 }
  );

  return cachedFn();
}
