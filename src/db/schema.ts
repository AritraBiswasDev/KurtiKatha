import { sql } from 'drizzle-orm';
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  varchar,
  char,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
  check,
} from 'drizzle-orm/pg-core';

// ============================================================================
// Enums
// ============================================================================

export const userRoleEnum = pgEnum('user_role', ['CUSTOMER', 'ADMIN']);

export const variantSizeEnum = pgEnum('variant_size', ['XS', 'S', 'M', 'L', 'XL', 'XXL']);

export const orderStatusEnum = pgEnum('order_status', [
  'PENDING_PAYMENT',
  'PAID',
  'PACKED',
  'MANIFESTED',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'RTO_INITIATED',
  'RTO_DELIVERED',
  'CANCELLED',
  'REFUNDED',
]);

export const paymentMethodEnum = pgEnum('payment_method', ['RAZORPAY', 'COD']);

export const gstSupplyTypeEnum = pgEnum('gst_supply_type', ['INTRA_STATE', 'INTER_STATE']);

export const shippingModeEnum = pgEnum('shipping_mode', ['SURFACE', 'EXPRESS']);

export const webhookProviderEnum = pgEnum('webhook_provider', ['RAZORPAY', 'DELHIVERY']);

// ============================================================================
// JSONB Snapshot Types
// ============================================================================

export interface ProductImage {
  url: string;
  alt: string;
  publicId?: string;
}

export interface ShippingAddressSnapshot {
  fullName: string;
  phone: string;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
}

export interface InvoiceSellerSnapshot {
  legalName: string;
  gstin: string;
  registeredAddress: string;
  stateCode: string;
  stateName: string;
}

export interface InvoiceBuyerSnapshot {
  name: string;
  email?: string;
  phone: string;
  shippingAddress: ShippingAddressSnapshot;
  placeOfSupplyStateCode: string;
  placeOfSupplyStateName: string;
  supplyType: 'INTRA_STATE' | 'INTER_STATE';
}

export interface InvoiceHsnSummaryRow {
  hsnCode: string;
  description: string;
  gstRateBps: number;
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  totalValuePaise: number;
}

export interface InvoiceTotalsSnapshot {
  subtotalPaise: number;
  taxableSubtotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  shippingPaise: number;
  shippingTaxablePaise: number;
  shippingCgstPaise: number;
  shippingSgstPaise: number;
  shippingIgstPaise: number;
  grandTotalPaise: number;
  totalTaxPaise: number;
  amountInWords: string;
}

export interface TrackingScan {
  status: string;
  statusCode?: string;
  location: string;
  instructions?: string;
  timestamp: string;
}

// ============================================================================
// 1. Better Auth Tables (users, sessions, accounts, verifications)
// ============================================================================

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  role: userRoleEnum('role').notNull().default('CUSTOMER'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (table) => [index('sessions_user_id_idx').on(table.userId)]
);

export const accounts = pgTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('accounts_user_id_idx').on(table.userId)]
);

export const verifications = pgTable('verifications', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

// ============================================================================
// 2. Categories
// ============================================================================

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 120 }).notNull(),
    slug: varchar('slug', { length: 120 }).notNull(),
    imageUrl: text('image_url').notNull(),
  },
  (table) => [uniqueIndex('categories_slug_uidx').on(table.slug)]
);

// ============================================================================
// 3. Products
// ============================================================================

export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    title: varchar('title', { length: 200 }).notNull(),
    slug: varchar('slug', { length: 220 }).notNull(),
    description: text('description').notNull(),
    fabric: varchar('fabric', { length: 100 }).notNull(),
    occasion: varchar('occasion', { length: 100 }).notNull(),
    hsnCode: varchar('hsn_code', { length: 10 }).notNull().default('6206'),
    weightGrams: integer('weight_grams').notNull().default(350),
    priceInPaise: integer('price_in_paise').notNull(),
    compareAtPaise: integer('compare_at_paise'),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    images: jsonb('images').$type<ProductImage[]>().notNull().default([]),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('products_slug_uidx').on(table.slug),
    index('products_active_category_created_idx').on(table.isActive, table.categoryId, table.createdAt),
    check('products_price_positive', sql`${table.priceInPaise} > 0`),
    check('products_weight_positive', sql`${table.weightGrams} > 0`),
  ]
);

