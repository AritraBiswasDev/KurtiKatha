import { describe, expect, it, vi } from 'vitest';
import { getIndianFinancialYear } from '@/lib/gst';

// Provide minimal schema-valid env values so importing invoice-service does not fail env check
vi.mock('@/env', () => ({
  env: {
    INVOICE_PREFIX: 'KK',
    STORE_LEGAL_NAME: 'KurtiKatha Ethnic Wear Pvt. Ltd.',
    STORE_GSTIN: '19AABCK1234D1Z5',
    STORE_REGISTERED_ADDRESS: '14B Gariahat Road, Kolkata - 700019',
    STORE_GST_STATE_CODE: '19',
    APPAREL_GST_THRESHOLD_PAISE: 100_000,
  },
}));

import {
  formatSequentialInvoiceNumber,
  issueInvoiceInTransaction,
} from '@/lib/invoice-service';
import { invoices, invoiceSequences, orderItems, orders, users } from '@/db/schema';

describe('Sequential Gap-Free GST Invoice Numbering & FY Rollover', () => {
  it('computes Indian Financial Year strictly in Asia/Kolkata (IST) boundary', () => {
    // 2026-03-31 23:59:59 IST = 2026-03-31T18:29:59Z -> FY 25-26
    expect(getIndianFinancialYear(new Date('2026-03-31T18:29:59.000Z'))).toBe('25-26');
    // 2026-04-01 00:00:00 IST = 2026-03-31T18:30:00Z -> FY 26-27
    expect(getIndianFinancialYear(new Date('2026-03-31T18:30:00.000Z'))).toBe('26-27');
    // 2027-03-31 23:59:59 IST = 2027-03-31T18:29:59Z -> FY 26-27
    expect(getIndianFinancialYear(new Date('2027-03-31T18:29:59.000Z'))).toBe('26-27');
    // 2027-04-01 00:00:00 IST = 2027-03-31T18:30:00Z -> FY 27-28
    expect(getIndianFinancialYear(new Date('2027-03-31T18:30:00.000Z'))).toBe('27-28');
  });

  it('formats zero-padded sequential invoice numbers cleanly', () => {
    expect(formatSequentialInvoiceNumber('KK', '26-27', 1)).toBe('KK/26-27/00001');
    expect(formatSequentialInvoiceNumber('KK', '26-27', 42)).toBe('KK/26-27/00042');
    expect(formatSequentialInvoiceNumber('KK', '26-27', 100_005)).toBe('KK/26-27/100005');
  });

  it('issues gap-free sequential invoices concurrently and stays idempotent per orderId', async () => {
    // In-memory stateful transactional store simulating PostgreSQL row-level serialization
    const seqMap = new Map<string, number>();
    const invoiceByOrder = new Map<string, Record<string, unknown>>();
    let mutex = Promise.resolve();

    const makeMockTx = (orderId: string) => {
      let currentTable: unknown = null;

      return {
        select: () => ({
          from: (tbl: unknown) => {
            currentTable = tbl;
            return {
              where: () => {
                const exec = () => {
                  if (currentTable === invoices) {
                    const inv = invoiceByOrder.get(orderId);
                    return Promise.resolve(inv ? [inv] : []);
                  }
                  if (currentTable === orders) {
                    return Promise.resolve([
                      {
                        id: orderId,
                        orderNumber: `KK-20261225-${orderId}`,
                        userId: 'user-1',
                        gstPlaceOfSupplyStateCode: '19',
                        gstSupplyType: 'INTRA_STATE',
                        subtotalPaise: 99_900,
                        taxableSubtotalPaise: 95_143,
                        cgstPaise: 2_378,
                        sgstPaise: 2_379,
                        igstPaise: 0,
                        shippingPaise: 0,
                        shippingTaxablePaise: 0,
                        shippingCgstPaise: 0,
                        shippingSgstPaise: 0,
                        shippingIgstPaise: 0,
                        totalPaise: 99_900,
                        shippingAddressSnapshot: {
                          fullName: 'Ananya',
                          phone: '9830011223',
                          line1: '42 Rashbehari Ave',
                          city: 'Kolkata',
                          state: 'West Bengal',
                          stateCode: '19',
                          pincode: '700029',
                        },
                      },
                    ]);
                  }
                  if (currentTable === orderItems) {
                    return Promise.resolve([
                      {
                        hsnCodeSnapshot: '6206',
                        gstRateBps: 500,
                        taxableValuePaise: 95_143,
                        cgstPaise: 2_378,
                        sgstPaise: 2_379,
                        igstPaise: 0,
                        lineTotalPaise: 99_900,
                      },
                    ]);
                  }
                  if (currentTable === users) {
                    return Promise.resolve([{ name: 'Ananya', email: 'ananya@example.in' }]);
                  }
                  return Promise.resolve([]);
                };
                return {
                  limit: () => exec(),
                  then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
                    exec().then(resolve, reject),
                };
              },
            };
          },
        }),
        insert: (tbl: unknown) => ({
          values: (val: Record<string, unknown>) => {
            if (tbl === invoiceSequences) {
              const fy = String(val.financialYear);
              return {
                onConflictDoUpdate: () => ({
                  returning: async () => {
                    let assigned = 0;
                    const run = mutex.then(() => {
                      assigned = (seqMap.get(fy) ?? 0) + 1;
                      seqMap.set(fy, assigned);
                    });
                    mutex = run;
                    await run;
                    return [{ lastSeq: assigned }];
                  },
                }),
              };
            }
            if (tbl === invoices) {
              return {
                returning: async () => {
                  const record = { id: `inv-${orderId}`, issuedAt: new Date(), ...val };
                  invoiceByOrder.set(orderId, record);
                  return [record];
                },
              };
            }
            return { returning: async () => [] };
          },
        }),
        update: () => ({ set: () => ({ where: async () => [] }) }),
        execute: async () => ({ rows: [] }),
      };
    };

    // Issue 25 invoices concurrently
    const orderIds = Array.from({ length: 25 }, (_, i) => `ORD-${i + 1}`);
    const issued = await Promise.all(
      orderIds.map((id) =>
        issueInvoiceInTransaction(makeMockTx(id) as never, id)
      )
    );

    const seqs = issued
      .map((inv) => inv.sequenceNumber as number)
      .sort((a, b) => a - b);

    // Must be strictly gap-free 1..25
    expect(seqs).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));

    // Re-calling for an already-invoiced order MUST return existing invoice without advancing sequence
    const fy = issued[0]!.financialYear as string;
    const seqBeforeRetry = seqMap.get(fy);
    const duplicateCall = await issueInvoiceInTransaction(makeMockTx('ORD-1') as never, 'ORD-1');
    expect(duplicateCall.invoiceNumber).toBe(issued[0]!.invoiceNumber);
    expect(seqMap.get(fy)).toBe(seqBeforeRetry);
  });
});
