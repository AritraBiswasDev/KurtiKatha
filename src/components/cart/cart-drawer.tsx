'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Minus, Plus, ShoppingBag, Trash2, ArrowRight, Truck } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useCart } from './cart-provider';
import { formatInr } from '@/lib/utils';

const FREE_SHIPPING_THRESHOLD_PAISE = 99_900; // ₹999

export function CartDrawer() {
  const {
    items,
    isDrawerOpen,
    setDrawerOpen,
    updateQuantity,
    removeItem,
    totalItems,
    subtotalPaise,
  } = useCart();

  const remainingForFreeShipping = Math.max(0, FREE_SHIPPING_THRESHOLD_PAISE - subtotalPaise);
  const progressPct = Math.min(100, Math.round((subtotalPaise / FREE_SHIPPING_THRESHOLD_PAISE) * 100));

  return (
    <Sheet open={isDrawerOpen} onOpenChange={setDrawerOpen}>
      <SheetContent side="right" className="p-0">
        <SheetHeader className="bg-secondary/40">
          <SheetTitle className="flex items-center gap-2">
            <ShoppingBag className="size-5 text-primary" />
            <span>Your Shopping Bag</span>
            <Badge variant="secondary" className="ml-1">
              {totalItems} {totalItems === 1 ? 'piece' : 'pieces'}
            </Badge>
          </SheetTitle>
        </SheetHeader>

        {items.length > 0 && (
          <div className="border-b border-border bg-secondary/20 px-5 py-3">
            <div className="flex items-center gap-2 text-xs font-medium text-foreground">
              <Truck className="size-4 text-primary shrink-0" />
              {remainingForFreeShipping === 0 ? (
                <span className="text-emerald-700 font-semibold">
                  You unlocked FREE Pan-India Delhivery Shipping!
                </span>
              ) : (
                <span>
                  Add <strong>{formatInr(remainingForFreeShipping)}</strong> more for FREE shipping
                </span>
              )}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-border">
              <div
                className="h-full bg-primary transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {items.length === 0 ? (
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center text-center space-y-4">
              <div className="rounded-full bg-secondary p-4">
                <ShoppingBag className="size-8 text-muted-foreground" />
              </div>
              <div className="space-y-1">
                <p className="font-serif text-lg font-semibold">Your bag is empty</p>
                <p className="text-sm text-muted-foreground max-w-xs">
                  Explore our handcrafted cotton, mulmul, and festive chikankari kurtis.
                </p>
              </div>
              <Button asChild onClick={() => setDrawerOpen(false)}>
                <Link href="/shop">Browse Collection</Link>
              </Button>
            </div>
          ) : (
            items.map((item) => {
              const gstLabel = item.priceInPaise <= 105_000 ? '5% GST incl.' : '12% GST incl.';
              return (
                <div
                  key={item.variantId}
                  className="flex gap-3.5 rounded-xl border border-border bg-card p-3"
                >
                  <Link
                    href={`/product/${item.slug}`}
                    onClick={() => setDrawerOpen(false)}
                    className="relative aspect-[3/4] w-20 shrink-0 overflow-hidden rounded-lg bg-secondary"
                  >
                    <Image
                      src={item.imageUrl}
                      alt={item.title}
                      fill
                      sizes="80px"
                      className="object-cover"
                    />
                  </Link>

                  <div className="flex flex-1 flex-col justify-between min-w-0">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/product/${item.slug}`}
                          onClick={() => setDrawerOpen(false)}
                          className="line-clamp-2 text-sm font-medium text-foreground hover:text-primary"
                        >
                          {item.title}
                        </Link>
                        <button
                          type="button"
                          onClick={() => removeItem(item.variantId)}
                          className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-destructive cursor-pointer"
                          aria-label={`Remove ${item.title}`}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Size: <strong className="text-foreground">{item.size}</strong>
                        {item.color ? ` • ${item.color}` : ''}
                      </p>
                      <span className="mt-1 inline-block text-[10px] font-medium text-muted-foreground">
                        {gstLabel}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-lg border border-border bg-background">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                          className="flex size-8 items-center justify-center text-foreground hover:bg-secondary cursor-pointer"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="size-3.5" />
                        </button>
                        <span className="min-w-7 text-center text-xs font-semibold">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={item.quantity >= item.maxStock}
                          onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                          className="flex size-8 items-center justify-center text-foreground hover:bg-secondary disabled:opacity-40 cursor-pointer"
                          aria-label="Increase quantity"
                        >
                          <Plus className="size-3.5" />
                        </button>
                      </div>

                      <span className="text-sm font-semibold text-foreground">
                        {formatInr(item.priceInPaise * item.quantity)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-border bg-secondary/20 p-5 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Subtotal (GST-Inclusive MRP)</span>
              <span className="text-base font-bold text-foreground">{formatInr(subtotalPaise)}</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Final CGST/SGST or IGST breakup & Delhivery shipping calculated at checkout.
            </p>
            <Button asChild className="w-full" size="lg" onClick={() => setDrawerOpen(false)}>
              <Link href="/checkout" className="flex items-center justify-center gap-2">
                <span>Proceed to Checkout</span>
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
