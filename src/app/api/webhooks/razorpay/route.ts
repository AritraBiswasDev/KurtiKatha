import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { orders, webhookEvents } from '@/db/schema';
import { issueInvoiceInTransaction } from '@/lib/invoice-service';
import { logger } from '@/lib/logger';
import { restoreOrderStockInTransaction } from '@/lib/order-service';
import { verifyRazorpayWebhookSignature } from '@/lib/razorpay';

export const runtime = 'nodejs';
export const maxDuration = 30;

const razorpayWebhookPayloadSchema = z.object({
  event: z.string().min(1),
  payload: z.object({
    payment: z
      .object({
        entity: z.object({
          id: z.string().min(1),
          order_id: z.string().optional().nullable(),
        }),
      })
      .optional(),
    refund: z
      .object({
        entity: z.object({
          id: z.string().min(1),
          payment_id: z.string().min(1),
        }),
      })
      .optional(),
  }),
});

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get('x-razorpay-signature') ?? '';

  if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
    logger.warn('Rejected Razorpay webhook due to invalid HMAC signature');
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 400 });
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Malformed JSON body' }, { status: 400 });
  }

  const parsed = razorpayWebhookPayloadSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Unrecognized Razorpay webhook shape' }, { status: 400 });
  }

  const eventType = parsed.data.event;
  const paymentEntity = parsed.data.payload.payment?.entity;
  const refundEntity = parsed.data.payload.refund?.entity;

  const headerEventId = req.headers.get('x-razorpay-event-id');
  const derivedEventId =
    headerEventId ||
    `rzp:${eventType}:${paymentEntity?.id ?? refundEntity?.id ?? 'unknown'}`;

  try {
    const outcome = await db.transaction(async (tx) => {
      // Idempotency lock: insert into webhook_events; duplicate eventId is ignored cleanly
      const inserted = await tx
        .insert(webhookEvents)
        .values({
          provider: 'RAZORPAY',
          eventId: derivedEventId,
          eventType,
        })
        .onConflictDoNothing({ target: [webhookEvents.provider, webhookEvents.eventId] })
        .returning({ id: webhookEvents.id });

      if (inserted.length === 0) {
        return { duplicate: true };
      }

      if (eventType === 'payment.captured' && paymentEntity?.order_id) {
        const [order] = await tx
          .select()
          .from(orders)
          .where(eq(orders.razorpayOrderId, paymentEntity.order_id))
          .limit(1);

        if (order && order.status === 'PENDING_PAYMENT') {
          await tx
            .update(orders)
            .set({
              status: 'PAID',
              razorpayPaymentId: paymentEntity.id,
            })
            .where(eq(orders.id, order.id));

          await issueInvoiceInTransaction(tx, order.id);
        }
      } else if (eventType === 'payment.failed' && paymentEntity?.order_id) {
        const [order] = await tx
          .select()
          .from(orders)
          .where(eq(orders.razorpayOrderId, paymentEntity.order_id))
          .limit(1);

        if (order && order.status === 'PENDING_PAYMENT') {
          await tx
            .update(orders)
            .set({
              status: 'CANCELLED',
              razorpayPaymentId: paymentEntity.id,
            })
            .where(eq(orders.id, order.id));

          await restoreOrderStockInTransaction(tx, order.id);
        }
      } else if (eventType === 'refund.processed' && refundEntity?.payment_id) {
        const [order] = await tx
          .select()
          .from(orders)
          .where(eq(orders.razorpayPaymentId, refundEntity.payment_id))
          .limit(1);

        if (
          order &&
          order.status !== 'REFUNDED' &&
          order.status !== 'CANCELLED' &&
          order.status !== 'RTO_DELIVERED'
        ) {
          await tx
            .update(orders)
            .set({ status: 'REFUNDED' })
            .where(eq(orders.id, order.id));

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
    logger.error({ err, eventType, derivedEventId }, 'Razorpay webhook processing failed');
    return NextResponse.json({ error: 'Webhook processing error' }, { status: 500 });
  }
}
