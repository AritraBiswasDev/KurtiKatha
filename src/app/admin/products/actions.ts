'use server';

import { revalidateTag } from 'next/cache';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { products, productVariants } from '@/db/schema';
import { requireAdmin } from '@/lib/auth-guard';
import { logger } from '@/lib/logger';

const variantInputSchema = z.object({
  size: z.enum(['XS', 'S', 'M', 'L', 'XL', 'XXL']),
  color: z.string().trim().min(1).max(64),
  sku: z.string().trim().min(2).max(80),
  stock: z.coerce.number().int().min(0).max(100_000),
});

const createProductSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200),
  slug: z
    .string()
    .trim()
    .min(3)
    .max(220)
    .regex(/^[a-z0-9-]+$/, 'Slug must contain lowercase letters, numbers, and hyphens only'),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(4000),
  fabric: z.string().trim().min(2).max(100),
  occasion: z.string().trim().min(2).max(100),
  hsnCode: z.string().trim().regex(/^[0-9]{4,8}$/, 'HSN code must be 4-8 digits').default('6206'),
  weightGrams: z.coerce.number().int().min(50).max(10_000).default(350),
  priceInPaise: z.coerce.number().int().min(100, 'Price must be at least ₹1').max(50_000_000),
  compareAtPaise: z.coerce.number().int().min(0).optional().nullable(),
  categoryId: z.string().uuid('Select a valid category'),
  imageUrl: z
    .string()
    .url('Valid image URL is required')
    .refine((u) => u.startsWith('https://'), 'Image URL must use HTTPS'),
  imageAlt: z.string().trim().min(2).max(200).optional(),
  variants: z.array(variantInputSchema).min(1, 'At least one size variant is required'),
});

const updateStockSchema = z.object({
  variantId: z.string().uuid(),
  stock: z.coerce.number().int().min(0).max(100_000),
});

const toggleActiveSchema = z.object({
  productId: z.string().uuid(),
  isActive: z.boolean(),
});

const deleteProductSchema = z.object({
  productId: z.string().uuid(),
});

export async function createProductAction(input: z.infer<typeof createProductSchema>) {
  const admin = await requireAdmin();
  const parsed = createProductSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || 'Invalid product data' };
  }

  const data = parsed.data;

  try {
    const created = await db.transaction(async (tx) => {
      const [prod] = await tx
        .insert(products)
        .values({
          title: data.title,
          slug: data.slug,
          description: data.description,
          fabric: data.fabric,
          occasion: data.occasion,
          hsnCode: data.hsnCode,
          weightGrams: data.weightGrams,
          priceInPaise: data.priceInPaise,
          compareAtPaise:
            data.compareAtPaise && data.compareAtPaise > data.priceInPaise
              ? data.compareAtPaise
              : null,
          categoryId: data.categoryId,
          images: [{ url: data.imageUrl, alt: data.imageAlt || data.title }],
          isActive: true,
        })
        .returning({ id: products.id, slug: products.slug });

      if (!prod) {
        throw new Error('Failed to create product');
      }

      await tx.insert(productVariants).values(
        data.variants.map((v) => ({
          productId: prod.id,
          size: v.size,
          color: v.color,
          sku: v.sku,
          stock: v.stock,
        }))
      );

      return prod;
    });

    revalidateTag('products', 'max');
    revalidateTag(`product:${created.slug}`, 'max');
    revalidateTag('categories', 'max');

    logger.info({ adminId: admin.user.id, productId: created.id }, 'Admin created product');
    return { ok: true as const, productId: created.id };
  } catch (err) {
    logger.error({ err, adminId: admin.user.id }, 'Failed to create product');
    return {
      ok: false as const,
      error: 'Could not save product. Ensure slug and variant SKUs are unique.',
    };
  }
}

export async function updateVariantStockAction(input: z.infer<typeof updateStockSchema>) {
  const admin = await requireAdmin();
  const parsed = updateStockSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: 'Invalid stock value' };
  }

  const [updated] = await db
    .update(productVariants)
    .set({ stock: parsed.data.stock })
    .where(eq(productVariants.id, parsed.data.variantId))
    .returning({ productId: productVariants.productId });

  if (!updated) {
    return { ok: false as const, error: 'Variant not found' };
  }

  const [prod] = await db
    .select({ slug: products.slug })
    .from(products)
    .where(eq(products.id, updated.productId))
    .limit(1);

  revalidateTag('products', 'max');
  if (prod?.slug) {
    revalidateTag(`product:${prod.slug}`, 'max');
  }

  logger.info(
    { adminId: admin.user.id, variantId: parsed.data.variantId, stock: parsed.data.stock },
    'Admin updated variant stock'
  );
  return { ok: true as const };
}

export async function toggleProductActiveAction(input: z.infer<typeof toggleActiveSchema>) {
  const admin = await requireAdmin();
  const parsed = toggleActiveSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: 'Invalid input' };
  }

  const [updated] = await db
    .update(products)
    .set({ isActive: parsed.data.isActive })
    .where(eq(products.id, parsed.data.productId))
    .returning({ slug: products.slug });

  if (!updated) {
    return { ok: false as const, error: 'Product not found' };
  }

  revalidateTag('products', 'max');
  revalidateTag(`product:${updated.slug}`, 'max');

  logger.info(
    { adminId: admin.user.id, productId: parsed.data.productId, isActive: parsed.data.isActive },
    'Admin toggled product visibility'
  );
  return { ok: true as const };
}

export async function deleteProductAction(input: z.infer<typeof deleteProductSchema>) {
  const admin = await requireAdmin();
  const parsed = deleteProductSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: 'Invalid product ID' };
  }

  try {
    const [deleted] = await db
      .delete(products)
      .where(eq(products.id, parsed.data.productId))
      .returning({ slug: products.slug });

    if (!deleted) {
      return { ok: false as const, error: 'Product not found' };
    }

    revalidateTag('products', 'max');
    revalidateTag(`product:${deleted.slug}`, 'max');

    logger.info({ adminId: admin.user.id, productId: parsed.data.productId }, 'Admin deleted product');
    return { ok: true as const };
  } catch (err) {
    logger.warn({ err, productId: parsed.data.productId }, 'Product deletion blocked by existing order refs');
    return {
      ok: false as const,
      error: 'Cannot delete a product referenced by existing orders; deactivate it instead.',
    };
  }
}
