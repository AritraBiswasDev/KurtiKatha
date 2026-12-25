import crypto from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, type Database } from '@/db';
import {
  addresses,
  orderItems,
  orders,
  products,
  productVariants,
  type ShippingAddressSnapshot,
} from '@/db/schema';
import { env } from '@/env';
import { calculateOrderGst, isValidGstStateCode, type GstOrderSummary } from './gst';
import {
  calculateDelhiveryShippingRate,
  checkPincodeServiceability,
  indianPincodeSchema,
  type PincodeServiceability,
} from './delhivery';

type DbExecutor = Pick<Database, 'select' | 'insert' | 'update' | 'execute'>;

export const checkoutItemSchema = z.object({
  variantId: z.string().uuid('Invalid product variant ID'),
  quantity: z.coerce.number().int().min(1).max(20),
});

export const addressInputSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  phone: z
    .string()
    .trim()
    .regex(/^[6-9][0-9]{9}$/, 'Enter a valid 10-digit Indian mobile number'),
  line1: z.string().trim().min(5, 'Address line 1 is required').max(255),
  line2: z.string().trim().max(255).optional().nullable(),
  city: z.string().trim().min(2, 'City is required').max(100),
  state: z.string().trim().min(2, 'State is required').max(100),
  stateCode: z
    .string()
    .trim()
    .refine(isValidGstStateCode, 'Invalid 2-digit Indian GST state code'),
  pincode: indianPincodeSchema,
  isDefault: z.boolean().optional().default(false),
});

export class CheckoutValidationError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'CheckoutValidationError';
    this.statusCode = statusCode;
  }
}

export function generateOrderNumber(): string {
  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(new Date())
    .replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `KK-${dateStr}-${rand}`;
}

export async function restoreOrderStockInTransaction(
  tx: DbExecutor,
  orderId: string
): Promise<boolean> {
  // Atomic single-restoration guard prevents double-restocking across retried webhooks or RTO+Refund races
  const claimed = await tx
    .update(orders)
    .set({ stockRestored: true })
    .where(and(eq(orders.id, orderId), eq(orders.stockRestored, false)))
    .returning({ id: orders.id });

  if (claimed.length === 0) {
    return false;
  }

  const items = await tx
    .select({
      variantId: orderItems.variantId,
      quantity: orderItems.quantity,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));

  for (const item of items) {
    await tx
      .update(productVariants)
      .set({
        stock: sql`${productVariants.stock} + ${item.quantity}`,
      })
      .where(eq(productVariants.id, item.variantId));
  }

  return true;
}

export async function resolveCheckoutAddress(params: {
  userId: string;
  addressId?: string;
  addressInput?: z.infer<typeof addressInputSchema>;
}): Promise<ShippingAddressSnapshot> {
  if (params.addressId) {
    const [addr] = await db
      .select()
      .from(addresses)
      .where(and(eq(addresses.id, params.addressId), eq(addresses.userId, params.userId)))
      .limit(1);

    if (!addr) {
      throw new CheckoutValidationError('Saved delivery address not found.', 404);
    }

    if (!isValidGstStateCode(addr.stateCode)) {
      throw new CheckoutValidationError('Saved address has an invalid GST state code.', 400);
    }

    return {
      fullName: addr.fullName,
      phone: addr.phone,
      line1: addr.line1,
      line2: addr.line2,
      city: addr.city,
      state: addr.state,
      stateCode: addr.stateCode,
      pincode: addr.pincode,
    };
  }

  if (params.addressInput) {
    const parsed = addressInputSchema.safeParse(params.addressInput);
    if (!parsed.success) {
      throw new CheckoutValidationError(
        parsed.error.issues[0]?.message || 'Invalid delivery address',
        400
      );
    }
    return {
      fullName: parsed.data.fullName,
      phone: parsed.data.phone,
      line1: parsed.data.line1,
      line2: parsed.data.line2 ?? null,
      city: parsed.data.city,
      state: parsed.data.state,
      stateCode: parsed.data.stateCode,
      pincode: parsed.data.pincode,
    };
  }

  throw new CheckoutValidationError('Delivery address is required.', 400);
}

