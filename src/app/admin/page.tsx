import Link from 'next/link';
import { asc, desc, lte, sql, eq } from 'drizzle-orm';
import { Package, AlertTriangle, IndianRupee, ShoppingBag, ArrowRight } from 'lucide-react';
import { db } from '@/db';
import { orders, products, productVariants } from '@/db/schema';
import { requireAdmin } from '@/lib/auth-guard';
import { formatInr } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';

export default async function AdminOverviewPage() {
  await requireAdmin();

  const [productCountRow, orderMetricsRow, gstMetricsRow, lowStockRows] = await Promise.all([
    db.select({ count: sql<number>`count(*)::int` }).from(products),
    db
      .select({
        totalOrders: sql<number>`count(*)::int`,
        revenuePaise: sql<number>`coalesce(sum(${orders.totalPaise}), 0)::int`,
      })
      .from(orders)
      .where(sql`${orders.status} NOT IN ('PENDING_PAYMENT', 'CANCELLED', 'REFUNDED')`),
    db
      .select({
        cgst: sql<number>`coalesce(sum(${orders.cgstPaise} + ${orders.shippingCgstPaise}), 0)::int`,
        sgst: sql<number>`coalesce(sum(${orders.sgstPaise} + ${orders.shippingSgstPaise}), 0)::int`,
        igst: sql<number>`coalesce(sum(${orders.igstPaise} + ${orders.shippingIgstPaise}), 0)::int`,
      })
      .from(orders)
      .where(sql`${orders.status} NOT IN ('PENDING_PAYMENT', 'CANCELLED', 'REFUNDED')`),
    db
      .select({
        variantId: productVariants.id,
        sku: productVariants.sku,
        size: productVariants.size,
        stock: productVariants.stock,
        productTitle: products.title,
        productSlug: products.slug,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(lte(productVariants.stock, 5))
      .orderBy(asc(productVariants.stock), desc(products.createdAt))
      .limit(10),
  ]);

  const totalProducts = productCountRow[0]?.count ?? 0;
  const totalOrders = orderMetricsRow[0]?.totalOrders ?? 0;
  const revenuePaise = orderMetricsRow[0]?.revenuePaise ?? 0;
  const gst = gstMetricsRow[0] ?? { cgst: 0, sgst: 0, igst: 0 };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-5 space-y-1.5">
            <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
              <span>Confirmed Revenue</span>
              <IndianRupee className="size-4 text-primary" />
            </div>
            <p className="text-2xl font-bold text-foreground">{formatInr(revenuePaise)}</p>
            <p className="text-[11px] text-muted-foreground">GST-inclusive paid & COD orders</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 space-y-1.5">
            <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
              <span>GST Collected Split</span>
              <Badge variant="accent">CGST / SGST / IGST</Badge>
            </div>
            <p className="text-lg font-bold text-foreground">
              {formatInr(gst.cgst + gst.sgst + gst.igst)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              CGST {formatInr(gst.cgst)} · SGST {formatInr(gst.sgst)} · IGST {formatInr(gst.igst)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 space-y-1.5">
            <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
              <span>Active Orders</span>
              <ShoppingBag className="size-4 text-primary" />
            </div>
            <p className="text-2xl font-bold text-foreground">{totalOrders}</p>
            <p className="text-[11px] text-muted-foreground">Ready for packing & Delhivery AWB</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 space-y-1.5">
            <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
              <span>Catalog Styles</span>
              <Package className="size-4 text-primary" />
            </div>
            <p className="text-2xl font-bold text-foreground">{totalProducts}</p>
            <p className="text-[11px] text-muted-foreground">
              {lowStockRows.length} variants at or below 5 units
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Low Stock Inventory Alerts */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-5 text-amber-600" />
            <CardTitle>Low Stock Variant Alerts (≤ 5 Units)</CardTitle>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href="/admin/products" className="flex items-center gap-1.5">
              <span>Manage Products</span>
              <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          {lowStockRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">All kurti variants are well stocked.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="py-2 pr-4">SKU</th>
                    <th className="py-2 pr-4">Product</th>
                    <th className="py-2 pr-4">Size</th>
                    <th className="py-2 text-right">Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {lowStockRows.map((row) => (
                    <tr key={row.variantId} className="border-b border-border/60 last:border-0">
                      <td className="py-2.5 pr-4 font-mono text-xs">{row.sku}</td>
                      <td className="py-2.5 pr-4 font-medium">{row.productTitle}</td>
                      <td className="py-2.5 pr-4">{row.size}</td>
                      <td className="py-2.5 text-right">
                        <Badge variant={row.stock === 0 ? 'destructive' : 'accent'}>
                          {row.stock} left
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
