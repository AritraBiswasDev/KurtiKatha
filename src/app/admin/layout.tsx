import React from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LayoutDashboard, Package, ShoppingCart, ShieldAlert } from 'lucide-react';
import { AuthError, requireAdmin } from '@/lib/auth-guard';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  try {
    await requireAdmin();
  } catch (err) {
    if (err instanceof AuthError && err.statusCode === 401) {
      redirect('/login?next=/admin');
    }
    return (
      <main className="mx-auto flex min-h-[70dvh] max-w-lg flex-col items-center justify-center px-4 text-center space-y-4">
        <div className="rounded-full bg-destructive/10 p-4 text-destructive">
          <ShieldAlert className="size-8" />
        </div>
        <h1 className="font-serif text-2xl font-semibold">403 — Administrator Access Required</h1>
        <p className="text-sm text-muted-foreground">
          Your account does not have ADMIN permissions to view KurtiKatha store operations.
        </p>
        <Button asChild variant="outline">
          <Link href="/">Return to Storefront</Link>
        </Button>
      </main>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            KurtiKatha Operations
          </p>
          <h1 className="font-serif text-2xl font-semibold text-foreground sm:text-3xl">
            Store Admin Console
          </h1>
        </div>

        <nav aria-label="Admin navigation" className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/admin" className="flex items-center gap-1.5">
              <LayoutDashboard className="size-4" />
              <span>Overview</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/products" className="flex items-center gap-1.5">
              <Package className="size-4" />
              <span>Products & Stock</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/orders" className="flex items-center gap-1.5">
              <ShoppingCart className="size-4" />
              <span>Orders & Delhivery</span>
            </Link>
          </Button>
        </nav>
      </div>

      {children}
    </div>
  );
}