export async function computeServerCheckoutSummary(params: {
  items: Array<z.infer<typeof checkoutItemSchema>>;
  address: ShippingAddressSnapshot;
  shippingMode: 'EXPRESS' | 'SURFACE';
}): Promise<{
  gst: GstOrderSummary;
  pincodeInfo: PincodeServiceability;
  freeShippingApplied: boolean;
}> {
  if (params.items.length === 0) {
    throw new CheckoutValidationError('Your shopping bag is empty.', 400);
  }

  // Merge duplicate variantIds safely
  const qtyByVariant = new Map<string, number>();
  for (const item of params.items) {
    qtyByVariant.set(item.variantId, (qtyByVariant.get(item.variantId) ?? 0) + item.quantity);
  }
  const variantIds = Array.from(qtyByVariant.keys());

  const rows = await db
    .select({
      variantId: productVariants.id,
      size: productVariants.size,
      stock: productVariants.stock,
      productId: products.id,
      title: products.title,
      hsnCode: products.hsnCode,
      priceInPaise: products.priceInPaise,
      weightGrams: products.weightGrams,
      isActive: products.isActive,
    })
    .from(productVariants)
    .innerJoin(products, eq(productVariants.productId, products.id))
    .where(inArray(productVariants.id, variantIds));

  const rowMap = new Map(rows.map((r) => [r.variantId, r]));

  let rawSubtotalPaise = 0;
  let totalWeightGrams = 0;

  const gstLines = variantIds.map((vid) => {
    const row = rowMap.get(vid);
    if (!row || !row.isActive) {
      throw new CheckoutValidationError('One or more selected kurtis are no longer available.', 400);
    }
    const qty = qtyByVariant.get(vid)!;
    if (row.stock < qty) {
      throw new CheckoutValidationError(
        `Insufficient stock for ${row.title} (Size ${row.size}). Only ${row.stock} left.`,
        409
      );
    }
    rawSubtotalPaise += row.priceInPaise * qty;
    totalWeightGrams += row.weightGrams * qty;

    return {
      productId: row.productId,
      variantId: row.variantId,
      title: row.title,
      size: row.size,
      hsnCode: row.hsnCode,
      unitPricePaise: row.priceInPaise,
      weightGrams: row.weightGrams,
      quantity: qty,
    };
  });

  // 1. Validate Delhivery Pincode Serviceability
  const pincodeInfo = await checkPincodeServiceability(params.address.pincode);
  if (!pincodeInfo.serviceable) {
    throw new CheckoutValidationError(
      `Delivery pincode ${params.address.pincode} is currently not serviceable by Delhivery.`,
      400
    );
  }

  // 2. Server-side Delhivery Rate Calculation
  const rate = await calculateDelhiveryShippingRate({
    destinationPincode: params.address.pincode,
    totalWeightGrams,
    subtotalPaise: rawSubtotalPaise,
    mode: params.shippingMode,
  });

  // 3. Server-side Indian GST Engine
  const gst = calculateOrderGst({
    items: gstLines,
    shippingPaise: rate.customerShippingPaise,
    buyerStateCode: params.address.stateCode,
    sellerStateCode: env.STORE_GST_STATE_CODE,
    apparelThresholdPaise: env.APPAREL_GST_THRESHOLD_PAISE,
  });

  return {
    gst,
    pincodeInfo,
    freeShippingApplied: rate.freeShippingApplied,
  };
}

export function verifySharedSecretTimingSafe(provided: string | null, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Atomic inventory reservation query helper used in PostgreSQL transaction.
 */
export async function reserveVariantStockAtomically(
  tx: DbExecutor,
  variantId: string,
  quantity: number
): Promise<boolean> {
  const updated = await tx
    .update(productVariants)
    .set({
      stock: sql`${productVariants.stock} - ${quantity}`,
    })
    .where(and(eq(productVariants.id, variantId), sql`${productVariants.stock} >= ${quantity}`))
    .returning({ id: productVariants.id });

  return updated.length === 1;
}

export function isAllowedCourierStatusTransition(
  currentStatus: string,
  nextStatus: string
): boolean {
  if (
    currentStatus === 'CANCELLED' ||
    currentStatus === 'REFUNDED' ||
    currentStatus === 'RTO_DELIVERED' ||
    currentStatus === 'PENDING_PAYMENT'
  ) {
    return false;
  }

  if (
    currentStatus === 'DELIVERED' &&
    nextStatus !== 'DELIVERED' &&
    nextStatus !== 'RTO_INITIATED' &&
    nextStatus !== 'RTO_DELIVERED'
  ) {
    return false;
  }

  return true;
}

export async function findOrderByOrderNumber(orderNumber: string) {
  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  return order ?? null;
}
