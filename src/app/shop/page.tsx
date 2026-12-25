import React, { Suspense } from 'react';
import Link from 'next/link';
import { getCachedCategories, getCachedShopCatalog } from '@/lib/catalog';
import { ProductCard } from '@/components/product/product-card';
import { CatalogToolbar, CatalogSidebar } from '@/components/product/catalog-filters';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Shop All Kurtis',
  description:
    'Browse handcrafted cotton, mulmul, chikankari, and festive Anarkali kurtis across sizes XS to XXL.',
};

interface ShopPageProps {
  searchParams: Promise<{
    category?: string;
    size?: string;
    fabric?: string;
    price?: string;
    q?: string;
    sort?: string;
    page?: string;
  }>;
}

export default async function ShopPage({ searchParams }: ShopPageProps) {
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);

  const [categories, catalog] = await Promise.all([
    getCachedCategories(),
    getCachedShopCatalog({
      category: sp.category,
      size: sp.size,
      fabric: sp.fabric,
      priceBucket: sp.price,
      search: sp.q,
      sort: sp.sort,
      page,
      limit: 12,
    }),
  ]);

  const buildPageHref = (targetPage: number) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (v) next.set(k, v);
    }
    next.set('page', String(targetPage));
    return `/shop?${next.toString()}`;
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">
          KurtiKatha Collection
        </p>
        <h1 className="font-serif text-3xl font-semibold text-foreground sm:text-4xl">
          Handcrafted Indian Kurtis
        </h1>
        <p className="text-sm text-muted-foreground">
          Showing {catalog.items.length} of {catalog.totalCount} styles
        </p>
      </div>

      <Suspense fallback={<div className="h-11 rounded-xl bg-secondary animate-pulse" />}>
        <CatalogToolbar categories={categories} fabrics={catalog.fabrics} />
      </Suspense>

      <div className="flex flex-col lg:flex-row lg:items-start lg:gap-8">
        <Suspense fallback={<div className="hidden lg:block w-60 h-96 rounded-2xl bg-secondary animate-pulse" />}>
          <CatalogSidebar categories={categories} fabrics={catalog.fabrics} />
        </Suspense>

        <div className="flex-1 min-w-0 space-y-8">
          {catalog.items.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card p-12 text-center space-y-3">
              <p className="font-serif text-xl font-semibold">No kurtis match your filters</p>
              <p className="text-sm text-muted-foreground">
                Try clearing a filter or exploring our full handcrafted collection.
              </p>
              <Button asChild variant="outline">
                <Link href="/shop">Reset Filters</Link>
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5">
              {catalog.items.map((product, idx) => (
                <ProductCard key={product.id} product={product} priority={idx < 2} />
              ))}
            </div>
          )}

          {catalog.totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              {catalog.page > 1 && (
                <Button asChild variant="outline" size="sm">
                  <Link href={buildPageHref(catalog.page - 1)}>Previous</Link>
                </Button>
              )}
              <span className="px-3 text-xs font-medium text-muted-foreground">
                Page {catalog.page} of {catalog.totalPages}
              </span>
              {catalog.page < catalog.totalPages && (
                <Button asChild variant="outline" size="sm">
                  <Link href={buildPageHref(catalog.page + 1)}>Next</Link>
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
