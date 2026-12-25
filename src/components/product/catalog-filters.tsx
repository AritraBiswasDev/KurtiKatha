'use client';

import React, { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { SlidersHorizontal, Search, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import type { CatalogCategory } from '@/lib/catalog';

interface CatalogFiltersProps {
  categories: CatalogCategory[];
  fabrics: string[];
  activeCategory?: string;
}

const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const PRICE_BUCKETS = [
  { label: 'All Prices', value: '' },
  { label: 'Under ₹1,050 (5% GST)', value: 'under-1050' },
  { label: '₹1,051 – ₹1,800', value: '1051-1800' },
  { label: 'Above ₹1,800', value: 'above-1800' },
];

function useFilterUpdater() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const updateFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams.toString());
    if (value && value !== 'all') {
      next.set(key, value);
    } else {
      next.delete(key);
    }
    next.delete('page');
    router.push(`/shop?${next.toString()}`);
  };

  const resetAll = () => {
    router.push('/shop');
  };

  return { searchParams, updateFilter, resetAll };
}

function FilterSections({
  categories,
  fabrics,
  activeCategory,
  onSelectDone,
}: CatalogFiltersProps & { onSelectDone?: () => void }) {
  const { searchParams, updateFilter, resetAll } = useFilterUpdater();

  const currentCategory = activeCategory ?? searchParams.get('category') ?? 'all';
  const currentSize = searchParams.get('size') ?? '';
  const currentFabric = searchParams.get('fabric') ?? '';
  const currentPrice = searchParams.get('price') ?? '';

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">Category</h3>
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => {
              updateFilter('category', 'all');
              onSelectDone?.();
            }}
            className={cn(
              'w-full rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer',
              currentCategory === 'all'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
            )}
          >
            All Kurtis
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                updateFilter('category', cat.slug);
                onSelectDone?.();
              }}
              className={cn(
                'w-full rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer',
                currentCategory === cat.slug
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              )}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2 border-t border-border pt-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">Size</h3>
        <div className="flex flex-wrap gap-2">
          {SIZES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                updateFilter('size', currentSize === s ? '' : s);
                onSelectDone?.();
              }}
              className={cn(
                'min-h-9 min-w-10 rounded-lg border px-2.5 text-xs font-semibold transition-colors cursor-pointer',
                currentSize === s
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:border-primary'
              )}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {fabrics.length > 0 && (
        <div className="space-y-2 border-t border-border pt-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">Fabric</h3>
          <div className="space-y-1">
            {fabrics.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => {
                  updateFilter('fabric', currentFabric === f ? '' : f);
                  onSelectDone?.();
                }}
                className={cn(
                  'w-full rounded-lg px-3 py-1.5 text-left text-xs transition-colors cursor-pointer',
                  currentFabric === f
                    ? 'bg-primary/10 font-semibold text-primary'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                )}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2 border-t border-border pt-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">Price Range</h3>
        <div className="space-y-1">
          {PRICE_BUCKETS.map((b) => (
            <button
              key={b.value || 'all'}
              type="button"
              onClick={() => {
                updateFilter('price', b.value);
                onSelectDone?.();
              }}
              className={cn(
                'w-full rounded-lg px-3 py-1.5 text-left text-xs transition-colors cursor-pointer',
                currentPrice === b.value
                  ? 'bg-primary/10 font-semibold text-primary'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              )}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          resetAll();
          onSelectDone?.();
        }}
        className="w-full"
      >
        <RotateCcw className="size-3.5" />
        <span>Clear All Filters</span>
      </Button>
    </div>
  );
}

export function CatalogToolbar({ categories, fabrics, activeCategory }: CatalogFiltersProps) {
  const { searchParams, updateFilter } = useFilterUpdater();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [searchText, setSearchText] = useState(searchParams.get('q') ?? '');

  const currentSort = searchParams.get('sort') ?? 'newest';

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    updateFilter('q', searchText.trim());
  };

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <form onSubmit={handleSearch} className="flex flex-1 max-w-md gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-3.5 left-3.5 size-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search cotton, chikankari, festive..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            className="pl-10"
            aria-label="Search kurtis"
          />
        </div>
        <Button type="submit" variant="secondary" className="h-11 px-4">
          Search
        </Button>
      </form>

      <div className="flex items-center gap-2">
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetTrigger asChild>
            <Button type="button" variant="outline" className="lg:hidden">
              <SlidersHorizontal className="size-4" />
              <span>Filters</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="p-0">
            <SheetHeader>
              <SheetTitle>Filter Kurtis</SheetTitle>
            </SheetHeader>
            <div className="overflow-y-auto p-5">
              <FilterSections
                categories={categories}
                fabrics={fabrics}
                activeCategory={activeCategory}
                onSelectDone={() => setSheetOpen(false)}
              />
            </div>
          </SheetContent>
        </Sheet>

        <select
          aria-label="Sort products"
          value={currentSort}
          onChange={(e) => updateFilter('sort', e.target.value)}
          className="h-11 rounded-xl border border-input bg-card px-3.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring/50"
        >
          <option value="newest">Newest Arrivals</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
        </select>
      </div>
    </div>
  );
}

export function CatalogSidebar({ categories, fabrics, activeCategory }: CatalogFiltersProps) {
  return (
    <aside className="hidden lg:block w-60 shrink-0 rounded-2xl border border-border bg-card p-5 h-fit sticky top-24">
      <FilterSections categories={categories} fabrics={fabrics} activeCategory={activeCategory} />
    </aside>
  );
}
