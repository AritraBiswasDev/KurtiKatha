import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ShieldCheck, Truck, FileText, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ProductCard } from '@/components/product/product-card';
import { getCachedCategories, getCachedFeaturedProducts } from '@/lib/catalog';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [categories, featuredProducts] = await Promise.all([
    getCachedCategories(),
    getCachedFeaturedProducts(8),
  ]);

  return (
    <main className="space-y-16 pb-16">
      {/* Hero Banner */}
      <section className="relative overflow-hidden border-b border-border bg-secondary/40">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-16">
          <div className="space-y-6 lg:col-span-6">
            <Badge variant="accent">Handcrafted in Kolkata · Pan-India Express</Badge>
            <h1 className="font-serif text-4xl font-semibold tracking-tight text-foreground sm:text-5xl lg:text-6xl leading-[1.08]">
              Breathable Indian Kurtis, Woven with{' '}
              <span className="text-primary italic">Story & Craft</span>
            </h1>
            <p className="max-w-xl text-base text-muted-foreground sm:text-lg leading-relaxed">
              From sunlit Sanganeri cottons for everyday grace to zari-kissed Anarkalis for Durga
              Puja and weddings. Transparent GST-inclusive MRPs and reliable Delhivery tracking.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button asChild size="lg">
                <Link href="/shop" className="flex items-center gap-2">
                  <span>Shop All Kurtis</span>
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/shop?price=under-1050">Under ₹1,050 (5% GST)</Link>
              </Button>
            </div>

            <div className="grid grid-cols-3 gap-4 border-t border-border pt-6 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <Truck className="size-4 text-primary shrink-0" />
                <span>Free delivery ₹999+</span>
              </div>
              <div className="flex items-center gap-2">
                <FileText className="size-4 text-primary shrink-0" />
                <span>Instant GST PDF</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-primary shrink-0" />
                <span>UPI & Verified COD</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative mx-auto aspect-[3/4] w-full max-w-md overflow-hidden rounded-3xl border border-border bg-secondary shadow-xl">
              <Image
                src="https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=1000&q=85"
                alt="KurtiKatha Handcrafted Ethnic Kurti Collection"
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 450px"
                className="object-cover"
              />
              <div className="absolute inset-x-4 bottom-4 rounded-2xl border border-white/20 bg-foreground/85 p-4 text-background backdrop-blur-md">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                  New Festive Edit
                </p>
                <p className="font-serif text-lg font-medium">
                  Chanderi, Mulmul & Hand-Embroidered Chikankari
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Category Strip */}
      {categories.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                Curated Weaves
              </p>
              <h2 className="font-serif text-2xl font-semibold text-foreground sm:text-3xl">
                Shop by Collection
              </h2>
            </div>
            <Link
              href="/shop"
              className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
            >
              <span>View all</span>
              <ArrowRight className="size-4" />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-6">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                href={`/categories/${cat.slug}`}
                className="group relative aspect-[3/4] overflow-hidden rounded-2xl border border-border bg-secondary"
              >
                <Image
                  src={cat.imageUrl}
                  alt={cat.name}
                  fill
                  loading="lazy"
                  sizes="(max-width: 640px) 50vw, 25vw"
                  className="object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                <div className="absolute inset-x-3 bottom-3 text-white">
                  <h3 className="font-serif text-lg font-semibold leading-tight">{cat.name}</h3>
                  <span className="mt-1 inline-flex items-center gap-1 text-xs text-white/85">
                    Explore <ArrowRight className="size-3" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Featured Products */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              Handpicked Wardrobe
            </p>
            <h2 className="font-serif text-2xl font-semibold text-foreground sm:text-3xl">
              Signature Kurtis
            </h2>
          </div>
          <Link
            href="/shop"
            className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
          >
            <span>All Styles</span>
            <ArrowRight className="size-4" />
          </Link>
        </div>

        {featuredProducts.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
            Run <code className="font-mono text-foreground">npm run db:seed</code> to populate the 10
            KurtiKatha catalog styles.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 sm:gap-6">
            {featuredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>

      {/* Craftsmanship Callout */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-border bg-secondary/50 p-6 sm:p-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
              <Sparkles className="size-4" />
              <span>Transparent Indian D2C Pricing</span>
            </div>
            <h2 className="font-serif text-2xl font-semibold sm:text-3xl">
              Every Kurti Includes Complete HSN 6206 GST Breakdown
            </h2>
            <p className="text-sm text-muted-foreground sm:text-base">
              Apparel up to ₹1,000 taxable value (₹1,050 MRP) attracts 5% GST, while heirloom festive
              silks attract 12% GST—computed automatically and downloadable as an A4 Tax Invoice PDF.
            </p>
          </div>
          <Button asChild size="lg" variant="default" className="shrink-0">
            <Link href="/shop">Explore Catalog</Link>
          </Button>
        </div>
      </section>
    </main>
  );
}
