'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, Grid2x2, PackageCheck, ShoppingBag, User } from 'lucide-react';
import { useCart } from '@/components/cart/cart-provider';
import { cn } from '@/lib/utils';

export function MobileNav() {
  const pathname = usePathname();
  const { totalItems, setDrawerOpen } = useCart();

  if (pathname.startsWith('/admin')) {
    return null;
  }

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 flex h-16 items-center justify-around border-t border-border bg-background/95 px-2 backdrop-blur-md md:hidden"
    >
      <Link
        href="/"
        className={cn(
          'flex min-h-11 min-w-12 flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
          pathname === '/' ? 'text-primary' : 'text-muted-foreground'
        )}
      >
        <Home className="size-5" />
        <span>Home</span>
      </Link>

      <Link
        href="/shop"
        className={cn(
          'flex min-h-11 min-w-12 flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
          pathname.startsWith('/shop') || pathname.startsWith('/categories')
            ? 'text-primary'
            : 'text-muted-foreground'
        )}
      >
        <Grid2x2 className="size-5" />
        <span>Shop</span>
      </Link>

      <Link
        href="/orders"
        className={cn(
          'flex min-h-11 min-w-12 flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
          pathname.startsWith('/orders') ? 'text-primary' : 'text-muted-foreground'
        )}
      >
        <PackageCheck className="size-5" />
        <span>Orders</span>
      </Link>

      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        className="relative flex min-h-11 min-w-12 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted-foreground cursor-pointer"
      >
        <ShoppingBag className="size-5" />
        {totalItems > 0 && (
          <span className="absolute top-1 right-1.5 inline-flex min-w-4 h-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
            {totalItems}
          </span>
        )}
        <span>Bag</span>
      </button>

      <Link
        href="/login"
        className={cn(
          'flex min-h-11 min-w-12 flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
          pathname === '/login' || pathname === '/register'
            ? 'text-primary'
            : 'text-muted-foreground'
        )}
      >
        <User className="size-5" />
        <span>Account</span>
      </Link>
    </nav>
  );
}
