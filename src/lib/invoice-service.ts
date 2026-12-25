import { eq, sql } from 'drizzle-orm';
import type { Database } from '@/db';
import {
  invoices,
  invoiceSequences,
  orderItems,
  orders,
  users,
  type InvoiceBuyerSnapshot,
  type InvoiceHsnSummaryRow,
  type InvoiceSellerSnapshot,
  type InvoiceTotalsSnapshot,
} from '@/db/schema';
import { env } from '@/env';
import {
  getIndianFinancialYear,
  getStateNameByCode,
  paiseToIndianWords,
} from './gst';

type DbExecutor = Pick<Database, 'select' | 'insert' | 'update' | 'execute'>;

/**
 * Pure formatter helper so tests can verify sequential FY invoice formatting deterministically.
 */
export function formatSequentialInvoiceNumber(
  prefix: string,
  financialYear: string,
  sequenceNumber: number
): string {
  return `${prefix}/${financialYear}/${String(sequenceNumber).padStart(5, '0')}`;
}

/**
 * Atomically issues a gap-free sequential GST Tax Invoice inside an existing DB transaction.
 * Idempotent by orderId: returns existing invoice if already issued.
 */
export async function issueInvoiceInTransaction(tx: DbExecutor, orderId: string) {
  const existing = await tx
    .select()
    .from(invoices)
    .where(eq(invoices.orderId, orderId))
    .limit(1);

  if (existing[0]) {
    return existing[0];
  }

  const [order] = await tx
    .select()
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!order) {
    throw new Error(`Cannot issue invoice: order ${orderId} not found`);
  }

  const items = await tx
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));

  const [buyerUser] = await tx
    .select({ name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, order.userId))
    .limit(1);

  const financialYear = getIndianFinancialYear();

  // Atomic gap-free sequence upsert & increment inside the same PostgreSQL transaction
  const seqRows = await tx
    .insert(invoiceSequences)
    .values({ financialYear, lastSeq: 1 })
    .onConflictDoUpdate({
      target: invoiceSequences.financialYear,
      set: {
        lastSeq: sql`${invoiceSequences.lastSeq} + 1`,
      },
    })
    .returning({ lastSeq: invoiceSequences.lastSeq });

  const sequenceNumber = seqRows[0]?.lastSeq;
  if (!sequenceNumber) {
    throw new Error('Failed to allocate sequential invoice number');
  }

  const invoiceNumber = formatSequentialInvoiceNumber(
    env.INVOICE_PREFIX,
    financialYear,
    sequenceNumber
  );

  const sellerSnapshot: InvoiceSellerSnapshot = {
    legalName: env.STORE_LEGAL_NAME,
    gstin: env.STORE_GSTIN,
    registeredAddress: env.STORE_REGISTERED_ADDRESS,
    stateCode: env.STORE_GST_STATE_CODE,
    stateName: getStateNameByCode(env.STORE_GST_STATE_CODE),
  };

  const buyerSnapshot: InvoiceBuyerSnapshot = {
    name: order.shippingAddressSnapshot.fullName || buyerUser?.name || 'Customer',
    email: buyerUser?.email,
    phone: order.shippingAddressSnapshot.phone,
    shippingAddress: order.shippingAddressSnapshot,
    placeOfSupplyStateCode: order.gstPlaceOfSupplyStateCode,
    placeOfSupplyStateName: getStateNameByCode(order.gstPlaceOfSupplyStateCode),
    supplyType: order.gstSupplyType,
  };

  const hsnMap = new Map<string, InvoiceHsnSummaryRow>();
  for (const item of items) {
    const key = `${item.hsnCodeSnapshot}:${item.gstRateBps}`;
    const bucket = hsnMap.get(key) ?? {
      hsnCode: item.hsnCodeSnapshot,
      description: 'Women Ethnic Apparel (Kurtis)',
      gstRateBps: item.gstRateBps,
      taxableValuePaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      totalTaxPaise: 0,
      totalValuePaise: 0,
    };
    bucket.taxableValuePaise += item.taxableValuePaise;
    bucket.cgstPaise += item.cgstPaise;
    bucket.sgstPaise += item.sgstPaise;
    bucket.igstPaise += item.igstPaise;
    bucket.totalTaxPaise += item.cgstPaise + item.sgstPaise + item.igstPaise;
    bucket.totalValuePaise += item.lineTotalPaise;
    hsnMap.set(key, bucket);
  }

  if (order.shippingPaise > 0) {
    const shippingTax = order.shippingCgstPaise + order.shippingSgstPaise + order.shippingIgstPaise;
    const maxRate = items.reduce((m, i) => Math.max(m, i.gstRateBps), 500);
    hsnMap.set(`996812:${maxRate}`, {
      hsnCode: '996812',
      description: 'Courier & Delivery Charges',
      gstRateBps: maxRate,
      taxableValuePaise: order.shippingTaxablePaise,
      cgstPaise: order.shippingCgstPaise,
      sgstPaise: order.shippingSgstPaise,
      igstPaise: order.shippingIgstPaise,
      totalTaxPaise: shippingTax,
      totalValuePaise: order.shippingPaise,
    });
  }

  const totalTaxPaise =
    order.cgstPaise +
    order.sgstPaise +
    order.igstPaise +
    order.shippingCgstPaise +
    order.shippingSgstPaise +
    order.shippingIgstPaise;

  const totalsSnapshot: InvoiceTotalsSnapshot = {
    subtotalPaise: order.subtotalPaise,
    taxableSubtotalPaise: order.taxableSubtotalPaise,
    cgstPaise: order.cgstPaise,
    sgstPaise: order.sgstPaise,
    igstPaise: order.igstPaise,
    shippingPaise: order.shippingPaise,
    shippingTaxablePaise: order.shippingTaxablePaise,
    shippingCgstPaise: order.shippingCgstPaise,
    shippingSgstPaise: order.shippingSgstPaise,
    shippingIgstPaise: order.shippingIgstPaise,
    grandTotalPaise: order.totalPaise,
    totalTaxPaise,
    amountInWords: paiseToIndianWords(order.totalPaise),
  };

  const [createdInvoice] = await tx
    .insert(invoices)
    .values({
      invoiceNumber,
      financialYear,
      sequenceNumber,
      orderId: order.id,
      sellerSnapshot,
      buyerSnapshot,
      hsnSummarySnapshot: Array.from(hsnMap.values()),
      totalsSnapshot,
    })
    .returning();

  if (!createdInvoice) {
    throw new Error('Failed to persist immutable GST tax invoice');
  }

  return createdInvoice;
}
