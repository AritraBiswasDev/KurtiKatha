import Link from 'next/link';
import { notFound } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { ArrowLeft } from 'lucide-react';
import { db } from '@/db';
import { invoices, orderItems, orders, shipments } from '@/db/schema';
import { env } from '@/env';
import { requireAdmin } from '@/lib/auth-guard';
import { renderCode128SvgBars } from '@/lib/barcode128';
import { fetchDelhiveryPackingSlip } from '@/lib/delhivery';
import { formatInr } from '@/lib/utils';
import { PrintButton } from '@/components/admin/print-button';

export const dynamic = 'force-dynamic';

export default async function PackingSlipPage({
  params,
}: {
  params: Promise<{ orderNumber: string }>;
}) {
  await requireAdmin();

  const { orderNumber } = await params;

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);

  if (!order) notFound();

  const [shipmentRows, invoiceRows, items] = await Promise.all([
    db.select().from(shipments).where(eq(shipments.orderId, order.id)).limit(1),
    db.select().from(invoices).where(eq(invoices.orderId, order.id)).limit(1),
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
  ]);

  const shipment = shipmentRows[0];
  if (!shipment) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-destructive">
          Manifest this order with Delhivery first to generate an AWB packing slip.
        </p>
        <Link href="/admin/orders" className="text-sm text-primary underline">
          Back to Orders
        </Link>
      </div>
    );
  }

  let slipSortCode = '';
  try {
    const dlvSlip = await fetchDelhiveryPackingSlip(shipment.waybill);
    slipSortCode = dlvSlip.sort_code;
  } catch {
    // Fallback cleanly to local order/shipment snapshot if Delhivery staging packing slip isn't populated
  }

  const barcode = renderCode128SvgBars(shipment.waybill);
  const addr = order.shippingAddressSnapshot;
  const invoice = invoiceRows[0];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between print:hidden">
        <Link
          href="/admin/orders"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary"
        >
          <ArrowLeft className="size-4" />
          <span>Back to Fulfillment</span>
        </Link>
        <PrintButton />
      </div>

      {/* A6 / Thermal 4x6 Shipping Label */}
      <div className="mx-auto w-full max-w-[420px] rounded-xl border-2 border-black bg-white p-5 text-black space-y-4 print:border print:rounded-none">
        <div className="flex items-center justify-between border-b-2 border-black pb-3">
          <div>
            <p className="text-lg font-extrabold tracking-tight">DELHIVERY</p>
            <p className="text-[11px] font-semibold">
              {shipment.shippingMode} · {slipSortCode || `PIN ${addr.pincode}`}
            </p>
          </div>
          <div className="border-2 border-black px-2.5 py-1 text-center">
            <p className="text-xs font-extrabold">
              {order.paymentMethod === 'COD' ? 'COD' : 'PRE-PAID'}
            </p>
            {order.paymentMethod === 'COD' && (
              <p className="text-[11px] font-bold">{formatInr(order.totalPaise)}</p>
            )}
          </div>
        </div>

        {/* Code 128B Barcode */}
        <div className="flex flex-col items-center space-y-1 border-b border-black pb-3">
          <svg
            viewBox={`0 0 ${barcode.totalWidth} 48`}
            className="h-14 w-full max-w-[320px]"
            role="img"
            aria-label={`Waybill barcode ${shipment.waybill}`}
          >
            {barcode.bars.map((b, idx) => (
              <rect key={idx} x={b.x} y={0} width={b.width} height={48} fill="#000000" />
            ))}
          </svg>
          <p className="font-mono text-xs font-bold tracking-widest">{shipment.waybill}</p>
        </div>

        {/* Ship To */}
        <div className="space-y-0.5 border-b border-black pb-3 text-xs">
          <p className="text-[10px] font-bold uppercase">Deliver To:</p>
          <p className="text-sm font-bold">{addr.fullName}</p>
          <p>{addr.line1}</p>
          {addr.line2 && <p>{addr.line2}</p>}
          <p className="font-semibold">
            {addr.city}, {addr.state} - {addr.pincode}
          </p>
          <p>Phone: {addr.phone}</p>
        </div>

        {/* Order & GST Metadata */}
        <div className="space-y-1 border-b border-black pb-3 text-[11px]">
          <p>
            <strong>Order #:</strong> {order.orderNumber}
          </p>
          <p>
            <strong>Tax Invoice #:</strong> {invoice?.invoiceNumber ?? 'N/A'}
          </p>
          <p>
            <strong>Items:</strong>{' '}
            {items.map((i) => `${i.titleSnapshot} (${i.sizeSnapshot}) x${i.quantity}`).join('; ')}
          </p>
        </div>

        {/* Return Address & Seller GSTIN */}
        <div className="text-[10px] leading-snug">
          <p className="font-bold">If Undelivered, Return To:</p>
          <p>
            {env.STORE_LEGAL_NAME} (GSTIN: {env.STORE_GSTIN})
          </p>
          <p>{env.STORE_REGISTERED_ADDRESS}</p>
        </div>
      </div>
    </div>
  );
}
