import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/db';
import { orderItems, orders } from '@/db/schema';
import { env } from '@/env';
import { authErrorResponse, requireAuth } from '@/lib/auth-guard';
import { DelhiveryError } from '@/lib/delhivery';
import { issueInvoiceInTransaction } from '@/lib/invoice-service';
import { logger } from '@/lib/logger';
import {
  addressInputSchema,
  checkoutItemSchema,
  CheckoutValidationError,
  computeServerCheckoutSummary,
  generateOrderNumber,
  reserveVariantStockAtomically,
  resolveCheckoutAddress,
} from '@/lib/order-service';
import { checkoutLimiter, enforceRateLimit } from '@/lib/ratelimit';
import { getRazorpayClient } from '@/lib/razorpay';

export const runtime = 'nodejs';
export const maxDuration = 30;

const checkoutRequestSchema = z.object({
  items: z.array(checkoutItemSchema).min(1),
  addressId: z.string().uuid().optional(),
  address: addressInputSchema.optional(),
  paymentMethod: z.enum(['RAZORPAY', 'COD']),
  shippingMode: z.enum(['EXPRESS', 'SURFACE']).optional().default('EXPRESS'),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth();
    const rl = await enforceRateLimit(checkoutLimiter, session.user.id);
    if (!rl.allowed && rl.response) {
      return rl.response;
    }

    const body: unknown = await req.json().catch(() => null);
    const parsed = checkoutRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid checkout payload' },
        { status: 400, headers: rl.headers }
      );
    }

    const address = await resolveCheckoutAddress({
      userId: session.user.id,
      addressId: parsed.data.addressId,
      addressInput: parsed.data.address,
    });

    const summary = await computeServerCheckoutSummary({
      items: parsed.data.items,
      address,
      shippingMode: parsed.data.shippingMode,
    });

    if (parsed.data.paymentMethod === 'COD' && !summary.pincodeInfo.cod) {
      return NextResponse.json(
        { error: `Cash on Delivery is disabled for pincode ${address.pincode}. Please use Razorpay.` },
        { status: 400, headers: rl.headers }
      );
    }

    const orderNumber = generateOrderNumber();

    // Pre-create Razorpay order if prepaid so DB transaction remains fast and clean
    let razorpayOrderId: string | null = null;
    if (parsed.data.paymentMethod === 'RAZORPAY') {
      const rzp = getRazorpayClient();
      const rzpOrder = await rzp.orders.create({
        amount: summary.gst.totalPaise,
        currency: 'INR',
        receipt: orderNumber,
        notes: {
          orderNumber,
          userId: session.user.id,
          placeOfSupply: summary.gst.placeOfSupplyStateCode,
        },
      });
      razorpayOrderId = rzpOrder.id;
    }

    const result = await db.transaction(async (tx) => {
      // 1. Atomic conditional inventory reservation
      for (const line of summary.gst.items) {
        const reserved = await reserveVariantStockAtomically(tx, line.variantId, line.quantity);
        if (!reserved) {
          throw new CheckoutValidationError(
            `${line.title} (Size ${line.size}) just went out of stock. Please update your bag.`,
            409
          );
        }
      }

      // 2. Persist server-computed order & GST totals
      const initialStatus = parsed.data.paymentMethod === 'COD' ? 'PACKED' : 'PENDING_PAYMENT';
      const [createdOrder] = await tx
        .insert(orders)
        .values({
          orderNumber,
          userId: session.user.id,
          status: initialStatus,
          paymentMethod: parsed.data.paymentMethod,
          razorpayOrderId,
          gstPlaceOfSupplyStateCode: summary.gst.placeOfSupplyStateCode,
          gstSupplyType: summary.gst.supplyType,
          subtotalPaise: summary.gst.subtotalPaise,
          taxableSubtotalPaise: summary.gst.taxableSubtotalPaise,
          cgstPaise: summary.gst.cgstPaise,
          sgstPaise: summary.gst.sgstPaise,
          igstPaise: summary.gst.igstPaise,
          shippingPaise: summary.gst.shippingPaise,
          shippingTaxablePaise: summary.gst.shippingTaxablePaise,
          shippingCgstPaise: summary.gst.shippingCgstPaise,
          shippingSgstPaise: summary.gst.shippingSgstPaise,
          shippingIgstPaise: summary.gst.shippingIgstPaise,
          totalPaise: summary.gst.totalPaise,
          shippingAddressSnapshot: address,
        })
        .returning();

      if (!createdOrder) {
        throw new Error('Failed to create order record');
      }

      await tx.insert(orderItems).values(
        summary.gst.items.map((line) => ({
          orderId: createdOrder.id,
          productId: line.productId,
          variantId: line.variantId,
          titleSnapshot: line.title,
          sizeSnapshot: line.size as 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL',
          hsnCodeSnapshot: line.hsnCode,
          gstRateBps: line.gstRateBps,
          unitPricePaiseSnapshot: line.unitPricePaise,
          taxableValuePaise: line.taxableValuePaise,
          cgstPaise: line.cgstPaise,
          sgstPaise: line.sgstPaise,
          igstPaise: line.igstPaise,
          lineTotalPaise: line.lineTotalPaise,
          weightGramsSnapshot: line.weightGrams,
          quantity: line.quantity,
        }))
      );

      // 3. Confirmed COD orders immediately receive a gap-free sequential GST invoice inside the same TX
      let invoiceNumber: string | null = null;
      if (parsed.data.paymentMethod === 'COD') {
        const inv = await issueInvoiceInTransaction(tx, createdOrder.id);
        invoiceNumber = inv.invoiceNumber;
      }

      return { createdOrder, invoiceNumber };
    });

    revalidateTag('products', 'max');

    logger.info(
      {
        orderNumber: result.createdOrder.orderNumber,
        userId: session.user.id,
        paymentMethod: parsed.data.paymentMethod,
        totalPaise: result.createdOrder.totalPaise,
      },
      'Order initialized with atomic stock reservation'
    );

    return NextResponse.json(
      {
        orderNumber: result.createdOrder.orderNumber,
        paymentMethod: result.createdOrder.paymentMethod,
        status: result.createdOrder.status,
        totalPaise: result.createdOrder.totalPaise,
        invoiceNumber: result.invoiceNumber,
        razorpay: razorpayOrderId
          ? {
              orderId: razorpayOrderId,
              amount: result.createdOrder.totalPaise,
              currency: 'INR',
              keyId: env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
            }
          : null,
      },
      { status: 201, headers: rl.headers }
    );
  } catch (err) {
    const authRes = authErrorResponse(err);
    if (authRes) return authRes;
    if (err instanceof CheckoutValidationError || err instanceof DelhiveryError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    logger.error({ err }, 'Checkout initialization failed');
    return NextResponse.json({ error: 'Unable to complete checkout right now.' }, { status: 500 });
  }
}
