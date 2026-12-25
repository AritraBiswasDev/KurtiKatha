import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { categories, products, productVariants } from '@/db/schema';
import { requireAdmin } from '@/lib/auth-guard';
import { getCachedCategories } from '@/lib/catalog';
import { AdminProductManager, type AdminProductRow } from '@/components/admin/admin-product-manager';

export const dynamic = 'force-dynamic';

const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

export default async function AdminProductsPage() {
  await requireAdmin();

  const [categoryList, productRows, variantRows] = await Promise.all([
    getCachedCategories(),
    db
      .select({
        id: products.id,
        title: products.title,
        slug: products.slug,
        fabric: products.fabric,
        hsnCode: products.hsnCode,
        weightGrams: products.weightGrams,
        priceInPaise: products.priceInPaise,
        isActive: products.isActive,
        images: products.images,
        categoryName: categories.name,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .orderBy(desc(products.createdAt)),
    db
      .select({
        id: productVariants.id,
        productId: productVariants.productId,
        size: productVariants.size,
        color: productVariants.color,
        sku: productVariants.sku,
        stock: productVariants.stock,
      })
      .from(productVariants)
      .orderBy(asc(productVariants.sku)),
  ]);

  const variantsByProduct = new Map<string, AdminProductRow['variants']>();
  for (const v of variantRows) {
    const list = variantsByProduct.get(v.productId) ?? [];
    list.push({
      id: v.id,
      size: v.size,
      color: v.color,
      sku: v.sku,
      stock: v.stock,
    });
    variantsByProduct.set(v.productId, list);
  }

  const initialProducts: AdminProductRow[] = productRows.map((p) => {
    const vars = variantsByProduct.get(p.id) ?? [];
    vars.sort((a, b) => SIZE_ORDER.indexOf(a.size) - SIZE_ORDER.indexOf(b.size));
    return {
      id: p.id,
      title: p.title,
      slug: p.slug,
      fabric: p.fabric,
      hsnCode: p.hsnCode,
      weightGrams: p.weightGrams,
      priceInPaise: p.priceInPaise,
      isActive: p.isActive,
      categoryName: p.categoryName,
      imageUrl:
        p.images[0]?.url ||
        'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=800&q=80',
      variants: vars,
    };
  });

  return <AdminProductManager initialProducts={initialProducts} categories={categoryList} />;
}
