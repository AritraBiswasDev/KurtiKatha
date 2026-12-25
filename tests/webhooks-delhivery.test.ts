import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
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
    RAZORPAY_WEBHOOK_SECRET: 'rzp_webhook_secret_test',
    DELHIVERY_ENV: 'staging',
    DELHIVERY_API_TOKEN: 'dlv_tok_test',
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

const mockSeenEvents = new Set<string>();
let mockOrderStatus = 'PENDING_PAYMENT';
let mockStockRestored = 0;
let mockStockRestoredFlag = false;
let mockInvoiceIssuedCount = 0;

vi.mock('@/lib/invoice-service', () => ({
  issueInvoiceInTransaction: async () => {
    mockInvoiceIssuedCount += 1;
    return { invoiceNumber: 'KK/26-27/00001' };
  },
}));

import { orderItems, orders, shipments, webhookEvents, productVariants } from '@/db/schema';

vi.mock('@/db', () => ({
  db: {
    transaction: async (cb: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        insert: (tbl: unknown) => ({
          values: (val: Record<string, unknown>) => {
            if (tbl === webhookEvents) {
              return {
                onConflictDoNothing: () => ({
                  returning: async () => {
                    const eid = String(val.eventId);
                    if (mockSeenEvents.has(eid)) return [];
                    mockSeenEvents.add(eid);
                    return [{ id: eid }];
                  },
                }),
              };
            }
            return { returning: async () => [] };
          },
        }),
        select: () => ({
          from: (tbl: unknown) => ({
            where: () => {
              const exec = () => {
                if (tbl === orders) {
                  return Promise.resolve([
                    {
                      id: 'ord-1',
                      orderNumber: 'KK-20261225-001',
                      status: mockOrderStatus,
                      razorpayOrderId: 'order_rzp_1',
                    },
                  ]);
                }
                if (tbl === shipments) {
                  return Promise.resolve([
                    {
                      id: 'ship-1',
                      orderId: 'ord-1',
                      waybill: 'AWB123456',
                      trackingScans: [],
                    },
                  ]);
                }
                if (tbl === orderItems) {
                  return Promise.resolve([{ variantId: 'var-1', quantity: 2 }]);
                }
                return Promise.resolve([]);
              };
              return {
                limit: () => exec(),
                then: (res: (v: unknown) => void, rej: (e: unknown) => void) =>
                  exec().then(res, rej),
              };
            },
          }),
        }),
        update: (tbl: unknown) => ({
          set: (val: Record<string, unknown>) => ({
            where: () => {
              const exec = async () => {
                if (tbl === orders && typeof val.status === 'string') {
                  mockOrderStatus = val.status;
                }
                if (tbl === orders && val.stockRestored === true) {
                  if (!mockStockRestoredFlag) {
                    mockStockRestoredFlag = true;
                    return [{ id: 'ord-1' }];
                  }
                  return [];
                }
                if (tbl === productVariants) {
                  mockStockRestored += 2;
                }
                return [];
              };
              return {
                returning: () => exec(),
                then: (res: (v: unknown) => void, rej: (e: unknown) => void) =>
                  exec().then(res, rej),
              };
            },
          }),
        }),
      };
      return cb(tx);
    },
  },
}));

import { verifyRazorpayWebhookSignature } from '@/lib/razorpay';
import { mapDelhiveryStatusToOrderStatus, sanitizeDelhiveryString } from '@/lib/delhivery';
import { POST as razorpayWebhookPost } from '@/app/api/webhooks/razorpay/route';
import { POST as delhiveryWebhookPost } from '@/app/api/webhooks/delhivery/route';

