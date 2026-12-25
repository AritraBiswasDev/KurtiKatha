import crypto from 'node:crypto';
import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { orders, shipments, webhookEvents, type TrackingScan } from '@/db/schema';
import { env } from '@/env';
import {
  fetchDelhiveryTracking,
  mapDelhiveryStatusToOrderStatus,
  type NormalizedOrderStatus,
} from '@/lib/delhivery';
import { logger } from '@/lib/logger';
import {
  restoreOrderStockInTransaction,
  verifySharedSecretTimingSafe,
} from '@/lib/order-service';

export const runtime = 'nodejs';
export const maxDuration = 30;

const delhiveryWebhookSchema = z.object({
  Shipment: z
    .object({
      AWB: z.string().min(1),
      Status: z
        .object({
          Status: z.string().min(1),
          StatusLocation: z.string().optional().default(''),
          Instructions: z.string().optional().default(''),
          StatusDateTime: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
  waybill: z.string().optional(),
  status: z.string().optional(),
  location: z.string().optional(),
  timestamp: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const providedSecret =
    req.headers.get('x-delhivery-webhook-secret') ?? req.nextUrl.searchParams.get('secret');

  if (!verifySharedSecretTimingSafe(providedSecret, env.DELHIVERY_WEBHOOK_SECRET)) {
    logger.warn('Rejected Delhivery webhook due to invalid shared secret');
    return NextResponse.json({ error: 'Unauthorized webhook' }, { status: 401 });
  }

  const body: unknown = await req.json().catch(() => null);
  const parsed = delhiveryWebhookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid Delhivery webhook payload' }, { status: 400 });
  }

  const waybill = parsed.data.Shipment?.AWB ?? parsed.data.waybill;
  const rawStatus = parsed.data.Shipment?.Status?.Status ?? parsed.data.status;

  if (!waybill || !rawStatus) {
    return NextResponse.json({ error: 'Missing waybill or status in payload' }, { status: 400 });
  }

  const rawStatusTime = parsed.data.Shipment?.Status?.StatusDateTime ?? parsed.data.timestamp;
  const locationText =
    parsed.data.Shipment?.Status?.StatusLocation ?? parsed.data.location ?? '';
  const eventFingerprint =
    rawStatusTime ||
    crypto
      .createHash('sha256')
      .update(`${waybill}|${rawStatus}|${locationText}`)
      .digest('hex')
      .slice(0, 16);
  const statusTime = rawStatusTime ?? new Date().toISOString();
  const eventId = `dlv:${waybill}:${rawStatus}:${eventFingerprint}`;

  let targetStatus: NormalizedOrderStatus = mapDelhiveryStatusToOrderStatus(rawStatus);
  let verifiedCarrierStatus = rawStatus;
  let verifiedScans: TrackingScan[] | null = null;
  let verifiedEta: Date | null = null;

  // Anti-spoofing: re-verify terminal transitions directly against Delhivery Tracking API
  if (targetStatus === 'DELIVERED' || targetStatus === 'RTO_DELIVERED') {
    try {
      const liveTracking = await fetchDelhiveryTracking(waybill);
      if (liveTracking.normalizedStatus !== targetStatus) {
        logger.warn(
          {
            waybill,
            claimed: targetStatus,
            live: liveTracking.normalizedStatus,
          },
          'Delhivery webhook terminal status mismatch against live API; rejecting mutation'
        );
        return NextResponse.json(
          { error: 'Terminal status could not be verified with Delhivery API' },
          { status: 409 }
        );
      }
      targetStatus = liveTracking.normalizedStatus;
      verifiedCarrierStatus = liveTracking.carrierStatus;
      verifiedScans = liveTracking.scans;
      verifiedEta = liveTracking.estimatedDelivery;
    } catch (err) {
      logger.error({ err, waybill }, 'Failed to verify Delhivery terminal webhook against API');
      return NextResponse.json(
        { error: 'Upstream Delhivery verification failed' },
        { status: 502 }
      );
    }
  }

  try {
    const outcome = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(webhookEvents)
        .values({
          provider: 'DELHIVERY',
          eventId,
          eventType: rawStatus,
        })
        .onConflictDoNothing({ target: [webhookEvents.provider, webhookEvents.eventId] })
        .returning({ id: webhookEvents.id });

      if (inserted.length === 0) {
        return { duplicate: true };
      }

      const [shipment] = await tx
        .select()
        .from(shipments)
        .where(eq(shipments.waybill, waybill))
        .limit(1);

      if (!shipment) {
        logger.warn({ waybill }, 'Delhivery webhook received for unknown waybill');
        return { duplicate: false };
      }

      const [order] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, shipment.orderId))
        .limit(1);

      if (!order) {
        return { duplicate: false };
      }

      const nextScans: TrackingScan[] =
        verifiedScans ??
        [
          ...(shipment.trackingScans ?? []),
          {
            status: rawStatus,
            location:
              parsed.data.Shipment?.Status?.StatusLocation ?? parsed.data.location ?? '',
            instructions: parsed.data.Shipment?.Status?.Instructions ?? '',
            timestamp: statusTime,
          },
        ];

      await tx
        .update(shipments)
        .set({
          carrierStatus: verifiedCarrierStatus,
          estimatedDelivery: verifiedEta ?? shipment.estimatedDelivery,
          trackingScans: nextScans,
          lastSyncedAt: new Date(),
        })
        .where(eq(shipments.id, shipment.id));

      // Update order status & restore stock atomically on first verified RTO_DELIVERED transition
      const { isAllowedCourierStatusTransition } = await import('@/lib/order-service');
      if (isAllowedCourierStatusTransition(order.status, targetStatus)) {
        await tx
          .update(orders)
          .set({ status: targetStatus })
          .where(eq(orders.id, order.id));

        if (targetStatus === 'RTO_DELIVERED') {
          await restoreOrderStockInTransaction(tx, order.id);
        }
      }

      return { duplicate: false };
    });

    if (!outcome.duplicate) {
      revalidateTag('products', 'max');
    }

    return NextResponse.json({ received: true, duplicate: outcome.duplicate }, { status: 200 });
  } catch (err) {
    logger.error({ err, waybill }, 'Delhivery webhook processing failed');
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 500 });
  }
}
