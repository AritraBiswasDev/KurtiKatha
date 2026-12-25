import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { ArrowLeft, FileDown, Truck, CheckCircle2 } from 'lucide-react';
import { db } from '@/db';
import { invoices, orderItems, orders, shipments } from '@/db/schema';
import { assertOrderOwnership, AuthError, requireAuth } from '@/lib/auth-guard';
import { formatInr } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { TrackingRefreshButton } from '@/components/orders/tracking-refresh-button';

export const dynamic = 'force-dynamic';

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ orderNumber: string }>;
}) {
  let session;
  try {
    session = await requireAuth();
  } catch (err) {
    if (err instanceof AuthError && err.statusCode === 401) {
      redirect('/login');
    }
    throw err;
  }

  const { orderNumber } = await params;

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);

  if (!order) {
    notFound();
  }

  try {
    assertOrderOwnership(order.userId, session);
  } catch {
    notFound();
  }

  const [items, invoiceRows, shipmentRows] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
    db.select().from(invoices).where(eq(invoices.orderId, order.id)).limit(1),
    db.select().from(shipments).where(eq(shipments.orderId, order.id)).limit(1),
  ]);

  const invoice = invoiceRows[0];
  const shipment = shipmentRows[0];

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <Link
        href="/orders"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="size-3.5" />
        <span>Back to My Orders</span>
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-2xl font-bold">{order.orderNumber}</h1>
            <Badge>{order.status.replace(/_/g, ' ')}</Badge>
            <Badge variant="outline">{order.paymentMethod}</Badge>
          </div>
          {invoice && (
            <p className="text-xs text-muted-foreground">
              Tax Invoice: <strong className="text-foreground">{invoice.invoiceNumber}</strong>
            </p>
          )}
        </div>

        {invoice && (
          <Button asChild>
            <a href={`/api/orders/${order.orderNumber}/invoice`} className="flex items-center gap-2">
              <FileDown className="size-4" />
              <span>Download GST Invoice (PDF)</span>
            </a>
          </Button>
        )}
      </div>

      {/* Delhivery Tracking Timeline */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2 text-xl">
            <Truck className="size-5 text-primary" />
            <span>Delhivery Shipment Tracking</span>
          </CardTitle>
          {shipment && <TrackingRefreshButton orderNumber={order.orderNumber} />}
        </CardHeader>
        <CardContent className="space-y-4">
          {!shipment ? (
            <p className="text-sm text-muted-foreground">
              Your order is confirmed and being prepared at our Kolkata studio. A Delhivery AWB
              tracking number will appear here once manifested.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                <span>
                  Waybill (AWB): <strong className="font-mono text-foreground">{shipment.waybill}</strong>
                </span>
                <span>
                  Mode: <strong className="text-foreground">{shipment.shippingMode}</strong>
                </span>
                <span>
                  Carrier Status: <strong className="text-foreground">{shipment.carrierStatus}</strong>
                </span>
              </div>

              {shipment.trackingScans.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Shipment manifested with Delhivery. Carrier scan history will populate shortly.
                </p>
              ) : (
                <ol className="space-y-3 border-l-2 border-primary/30 pl-4">
                  {shipment.trackingScans.map((scan, idx) => (
                    <li key={idx} className="relative space-y-0.5 text-xs">
                      <CheckCircle2 className="absolute -left-[25px] top-0.5 size-4 bg-card text-primary" />
                      <p className="font-semibold text-foreground">{scan.status}</p>
                      <p className="text-muted-foreground">
                        {scan.location}
                        {scan.instructions ? ` — ${scan.instructions}` : ''}
                      </p>
                      <p className="text-[11px] text-muted-foreground/80">{scan.timestamp}</p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Items & GST Tax Breakup */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Order Items</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-4 border-b border-border/60 pb-3 last:border-0 text-sm"
              >
                <div>
                  <p className="font-medium text-foreground">{item.titleSnapshot}</p>
                  <p className="text-xs text-muted-foreground">
                    Size {item.sizeSnapshot} · Qty {item.quantity} · HSN {item.hsnCodeSnapshot} ·{' '}
                    {(item.gstRateBps / 100).toFixed(0)}% GST
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-semibold">{formatInr(item.lineTotalPaise)}</p>
                  <p className="text-[11px] text-muted-foreground">
                    Taxable: {formatInr(item.taxableValuePaise)}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Address & GST Totals</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="space-y-0.5 text-muted-foreground">
              <p className="font-semibold text-foreground">{order.shippingAddressSnapshot.fullName}</p>
              <p>{order.shippingAddressSnapshot.line1}</p>
              {order.shippingAddressSnapshot.line2 && <p>{order.shippingAddressSnapshot.line2}</p>}
              <p>
                {order.shippingAddressSnapshot.city}, {order.shippingAddressSnapshot.state} (
                {order.gstPlaceOfSupplyStateCode}) - {order.shippingAddressSnapshot.pincode}
              </p>
              <p>Ph: {order.shippingAddressSnapshot.phone}</p>
            </div>

            <div className="space-y-1.5 border-t border-border pt-3">
              <div className="flex justify-between text-muted-foreground">
                <span>Supply Type</span>
                <span className="font-medium text-foreground">{order.gstSupplyType}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Taxable Value</span>
                <span>{formatInr(order.taxableSubtotalPaise + order.shippingTaxablePaise)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>CGST + SGST</span>
                <span>
                  {formatInr(
                    order.cgstPaise +
                      order.sgstPaise +
                      order.shippingCgstPaise +
                      order.shippingSgstPaise
                  )}
                </span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>IGST</span>
                <span>{formatInr(order.igstPaise + order.shippingIgstPaise)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Shipping</span>
                <span>{order.shippingPaise === 0 ? 'FREE' : formatInr(order.shippingPaise)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-sm font-bold text-primary">
                <span>Grand Total</span>
                <span>{formatInr(order.totalPaise)}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