describe('Webhooks & Delhivery Hardening', () => {
  beforeEach(() => {
    mockSeenEvents.clear();
    mockOrderStatus = 'PENDING_PAYMENT';
    mockStockRestored = 0;
    mockStockRestoredFlag = false;
    mockInvoiceIssuedCount = 0;
    vi.restoreAllMocks();
  });

  it('sanitizes Delhivery-disallowed characters (&, #, %, ;, \\)', () => {
    const dirty = '42 Gariahat #2 & Ballygunge; Kolkata%700019\\WB';
    const clean = sanitizeDelhiveryString(dirty);
    expect(clean).not.toMatch(/[&#%;\\]/);
    expect(clean).toBe('42 Gariahat 2 Ballygunge Kolkata 700019 WB');
  });

  it('maps Delhivery scan strings to normalized order statuses', () => {
    expect(mapDelhiveryStatusToOrderStatus('Manifested')).toBe('MANIFESTED');
    expect(mapDelhiveryStatusToOrderStatus('In Transit')).toBe('IN_TRANSIT');
    expect(mapDelhiveryStatusToOrderStatus('Dispatched')).toBe('OUT_FOR_DELIVERY');
    expect(mapDelhiveryStatusToOrderStatus('Delivered')).toBe('DELIVERED');
    expect(mapDelhiveryStatusToOrderStatus('RTO Initiated')).toBe('RTO_INITIATED');
    expect(mapDelhiveryStatusToOrderStatus('RTO Delivered')).toBe('RTO_DELIVERED');
  });

  it('verifies Razorpay webhook HMAC signatures & deduplicates payment.captured events', async () => {
    const payload = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_1', order_id: 'order_rzp_1' } } },
    });
    const validSig = crypto
      .createHmac('sha256', 'rzp_webhook_secret_test')
      .update(payload)
      .digest('hex');

    expect(verifyRazorpayWebhookSignature(payload, validSig)).toBe(true);
    expect(verifyRazorpayWebhookSignature(`${payload} `, validSig)).toBe(false);
    expect(verifyRazorpayWebhookSignature(payload, 'bad_sig')).toBe(false);

    // Invalid signature -> 400
    const badReq = new NextRequest('http://localhost:3000/api/webhooks/razorpay', {
      method: 'POST',
      body: payload,
      headers: { 'x-razorpay-signature': 'tampered' },
    });
    expect((await razorpayWebhookPost(badReq)).status).toBe(400);

    // Valid payment.captured -> 200, PAID, invoice issued once
    const req1 = new NextRequest('http://localhost:3000/api/webhooks/razorpay', {
      method: 'POST',
      body: payload,
      headers: {
        'x-razorpay-signature': validSig,
        'x-razorpay-event-id': 'evt_rzp_cap_1',
      },
    });
    const res1 = await razorpayWebhookPost(req1);
    expect(res1.status).toBe(200);
    expect(await res1.json()).toEqual({ received: true, duplicate: false });
    expect(mockOrderStatus).toBe('PAID');
    expect(mockInvoiceIssuedCount).toBe(1);

    // Duplicate delivery -> ignored idempotently
    const req2 = new NextRequest('http://localhost:3000/api/webhooks/razorpay', {
      method: 'POST',
      body: payload,
      headers: {
        'x-razorpay-signature': validSig,
        'x-razorpay-event-id': 'evt_rzp_cap_1',
      },
    });
    const res2 = await razorpayWebhookPost(req2);
    expect(await res2.json()).toEqual({ received: true, duplicate: true });
    expect(mockInvoiceIssuedCount).toBe(1);
  });

  it('restores inventory atomically on Razorpay payment.failed webhook', async () => {
    const payload = JSON.stringify({
      event: 'payment.failed',
      payload: { payment: { entity: { id: 'pay_fail_1', order_id: 'order_rzp_1' } } },
    });
    const sig = crypto
      .createHmac('sha256', 'rzp_webhook_secret_test')
      .update(payload)
      .digest('hex');

    const req = new NextRequest('http://localhost:3000/api/webhooks/razorpay', {
      method: 'POST',
      body: payload,
      headers: { 'x-razorpay-signature': sig, 'x-razorpay-event-id': 'evt_fail_1' },
    });
    const res = await razorpayWebhookPost(req);
    expect(res.status).toBe(200);
    expect(mockOrderStatus).toBe('CANCELLED');
    expect(mockStockRestored).toBe(2);
  });

  it('blocks spoofed Delhivery DELIVERED webhook and restores stock on verified RTO_DELIVERED', async () => {
    // 1. Unauthorized secret -> 401
    const unauthReq = new NextRequest('http://localhost:3000/api/webhooks/delhivery', {
      method: 'POST',
      body: JSON.stringify({ waybill: 'AWB123456', status: 'Delivered' }),
      headers: { 'x-delhivery-webhook-secret': 'wrong_secret' },
    });
    expect((await delhiveryWebhookPost(unauthReq)).status).toBe(401);

    // 2. Spoofed DELIVERED when Delhivery live tracking reports In Transit -> 409
    mockOrderStatus = 'IN_TRANSIT';
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ShipmentData: [
            {
              Shipment: {
                AWB: 'AWB123456',
                Status: { Status: 'In Transit', StatusLocation: 'Kolkata Hub' },
                Scans: [],
              },
            },
          ],
        }),
        { status: 200 }
      )
    );

    const spoofReq = new NextRequest('http://localhost:3000/api/webhooks/delhivery', {
      method: 'POST',
      body: JSON.stringify({ waybill: 'AWB123456', status: 'Delivered' }),
      headers: { 'x-delhivery-webhook-secret': 'dlv_webhook_secret_123456' },
    });
    expect((await delhiveryWebhookPost(spoofReq)).status).toBe(409);
    expect(mockOrderStatus).toBe('IN_TRANSIT');

    // 3. Verified RTO Delivered -> updates status & restores stock
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ShipmentData: [
            {
              Shipment: {
                AWB: 'AWB123456',
                Status: { Status: 'RTO Delivered', StatusLocation: 'Kolkata Hub' },
                Scans: [],
              },
            },
          ],
        }),
        { status: 200 }
      )
    );

    const rtoReq = new NextRequest('http://localhost:3000/api/webhooks/delhivery', {
      method: 'POST',
      body: JSON.stringify({
        waybill: 'AWB123456',
        status: 'RTO Delivered',
        timestamp: '2026-12-25T10:00:00Z',
      }),
      headers: { 'x-delhivery-webhook-secret': 'dlv_webhook_secret_123456' },
    });
    const rtoRes = await delhiveryWebhookPost(rtoReq);
    expect(rtoRes.status).toBe(200);
    expect(mockOrderStatus).toBe('RTO_DELIVERED');
    expect(mockStockRestored).toBe(2);

    // 4. Subsequent Razorpay refund.processed on already RTO_DELIVERED order must NOT double-restock
    const refundPayload = JSON.stringify({
      event: 'refund.processed',
      payload: { refund: { entity: { id: 'rfnd_1', payment_id: 'pay_1' } } },
    });
    const refundSig = crypto
      .createHmac('sha256', 'rzp_webhook_secret_test')
      .update(refundPayload)
      .digest('hex');

    const refundReq = new NextRequest('http://localhost:3000/api/webhooks/razorpay', {
      method: 'POST',
      body: refundPayload,
      headers: { 'x-razorpay-signature': refundSig, 'x-razorpay-event-id': 'evt_rfnd_1' },
    });
    const refundRes = await razorpayWebhookPost(refundReq);
    expect(refundRes.status).toBe(200);
    expect(mockStockRestored).toBe(2);
  });
});