// ============================================================================
// 4. Product Variants
// ============================================================================

export const productVariants = pgTable(
  'product_variants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    size: variantSizeEnum('size').notNull(),
    color: varchar('color', { length: 64 }).notNull(),
    sku: varchar('sku', { length: 80 }).notNull(),
    stock: integer('stock').notNull().default(0),
  },
  (table) => [
    uniqueIndex('product_variants_sku_uidx').on(table.sku),
    index('product_variants_product_id_idx').on(table.productId),
    check('product_variants_stock_non_negative', sql`${table.stock} >= 0`),
  ]
);

// ============================================================================
// 5. Addresses
// ============================================================================

export const addresses = pgTable(
  'addresses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    fullName: varchar('full_name', { length: 120 }).notNull(),
    phone: varchar('phone', { length: 15 }).notNull(),
    line1: varchar('line1', { length: 255 }).notNull(),
    line2: varchar('line2', { length: 255 }),
    city: varchar('city', { length: 100 }).notNull(),
    state: varchar('state', { length: 100 }).notNull(),
    stateCode: char('state_code', { length: 2 }).notNull(),
    pincode: varchar('pincode', { length: 6 }).notNull(),
    isDefault: boolean('is_default').notNull().default(false),
  },
  (table) => [index('addresses_user_id_idx').on(table.userId)]
);

// ============================================================================
// 6. Orders
// ============================================================================

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderNumber: varchar('order_number', { length: 32 }).notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: orderStatusEnum('status').notNull().default('PENDING_PAYMENT'),
    paymentMethod: paymentMethodEnum('payment_method').notNull(),
    razorpayOrderId: varchar('razorpay_order_id', { length: 64 }),
    razorpayPaymentId: varchar('razorpay_payment_id', { length: 64 }),
    gstPlaceOfSupplyStateCode: char('gst_place_of_supply_state_code', { length: 2 }).notNull(),
    gstSupplyType: gstSupplyTypeEnum('gst_supply_type').notNull(),
    subtotalPaise: integer('subtotal_paise').notNull(),
    taxableSubtotalPaise: integer('taxable_subtotal_paise').notNull(),
    cgstPaise: integer('cgst_paise').notNull().default(0),
    sgstPaise: integer('sgst_paise').notNull().default(0),
    igstPaise: integer('igst_paise').notNull().default(0),
    shippingPaise: integer('shipping_paise').notNull().default(0),
    shippingTaxablePaise: integer('shipping_taxable_paise').notNull().default(0),
    shippingCgstPaise: integer('shipping_cgst_paise').notNull().default(0),
    shippingSgstPaise: integer('shipping_sgst_paise').notNull().default(0),
    shippingIgstPaise: integer('shipping_igst_paise').notNull().default(0),
    totalPaise: integer('total_paise').notNull(),
    shippingAddressSnapshot: jsonb('shipping_address_snapshot')
      .$type<ShippingAddressSnapshot>()
      .notNull(),
    stockRestored: boolean('stock_restored').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('orders_order_number_uidx').on(table.orderNumber),
    uniqueIndex('orders_razorpay_order_id_uidx').on(table.razorpayOrderId),
    index('orders_user_created_idx').on(table.userId, table.createdAt),
    index('orders_status_created_idx').on(table.status, table.createdAt),
  ]
);

