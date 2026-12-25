import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { mockGetSession, mockHeaders, mockRatelimitLimit } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockHeaders: vi.fn(async () => new Headers()),
  mockRatelimitLimit: vi.fn(async () => ({
    success: true,
    limit: 15,
    remaining: 14,
    reset: Date.now() + 60_000,
  })),
}));

vi.mock('next/headers', () => ({
  headers: mockHeaders,
}));

vi.mock('@/env', () => ({
  env: {
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/test',
    BETTER_AUTH_SECRET: 'test_secret_at_least_32_characters_long_1234',
    BETTER_AUTH_URL: 'http://localhost:3000',
    GOOGLE_CLIENT_ID: 'g-id',
    GOOGLE_CLIENT_SECRET: 'g-sec',
    UPSTASH_REDIS_REST_URL: 'https://test.upstash.io',
    UPSTASH_REDIS_REST_TOKEN: 'test-token',
    CLOUDINARY_CLOUD_NAME: 'c',
    CLOUDINARY_API_KEY: 'k',
    CLOUDINARY_API_SECRET: 's',
    RAZORPAY_KEY_ID: 'rzp_test_1',
    RAZORPAY_KEY_SECRET: 'rzp_sec_1',
    RAZORPAY_WEBHOOK_SECRET: 'rzp_wh_1',
    DELHIVERY_ENV: 'staging',
    DELHIVERY_API_TOKEN: 'dlv_tok',
    DELHIVERY_ORIGIN_PINCODE: '700001',
    DELHIVERY_PICKUP_WAREHOUSE: 'Hub',
    DELHIVERY_WEBHOOK_SECRET: 'dlv_webhook_secret_123456',
    STORE_LEGAL_NAME: 'KurtiKatha Ethnic Wear Pvt. Ltd.',
    STORE_GSTIN: '19AABCK1234D1Z5',
    STORE_REGISTERED_ADDRESS: '14B Gariahat Road, Kolkata - 700019',
    STORE_GST_STATE_CODE: '19',
    INVOICE_PREFIX: 'KK',
    APPAREL_GST_THRESHOLD_PAISE: 100_000,
    NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
    NEXT_PUBLIC_RAZORPAY_KEY_ID: 'rzp_test_1',
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: 'c',
  },
}));

vi.mock('@/lib/auth', () => ({
  auth: {
    api: {
      getSession: mockGetSession,
    },
  },
}));

vi.mock('@/lib/ratelimit', () => ({
  invoiceLimiter: { limit: mockRatelimitLimit },
  enforceRateLimit: async () => ({ allowed: true, response: null, headers: {} }),
}));

const mockOrderRecord = {
  id: 'ord-uuid-1',
  orderNumber: 'KK-20261225-ABC123',
  userId: 'user-owner-1',
  paymentMethod: 'RAZORPAY' as const,
};

const mockInvoiceRecord = {
  id: 'inv-uuid-1',
  invoiceNumber: 'KK/26-27/00001',
  issuedAt: new Date('2026-12-25T05:00:00Z'),
  sellerSnapshot: {
    legalName: 'KurtiKatha Ethnic Wear Pvt. Ltd.',
    gstin: '19AABCK1234D1Z5',
    registeredAddress: '14B Gariahat Road, Kolkata - 700019',
    stateCode: '19',
    stateName: 'West Bengal',
  },
  buyerSnapshot: {
    name: 'Ananya Chatterjee',
    phone: '9830011223',
    shippingAddress: {
      fullName: 'Ananya Chatterjee',
      phone: '9830011223',
      line1: '42 Rashbehari Ave',
      city: 'Kolkata',
      state: 'West Bengal',
      stateCode: '19',
      pincode: '700029',
    },
    placeOfSupplyStateCode: '19',
    placeOfSupplyStateName: 'West Bengal',
    supplyType: 'INTRA_STATE' as const,
  },
  hsnSummarySnapshot: [
    {
      hsnCode: '6206',
      description: 'Women Ethnic Apparel (Kurtis)',
      gstRateBps: 500,
      taxableValuePaise: 95_143,
      cgstPaise: 2_378,
      sgstPaise: 2_379,
      igstPaise: 0,
      totalTaxPaise: 4_757,
      totalValuePaise: 99_900,
    },
  ],
  totalsSnapshot: {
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
    grandTotalPaise: 99_900,
    totalTaxPaise: 4_757,
    amountInWords: 'Rupees Nine Hundred Ninety-Nine Only',
  },
};

const mockOrderItems = [
  {
    titleSnapshot: 'Mulmul Floral Kurti',
    sizeSnapshot: 'M',
    hsnCodeSnapshot: '6206',
    quantity: 1,
    unitPricePaiseSnapshot: 99_900,
    taxableValuePaise: 95_143,
    gstRateBps: 500,
    cgstPaise: 2_378,
    sgstPaise: 2_379,
    igstPaise: 0,
    lineTotalPaise: 99_900,
  },
];

