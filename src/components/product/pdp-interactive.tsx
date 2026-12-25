'use client';

import React, { useMemo, useState } from 'react';
import Image from 'next/image';
import {
  ShoppingBag,
  Ruler,
  Plus,
  Minus,
  AlertCircle,
  ShieldCheck,
  FileText,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useCart } from '@/components/cart/cart-provider';
import { PincodeChecker } from './pincode-checker';
import { formatInr, cn } from '@/lib/utils';
import type { CatalogProductDetail } from '@/lib/catalog';

interface PdpInteractiveProps {
  product: CatalogProductDetail;
}

const SIZE_CHART_ROWS = [
  { size: 'XS', bust: '34"', waist: '28"', hip: '36"', length: '44"' },
  { size: 'S', bust: '36"', waist: '30"', hip: '38"', length: '44"' },
  { size: 'M', bust: '38"', waist: '32"', hip: '40"', length: '45"' },
  { size: 'L', bust: '40"', waist: '34"', hip: '42"', length: '45"' },
  { size: 'XL', bust: '42"', waist: '36"', hip: '44"', length: '46"' },
  { size: 'XXL', bust: '44"', waist: '38"', hip: '46"', length: '46"' },
];

export function PdpInteractive({ product }: PdpInteractiveProps) {
  const firstInStock = product.variants.find((v) => v.stock > 0) ?? product.variants[0];
  const [selectedVariantId, setSelectedVariantId] = useState<string>(firstInStock?.id ?? '');
  const [activeImageIdx, setActiveImageIdx] = useState(0);

  const { items, addItem, updateQuantity } = useCart();

  const selectedVariant = useMemo(
    () => product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0],
    [product.variants, selectedVariantId]
  );

  const images =
    product.images.length > 0
      ? product.images
      : [
          {
            url: 'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=900&q=85',
            alt: product.title,
          },
        ];

  const activeImage = images[activeImageIdx] ?? images[0]!;
  const cartEntry = selectedVariant
    ? items.find((i) => i.variantId === selectedVariant.id)
    : undefined;
  const qtyInBag = cartEntry?.quantity ?? 0;

  const isOutOfStock = !selectedVariant || selectedVariant.stock === 0;
  const isLowStock = Boolean(selectedVariant && selectedVariant.stock > 0 && selectedVariant.stock <= 5);
  const isLowGst = product.priceInPaise <= 105_000;

  const discountPct =
    product.compareAtPaise && product.compareAtPaise > product.priceInPaise
      ? Math.round(((product.compareAtPaise - product.priceInPaise) / product.compareAtPaise) * 100)
      : 0;

  const handleAddToBag = () => {
    if (!selectedVariant || isOutOfStock) return;
    addItem({
      productId: product.id,
      variantId: selectedVariant.id,
      slug: product.slug,
      title: product.title,
      size: selectedVariant.size,
      color: selectedVariant.color,
      imageUrl: images[0]!.url,
      priceInPaise: product.priceInPaise,
      weightGrams: product.weightGrams,
      maxStock: selectedVariant.stock,
    });
  };

  return (
    <>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-12">
        {/* Left: Product Gallery (Zero CLS aspect-[3/4]) */}
        <div className="space-y-3">
          <div className="relative aspect-[3/4] w-full overflow-hidden rounded-3xl border border-border bg-secondary">
            <Image
              src={activeImage.url}
              alt={activeImage.alt || product.title}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover"
            />
            {discountPct > 0 && (
              <Badge className="absolute top-4 left-4 bg-accent text-accent-foreground font-bold shadow-xs">
                {discountPct}% OFF
              </Badge>
            )}
          </div>

          {images.length > 1 && (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {images.map((img, idx) => (
                <button
                  key={`${img.url}-${idx}`}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  className={cn(
                    'relative aspect-[3/4] w-20 shrink-0 overflow-hidden rounded-xl border-2 transition-all cursor-pointer',
                    activeImageIdx === idx
                      ? 'border-primary ring-2 ring-primary/20'
                      : 'border-border opacity-75 hover:opacity-100'
                  )}
                >
                  <Image
                    src={img.url}
                    alt={img.alt || product.title}
                    fill
                    sizes="80px"
                    className="object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Editorial Details & Actions */}
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{product.category.name}</Badge>
              <Badge variant="outline">{product.fabric}</Badge>
              <Badge variant="accent">{isLowGst ? '5% GST Slab' : '12% GST Slab'}</Badge>
            </div>

            <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl lg:text-4xl">
              {product.title}
            </h1>

            <div className="flex flex-wrap items-baseline gap-3 pt-2">
              <span className="text-2xl font-bold text-primary sm:text-3xl">
                {formatInr(product.priceInPaise)}
              </span>
              {product.compareAtPaise && product.compareAtPaise > product.priceInPaise && (
                <>
                  <span className="text-base text-muted-foreground line-through">
                    {formatInr(product.compareAtPaise)}
                  </span>
                  <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                    Save {formatInr(product.compareAtPaise - product.priceInPaise)}
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              MRP inclusive of all Indian taxes ({isLowGst ? '5%' : '12%'} GST • HSN {product.hsnCode})
            </p>
          </div>

          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            {product.description}
          </p>

          {/* Size Selector */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-foreground">
                Select Size:{' '}
                <strong className="text-primary">{selectedVariant?.size ?? 'N/A'}</strong>
                {selectedVariant?.color ? ` · ${selectedVariant.color}` : ''}
              </span>

              <Dialog>
                <DialogTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    <Ruler className="size-3.5" />
                    <span>Size Chart (Inches)</span>
                  </button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>KurtiKatha Indian Size Guide</DialogTitle>
                    <DialogDescription>
                      Garment measurements in inches. If between sizes, choose the larger size for
                      relaxed cotton comfort.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-border bg-secondary/50 text-foreground">
                          <th className="py-2.5 px-3 font-semibold">Size</th>
                          <th className="py-2.5 px-3 font-semibold">Bust</th>
                          <th className="py-2.5 px-3 font-semibold">Waist</th>
                          <th className="py-2.5 px-3 font-semibold">Hip</th>
                          <th className="py-2.5 px-3 font-semibold">Length</th>
                        </tr>
                      </thead>
                      <tbody>
                        {SIZE_CHART_ROWS.map((r) => (
                          <tr key={r.size} className="border-b border-border/60">
                            <td className="py-2 px-3 font-semibold">{r.size}</td>
                            <td className="py-2 px-3">{r.bust}</td>
                            <td className="py-2 px-3">{r.waist}</td>
                            <td className="py-2 px-3">{r.hip}</td>
                            <td className="py-2 px-3">{r.length}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </DialogContent>
              </Dialog>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {product.variants.map((v) => {
                const oos = v.stock === 0;
                const active = selectedVariant?.id === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={oos}
                    onClick={() => setSelectedVariantId(v.id)}
                    className={cn(
                      'min-h-11 min-w-12 rounded-xl border px-4 text-xs font-semibold transition-all cursor-pointer',
                      oos
                        ? 'border-border bg-secondary/60 text-muted-foreground/60 line-through cursor-not-allowed'
                        : active
                          ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                          : 'border-border bg-card text-foreground hover:border-primary'
                    )}
                  >
                    {v.size}
                  </button>
                );
              })}
            </div>

            {isLowStock && selectedVariant && (
              <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                <AlertCircle className="size-3.5" />
                <span>Only {selectedVariant.stock} pieces left in size {selectedVariant.size}</span>
              </p>
            )}
            {isOutOfStock && (
              <p className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
                <AlertCircle className="size-3.5" />
                <span>Selected size is currently out of stock</span>
              </p>
            )}
          </div>

          {/* Desktop Action Buttons */}
          <div className="hidden lg:flex items-center gap-3 pt-1">
            {isOutOfStock ? (
              <Button disabled size="lg" className="w-full">
                Out of Stock
              </Button>
            ) : qtyInBag > 0 && selectedVariant ? (
              <div className="flex w-full items-center justify-between rounded-xl border border-foreground bg-foreground px-2 py-1.5 text-background">
                <button
                  type="button"
                  onClick={() => updateQuantity(selectedVariant.id, qtyInBag - 1)}
                  aria-label="Decrease pieces"
                  className="flex size-10 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  <Minus className="size-4" />
                </button>
                <span className="text-sm font-semibold">
                  {qtyInBag} {qtyInBag === 1 ? 'piece' : 'pieces'} in Bag ({selectedVariant.size})
                </span>
                <button
                  type="button"
                  disabled={qtyInBag >= selectedVariant.stock}
                  onClick={() => updateQuantity(selectedVariant.id, qtyInBag + 1)}
                  aria-label="Increase pieces"
                  className="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="size-4" />
                </button>
              </div>
            ) : (
              <Button type="button" size="lg" onClick={handleAddToBag} className="w-full">
                <ShoppingBag className="size-5" />
                <span>Add to Bag</span>
              </Button>
            )}
          </div>

          {/* Delhivery Pincode Serviceability & COD Widget */}
          <PincodeChecker />

          {/* Garment Metadata & Compliance Guarantees */}
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-card p-4 text-xs text-muted-foreground sm:grid-cols-3">
            <div className="flex items-start gap-2">
              <Sparkles className="size-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-foreground">Occasion</p>
                <p>{product.occasion}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <FileText className="size-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-foreground">GST Tax Invoice</p>
                <p>HSN {product.hsnCode} · Auto PDF</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <ShieldCheck className="size-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-foreground">Parcel Weight</p>
                <p>{product.weightGrams}g · Delhivery Tracked</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Sticky Bottom Add-to-Bag Bar */}
      <div className="fixed inset-x-0 bottom-16 z-30 flex items-center justify-between gap-3 border-t border-border bg-background/95 px-4 py-2.5 backdrop-blur-md lg:hidden">
        <div>
          <span className="block text-[10px] text-muted-foreground">MRP (incl. GST)</span>
          <span className="text-base font-bold text-foreground">
            {formatInr(product.priceInPaise * (qtyInBag > 0 ? qtyInBag : 1))}
          </span>
        </div>

        {isOutOfStock ? (
          <Button disabled className="flex-1">
            Sold Out
          </Button>
        ) : qtyInBag > 0 && selectedVariant ? (
          <div className="flex flex-1 items-center justify-between rounded-xl bg-foreground px-1.5 py-1 text-background">
            <button
              type="button"
              onClick={() => updateQuantity(selectedVariant.id, qtyInBag - 1)}
              aria-label="Decrease pieces"
              className="flex size-9 items-center justify-center rounded-lg bg-white/10 cursor-pointer"
            >
              <Minus className="size-4" />
            </button>
            <span className="text-xs font-semibold">
              {qtyInBag} in Bag ({selectedVariant.size})
            </span>
            <button
              type="button"
              disabled={qtyInBag >= selectedVariant.stock}
              onClick={() => updateQuantity(selectedVariant.id, qtyInBag + 1)}
              aria-label="Increase pieces"
              className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground disabled:opacity-40 cursor-pointer"
            >
              <Plus className="size-4" />
            </button>
          </div>
        ) : (
          <Button type="button" onClick={handleAddToBag} className="flex-1">
            <ShoppingBag className="size-4" />
            <span>Add to Bag</span>
          </Button>
        )}
      </div>
    </>
  );
}
