import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { orders, shipments } from '@/db/schema';
import { assertOrderOwnership, authErrorResponse, requireAuth } from '@/lib/auth-guard';
import { DelhiveryError, fetchDelhiveryTracking } from '@/lib/delhivery';
import { logger } from '@/lib/logger';
import {
  isAllowedCourierStatusTransition,
  restoreOrderStockInTransaction,
} from '@/lib/order-service';

export const runtime = 'nodejs';
export const maxDuration = 30;

const TRACK_REFRESH_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes per waybill

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ orderNumber: string }> }
) {
  try {
    const session = await requireAuth();
    const { orderNumber } = await context.params;

    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber))
      .limit(1);

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    assertOrderOwnership(order.userId, session);

    const [shipment] = await db
      .select()
      .from(shipments)
      .where(eq(shipments.orderId, order.id))
      .limit(1);

    if (!shipment) {
      return NextResponse.json(
        { error: 'Shipment AWB has not been generated yet.' },
        { status: 404 }
      );
    }

    // Enforce max 1 live Delhivery tracking sync per 5 minutes per waybill (admins bypass cooldown)
    if (
      session.user.role !== 'ADMIN' &&
      shipment.lastSyncedAt &&
      Date.now() - shipment.lastSyncedAt.getTime() < TRACK_REFRESH_COOLDOWN_MS
    ) {
      return NextResponse.json(
        {
          shipment,
          orderStatus: order.status,
          cached: true,
        },
        { status: 200 }
      );
    }

    const live = await fetchDelhiveryTracking(shipment.waybill);

    const updatedShipment = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(shipments)
        .set({
          carrierStatus: live.carrierStatus,
          estimatedDelivery: live.estimatedDelivery,
          trackingScans: live.scans,
          lastSyncedAt: new Date(),
        })
        .where(eq(shipments.id, shipment.id))
        .returning();

      if (isAllowedCourierStatusTransition(order.status, live.normalizedStatus)) {
        await tx
          .update(orders)
          .set({ status: live.normalizedStatus })
          .where(eq(orders.id, order.id));

        if (live.normalizedStatus === 'RTO_DELIVERED') {
          await restoreOrderStockInTransaction(tx, order.id);
        }
      }

      return row;
    });

    return NextResponse.json(
      {
        shipment: updatedShipment,
        orderStatus: live.normalizedStatus,
        cached: false,
      },
      { status: 200 }
    );
  } catch (err) {
    const authRes = authErrorResponse(err);
    if (authRes) return authRes;
    if (err instanceof DelhiveryError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    logger.error({ err }, 'Tracking refresh failed');
    return NextResponse.json({ error: 'Unable to refresh tracking status' }, { status: 500 });
  }
}