// ============================================================================
// 7. Order Items
// ============================================================================

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => productVariants.id, { onDelete: 'restrict' }),
    titleSnapshot: varchar('title_snapshot', { length: 200 }).notNull(),
    sizeSnapshot: variantSizeEnum('size_snapshot').notNull(),
    hsnCodeSnapshot: varchar('hsn_code_snapshot', { length: 10 }).notNull(),
    gstRateBps: integer('gst_rate_bps').notNull(),
    unitPricePaiseSnapshot: integer('unit_price_paise_snapshot').notNull(),
    taxableValuePaise: integer('taxable_value_paise').notNull(),
    cgstPaise: integer('cgst_paise').notNull().default(0),
    sgstPaise: integer('sgst_paise').notNull().default(0),
    igstPaise: integer('igst_paise').notNull().default(0),
    lineTotalPaise: integer('line_total_paise').notNull(),
    weightGramsSnapshot: integer('weight_grams_snapshot').notNull(),
    quantity: integer('quantity').notNull(),
  },
  (table) => [
    index('order_items_order_id_idx').on(table.orderId),
    index('order_items_variant_id_idx').on(table.variantId),
    check('order_items_quantity_positive', sql`${table.quantity} > 0`),
  ]
);

// ============================================================================
// 8. Invoice Sequences (Gap-free atomic per Indian FY)
// ============================================================================

export const invoiceSequences = pgTable('invoice_sequences', {
  financialYear: varchar('financial_year', { length: 5 }).primaryKey(),
  lastSeq: integer('last_seq').notNull().default(0),
});

// ============================================================================
// 9. Invoices (Immutable Tax Invoice Snapshots)
// ============================================================================

export const invoices = pgTable(
  'invoices',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    invoiceNumber: varchar('invoice_number', { length: 32 }).notNull(),
    financialYear: varchar('financial_year', { length: 5 }).notNull(),
    sequenceNumber: integer('sequence_number').notNull(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
    sellerSnapshot: jsonb('seller_snapshot').$type<InvoiceSellerSnapshot>().notNull(),
    buyerSnapshot: jsonb('buyer_snapshot').$type<InvoiceBuyerSnapshot>().notNull(),
    hsnSummarySnapshot: jsonb('hsn_summary_snapshot').$type<InvoiceHsnSummaryRow[]>().notNull(),
    totalsSnapshot: jsonb('totals_snapshot').$type<InvoiceTotalsSnapshot>().notNull(),
  },
  (table) => [
    uniqueIndex('invoices_invoice_number_uidx').on(table.invoiceNumber),
    uniqueIndex('invoices_order_id_uidx').on(table.orderId),
    uniqueIndex('invoices_fy_seq_uidx').on(table.financialYear, table.sequenceNumber),
  ]
);

// ============================================================================
// 10. Shipments (Delhivery AWB & Scan Timeline)
// ============================================================================

export const shipments = pgTable(
  'shipments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    carrier: varchar('carrier', { length: 32 }).notNull().default('DELHIVERY'),
    waybill: varchar('waybill', { length: 64 }).notNull(),
    shippingMode: shippingModeEnum('shipping_mode').notNull().default('EXPRESS'),
    pickupLocation: varchar('pickup_location', { length: 128 }).notNull(),
    carrierStatus: varchar('carrier_status', { length: 64 }).notNull().default('MANIFESTED'),
    estimatedDelivery: timestamp('estimated_delivery', { withTimezone: true }),
    trackingScans: jsonb('tracking_scans').$type<TrackingScan[]>().notNull().default([]),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('shipments_order_id_uidx').on(table.orderId),
    uniqueIndex('shipments_waybill_uidx').on(table.waybill),
  ]
);

// ============================================================================
// 11. Webhook Events (Strict Idempotency)
// ============================================================================

export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    provider: webhookProviderEnum('provider').notNull(),
    eventId: varchar('event_id', { length: 128 }).notNull(),
    eventType: varchar('event_type', { length: 64 }).notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('webhook_events_provider_event_id_uidx').on(table.provider, table.eventId),
    index('webhook_events_provider_idx').on(table.provider, table.processedAt),
  ]
);
