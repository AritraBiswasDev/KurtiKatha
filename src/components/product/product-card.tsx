import Image from 'next/image';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { formatInr } from '@/lib/utils';
import type { CatalogProductSummary } from '@/lib/catalog';

interface ProductCardProps {
  product: CatalogProductSummary;
  priority?: boolean;
}

export function ProductCard({ product, priority = false }: ProductCardProps) {
  const imageUrl =
    product.images[0]?.url ||
    'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=800&q=80';
  const imageAlt = product.images[0]?.alt || product.title;

  const discountPct =
    product.compareAtPaise && product.compareAtPaise > product.priceInPaise
      ? Math.round(((product.compareAtPaise - product.priceInPaise) / product.compareAtPaise) * 100)
      : 0;

  const isLowGst = product.priceInPaise <= 105_000;

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-shadow hover:shadow-md">
      <Link
        href={`/product/${product.slug}`}
        className="relative block aspect-[3/4] w-full overflow-hidden bg-secondary"
      >
        <Image
          src={imageUrl}
          alt={imageAlt}
          fill
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
          priority={priority}
          loading={priority ? undefined : 'lazy'}
          className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />

        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
          {discountPct > 0 && (
            <Badge className="bg-background/95 text-foreground border border-border shadow-2xs text-[10px]">
              {discountPct}% OFF
            </Badge>
          )}
          {product.totalStock === 0 && (
            <Badge variant="destructive" className="text-[10px]">
              Sold Out
            </Badge>
          )}
        </div>

        <div className="absolute bottom-2.5 left-2.5">
          <span className="rounded-md bg-background/90 px-2 py-0.5 text-[10px] font-medium text-muted-foreground backdrop-blur-xs">
            {isLowGst ? '5% GST incl.' : '12% GST incl.'}
          </span>
        </div>
      </Link>

      <div className="flex flex-1 flex-col justify-between p-3.5 sm:p-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            {product.fabric}
          </p>
          <Link href={`/product/${product.slug}`} className="mt-1 block">
            <h3 className="line-clamp-2 text-sm font-medium text-foreground group-hover:text-primary transition-colors">
              {product.title}
            </h3>
          </Link>
        </div>

        <div className="mt-3 space-y-2 border-t border-border/60 pt-2.5">
          <div className="flex items-baseline gap-2">
            <span className="text-base font-bold text-primary">
              {formatInr(product.priceInPaise)}
            </span>
            {product.compareAtPaise && product.compareAtPaise > product.priceInPaise && (
              <span className="text-xs text-muted-foreground line-through">
                {formatInr(product.compareAtPaise)}
              </span>
            )}
          </div>

          {product.availableSizes.length > 0 && (
            <p className="text-[11px] text-muted-foreground truncate">
              Sizes: {product.availableSizes.join(' · ')}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
