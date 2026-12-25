import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { invoices, orderItems, orders } from '@/db/schema';
import { assertOrderOwnership, authErrorResponse, requireAuth } from '@/lib/auth-guard';
import { renderInvoicePdfBuffer } from '@/lib/invoice-pdf';
import { enforceRateLimit, invoiceLimiter } from '@/lib/ratelimit';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ orderNumber: string }> }
) {
  try {
    const session = await requireAuth();
    const rl = await enforceRateLimit(invoiceLimiter, session.user.id);
    if (!rl.allowed && rl.response) {
      return rl.response;
    }

    const { orderNumber } = await context.params;
    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber))
      .limit(1);

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404, headers: rl.headers });
    }

    // Strict IDOR protection: only order owner or ADMIN may download invoice PDF
    assertOrderOwnership(order.userId, session);

    const [invoice] = await db
      .select()
      .from(invoices)
      .where(eq(invoices.orderId, order.id))
      .limit(1);

    if (!invoice) {
      return NextResponse.json(
        { error: 'Tax invoice is generated only after payment or COD confirmation.' },
        { status: 409, headers: rl.headers }
      );
    }

    const items = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id));

    const pdfBuffer = await renderInvoicePdfBuffer({
      invoiceNumber: invoice.invoiceNumber,
      issuedAt: invoice.issuedAt,
      orderNumber: order.orderNumber,
      paymentMethod: order.paymentMethod,
      seller: invoice.sellerSnapshot,
      buyer: invoice.buyerSnapshot,
      items,
      hsnSummary: invoice.hsnSummarySnapshot,
      totals: invoice.totalsSnapshot,
    });

    const safeInvoiceNo = invoice.invoiceNumber.replace(/[^A-Za-z0-9-_]/g, '-');

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        ...rl.headers,
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="KurtiKatha-${safeInvoiceNo}.pdf"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
    const authRes = authErrorResponse(err);
    if (authRes) return authRes;
    logger.error({ err }, 'Failed to render GST invoice PDF');
    return NextResponse.json({ error: 'Unable to generate GST invoice PDF' }, { status: 500 });
  }
}
