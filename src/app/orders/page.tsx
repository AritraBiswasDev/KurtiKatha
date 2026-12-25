import Link from 'next/link';
import { redirect } from 'next/navigation';
import { desc, eq } from 'drizzle-orm';
import { FileDown, Package, ArrowRight } from 'lucide-react';
import { db } from '@/db';
import { invoices, orders, shipments } from '@/db/schema';
import { AuthError, requireAuth } from '@/lib/auth-guard';
import { formatInr } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export const dynamic = 'force-dynamic';

export default async function MyOrdersPage() {
  let session;
  try {
    session = await requireAuth();
  } catch (err) {
    if (err instanceof AuthError && err.statusCode === 401) {
      redirect('/login?next=/orders');
    }
    throw err;
  }

  const rows = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      paymentMethod: orders.paymentMethod,
      totalPaise: orders.totalPaise,
      createdAt: orders.createdAt,
      invoiceNumber: invoices.invoiceNumber,
      waybill: shipments.waybill,
    })
    .from(orders)
    .leftJoin(invoices, eq(invoices.orderId, orders.id))
    .leftJoin(shipments, eq(shipments.orderId, orders.id))
    .where(eq(orders.userId, session.user.id))
    .orderBy(desc(orders.createdAt));

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">
          Customer Portal
        </p>
        <h1 className="font-serif text-3xl font-semibold">My Orders & GST Invoices</h1>
      </div>

      {rows.length === 0 ? (
        <Card className="text-center">
          <CardContent className="p-10 space-y-4">
            <Package className="mx-auto size-10 text-muted-foreground" />
            <h2 className="font-serif text-xl font-semibold">No orders placed yet</h2>
            <p className="text-sm text-muted-foreground">
              Explore our handcrafted kurtis to place your first order.
            </p>
            <Button asChild>
              <Link href="/shop">Shop Kurtis</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {rows.map((ord) => (
            <Card key={ord.id}>
              <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/orders/${ord.orderNumber}`}
                      className="font-mono text-sm font-bold text-foreground hover:text-primary"
                    >
                      {ord.orderNumber}
                    </Link>
                    <Badge variant="secondary">{ord.status.replace(/_/g, ' ')}</Badge>
                    <Badge variant="outline">{ord.paymentMethod}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Placed on{' '}
                    {new Intl.DateTimeFormat('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      dateStyle: 'medium',
                    }).format(ord.createdAt)}
                    {ord.waybill ? ` · AWB ${ord.waybill}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-base font-bold text-primary mr-2">
                    {formatInr(ord.totalPaise)}
                  </span>

                  {ord.invoiceNumber && (
                    <Button asChild size="sm" variant="outline">
                      <a href={`/api/orders/${ord.orderNumber}/invoice`}>
                        <FileDown className="size-3.5" />
                        <span>GST Invoice PDF</span>
                      </a>
                    </Button>
                  )}

                  <Button asChild size="sm">
                    <Link href={`/orders/${ord.orderNumber}`} className="flex items-center gap-1">
                      <span>Track Order</span>
                      <ArrowRight className="size-3.5" />
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
