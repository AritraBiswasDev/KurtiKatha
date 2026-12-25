import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getCachedCategories, getCachedShopCatalog } from '@/lib/catalog';
import { ProductCard } from '@/components/product/product-card';

export const dynamic = 'force-dynamic';

interface CategoryPageProps {
  params: Promise<{ slug: string }>;
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { slug } = await params;
  const [categories, catalog] = await Promise.all([
    getCachedCategories(),
    getCachedShopCatalog({ category: slug, limit: 24 }),
  ]);

  const category = categories.find((c) => c.slug === slug);
  if (!category) {
    notFound();
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      <div className="space-y-2">
        <Link
          href="/shop"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-primary"
        >
          <ArrowLeft className="size-3.5" />
          <span>Back to All Kurtis</span>
        </Link>
        <h1 className="font-serif text-3xl font-semibold text-foreground sm:text-4xl">
          {category.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          {catalog.totalCount} handcrafted {catalog.totalCount === 1 ? 'style' : 'styles'} available
        </p>
      </div>

      {catalog.items.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-12 text-center text-sm text-muted-foreground">
          No active kurtis found in this category yet.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 sm:gap-6">
          {catalog.items.map((product, idx) => (
            <ProductCard key={product.id} product={product} priority={idx < 2} />
          ))}
        </div>
      )}
    </main>
  );
}
