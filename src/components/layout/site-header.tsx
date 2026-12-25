'use client';

import Link from 'next/link';
import { ShoppingBag, Search, User, Shield, LogOut } from 'lucide-react';
import { useCart } from '@/components/cart/cart-provider';
import { useSession, signOut } from '@/lib/auth-client';
import { Button } from '@/components/ui/button';

export function SiteHeader() {
  const { totalItems, setDrawerOpen } = useCart();
  const { data: session } = useSession();

  const isAdmin = session?.user?.role === 'ADMIN';

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-background/95 backdrop-blur-md">
      <div className="bg-foreground text-background text-[11px] sm:text-xs py-1.5 px-4 text-center font-medium tracking-wide">
        FREE PAN-INDIA DELIVERY ABOVE ₹999 • GST TAX INVOICE ON EVERY ORDER • DELHIVERY EXPRESS
      </div>

      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8 gap-4">
        <Link href="/" className="flex items-baseline gap-2 shrink-0">
          <span className="font-serif text-2xl font-bold tracking-tight text-foreground">
            KurtiKatha
          </span>
          <span className="font-bengali text-lg font-bold text-primary">কুর্টিকথা</span>
        </Link>

        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 text-sm font-medium">
          <Link href="/shop" className="text-foreground/85 hover:text-primary transition-colors">
            All Kurtis
          </Link>
          <Link
            href="/categories/daily-cotton-kurtis"
            className="text-foreground/85 hover:text-primary transition-colors"
          >
            Daily Cotton
          </Link>
          <Link
            href="/categories/festive-anarkali-sets"
            className="text-foreground/85 hover:text-primary transition-colors"
          >
            Festive Anarkali
          </Link>
          <Link
            href="/categories/lucknowi-chikankari"
            className="text-foreground/85 hover:text-primary transition-colors"
          >
            Chikankari
          </Link>
          <Link href="/shop?price=under-1050" className="text-primary font-semibold hover:underline">
            Under ₹1,050 (5% GST)
          </Link>
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          <Link
            href="/shop"
            aria-label="Search kurtis"
            className="inline-flex size-10 items-center justify-center rounded-xl text-foreground hover:bg-secondary transition-colors"
          >
            <Search className="size-5" />
          </Link>

          {isAdmin && (
            <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
              <Link href="/admin" className="flex items-center gap-1.5">
                <Shield className="size-3.5 text-primary" />
                <span>Admin</span>
              </Link>
            </Button>
          )}

          {session?.user ? (
            <div className="hidden sm:flex items-center gap-1.5">
              <Button asChild variant="ghost" size="sm">
                <Link href="/orders" className="flex items-center gap-1.5">
                  <User className="size-4" />
                  <span className="max-w-24 truncate">{session.user.name}</span>
                </Link>
              </Button>
              <button
                type="button"
                onClick={() => signOut()}
                aria-label="Sign out"
                className="inline-flex size-9 items-center justify-center rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
              >
                <LogOut className="size-4" />
              </button>
            </div>
          ) : (
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href="/login">Sign In</Link>
            </Button>
          )}

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open shopping bag"
            className="relative inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-secondary transition-colors cursor-pointer"
          >
            <ShoppingBag className="size-4 text-primary" />
            <span className="hidden sm:inline">Bag</span>
            <span className="inline-flex min-w-5 h-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground">
              {totalItems}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
