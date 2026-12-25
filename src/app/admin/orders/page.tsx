import { desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { invoices, orders, shipments } from '@/db/schema';
import { requireAdmin } from '@/lib/auth-guard';
import { AdminOrdersManager, type AdminOrderRow } from '@/components/admin/admin-orders-manager';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export default async function AdminOrdersPage() {
  await requireAdmin();

  const rows = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      paymentMethod: orders.paymentMethod,
      totalPaise: orders.totalPaise,
      gstSupplyType: orders.gstSupplyType,
      gstPlaceOfSupplyStateCode: orders.gstPlaceOfSupplyStateCode,
      shippingAddressSnapshot: orders.shippingAddressSnapshot,
      createdAt: orders.createdAt,
      invoiceNumber: invoices.invoiceNumber,
      waybill: shipments.waybill,
      carrierStatus: shipments.carrierStatus,
    })
    .from(orders)
    .leftJoin(invoices, eq(invoices.orderId, orders.id))
    .leftJoin(shipments, eq(shipments.orderId, orders.id))
    .orderBy(desc(orders.createdAt))
    .limit(50);

  const initialOrders: AdminOrderRow[] = rows.map((r) => ({
    id: r.id,
    orderNumber: r.orderNumber,
    status: r.status,
    paymentMethod: r.paymentMethod,
    totalPaise: r.totalPaise,
    gstSupplyType: r.gstSupplyType,
    placeOfSupplyStateCode: r.gstPlaceOfSupplyStateCode,
    customerName: r.shippingAddressSnapshot.fullName,
    city: r.shippingAddressSnapshot.city,
    pincode: r.shippingAddressSnapshot.pincode,
    createdAtIso: r.createdAt.toISOString(),
    invoiceNumber: r.invoiceNumber,
    waybill: r.waybill,
    carrierStatus: r.carrierStatus,
  }));

  return <AdminOrdersManager initialOrders={initialOrders} />;
}
