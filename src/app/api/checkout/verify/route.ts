import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { orders } from '@/db/schema';
import { assertOrderOwnership, authErrorResponse, requireAuth } from '@/lib/auth-guard';
import { issueInvoiceInTransaction } from '@/lib/invoice-service';
import { logger } from '@/lib/logger';
import { verifyRazorpayPaymentSignature } from '@/lib/razorpay';

export const runtime = 'nodejs';
export const maxDuration = 30;

const verifySchema = z.object({
  orderNumber: z.string().min(4),
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth();
    const body: unknown = await req.json().catch(() => null);
    const parsed = verifySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid payment verification payload' }, { status: 400 });
    }

    const { orderNumber, razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed.data;

    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber))
      .limit(1);

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    assertOrderOwnership(order.userId, session);

    if (order.razorpayOrderId !== razorpay_order_id) {
      return NextResponse.json({ error: 'Razorpay order mismatch' }, { status: 400 });
    }

    const isSignatureValid = verifyRazorpayPaymentSignature({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
    });

    if (!isSignatureValid) {
      logger.warn({ orderNumber, userId: session.user.id }, 'Invalid Razorpay signature on verify');
      return NextResponse.json({ error: 'Payment signature verification failed' }, { status: 400 });
    }

    const invoiceNumber = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, order.id))
        .limit(1);

      if (!current) throw new Error('Order missing during verify transaction');

      if (current.status === 'PENDING_PAYMENT') {
        await tx
          .update(orders)
          .set({
            status: 'PAID',
            razorpayPaymentId: razorpay_payment_id,
          })
          .where(eq(orders.id, current.id));
      }

      const invoice = await issueInvoiceInTransaction(tx, current.id);
      return invoice.invoiceNumber;
    });

    revalidateTag('products', 'max');

    return NextResponse.json(
      {
        success: true,
        orderNumber: order.orderNumber,
        invoiceNumber,
      },
      { status: 200 }
    );
  } catch (err) {
    const authRes = authErrorResponse(err);
    if (authRes) return authRes;
    logger.error({ err }, 'Payment verification failed');
    return NextResponse.json({ error: 'Unable to verify payment' }, { status: 500 });
  }
}