import { invoices, orderItems, orders } from '@/db/schema';

let currentDbOrder: typeof mockOrderRecord | null = mockOrderRecord;

vi.mock('@/db', () => ({
  db: {
    select: () => ({
      from: (tbl: unknown) => ({
        where: () => {
          const exec = () => {
            if (tbl === orders) return Promise.resolve(currentDbOrder ? [currentDbOrder] : []);
            if (tbl === invoices) return Promise.resolve([mockInvoiceRecord]);
            if (tbl === orderItems) return Promise.resolve(mockOrderItems);
            return Promise.resolve([]);
          };
          return {
            limit: () => exec(),
            then: (res: (v: unknown) => void, rej: (e: unknown) => void) => exec().then(res, rej),
          };
        },
      }),
    }),
  },
}));

import { AuthError, requireAdmin, requireAuth } from '@/lib/auth-guard';
import { reserveVariantStockAtomically } from '@/lib/order-service';
import { GET as downloadInvoiceGet } from '@/app/api/orders/[orderNumber]/invoice/route';

describe('Security: RBAC 401/403, IDOR Protection & Atomic Oversell Prevention', () => {
  beforeEach(() => {
    currentDbOrder = mockOrderRecord;
    mockGetSession.mockReset();
  });

  it('enforces 401 for unauthenticated requireAuth() and 403 for CUSTOMER on requireAdmin()', async () => {
    mockGetSession.mockResolvedValueOnce(null);
    await expect(requireAuth()).rejects.toMatchObject({
      statusCode: 401,
      code: 'UNAUTHENTICATED',
    });

    mockGetSession.mockResolvedValueOnce({
      user: { id: 'cust-1', role: 'CUSTOMER', email: 'c@example.com', name: 'Cust' },
    });
    await expect(requireAdmin()).rejects.toBeInstanceOf(AuthError);

    mockGetSession.mockResolvedValueOnce({
      user: { id: 'cust-1', role: 'CUSTOMER', email: 'c@example.com', name: 'Cust' },
    });
    await expect(requireAdmin()).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });
  });

  it('prevents IDOR on /api/orders/[orderNumber]/invoice (401 anon, 403 non-owner, 200 owner/admin)', async () => {
    const req = new NextRequest('http://localhost:3000/api/orders/KK-20261225-ABC123/invoice');
    const ctx = { params: Promise.resolve({ orderNumber: 'KK-20261225-ABC123' }) };

    // 1. Unauthenticated -> 401
    mockGetSession.mockResolvedValueOnce(null);
    const anonRes = await downloadInvoiceGet(req, ctx);
    expect(anonRes.status).toBe(401);

    // 2. Customer B (attacker) -> 403 Forbidden
    mockGetSession.mockResolvedValueOnce({
      user: { id: 'attacker-user-2', role: 'CUSTOMER', email: 'b@example.com', name: 'B' },
    });
    const idorRes = await downloadInvoiceGet(req, ctx);
    expect(idorRes.status).toBe(403);

    // 3. Order owner -> 200 PDF binary
    mockGetSession.mockResolvedValueOnce({
      user: { id: 'user-owner-1', role: 'CUSTOMER', email: 'a@example.com', name: 'A' },
    });
    const ownerRes = await downloadInvoiceGet(req, ctx);
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.headers.get('content-type')).toBe('application/pdf');
    expect(ownerRes.headers.get('content-disposition')).toBe(
      'attachment; filename="KurtiKatha-KK-26-27-00001.pdf"'
    );
    expect(ownerRes.headers.get('cache-control')).toBe('private, no-store');
    const pdfBytes = Buffer.from(await ownerRes.arrayBuffer());
    expect(pdfBytes.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    // 4. Store ADMIN -> 200 PDF binary
    mockGetSession.mockResolvedValueOnce({
      user: { id: 'admin-1', role: 'ADMIN', email: 'admin@kurtikatha.in', name: 'Admin' },
    });
    const adminRes = await downloadInvoiceGet(req, ctx);
    expect(adminRes.status).toBe(200);
  });

  it('prevents concurrent oversell atomically via conditional stock update returning 0 rows', async () => {
    let dbStock = 1;
    const mockTx = {
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => {
              // Simulates atomic `WHERE id = $1 AND stock >= $qty`
              if (dbStock >= 1) {
                dbStock -= 1;
                return [{ id: 'variant-1' }];
              }
              return [];
            },
          }),
        }),
      }),
    };

    const [buyerA, buyerB] = await Promise.all([
      reserveVariantStockAtomically(mockTx as never, 'variant-1', 1),
      reserveVariantStockAtomically(mockTx as never, 'variant-1', 1),
    ]);

    expect([buyerA, buyerB].filter(Boolean)).toHaveLength(1);
    expect(dbStock).toBe(0);
  });
});
