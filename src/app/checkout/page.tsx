import { redirect } from 'next/navigation';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { addresses } from '@/db/schema';
import { AuthError, requireAuth } from '@/lib/auth-guard';
import { CheckoutClient } from '@/components/checkout/checkout-client';

export const dynamic = 'force-dynamic';

export default async function CheckoutPage() {
  let session;
  try {
    session = await requireAuth();
  } catch (err) {
    if (err instanceof AuthError && err.statusCode === 401) {
      redirect('/login?next=/checkout');
    }
    throw err;
  }

  const userAddresses = await db
    .select()
    .from(addresses)
    .where(eq(addresses.userId, session.user.id))
    .orderBy(desc(addresses.isDefault));

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">
          Zero-Trust Server Pricing
        </p>
        <h1 className="font-serif text-3xl font-semibold">Secure Checkout</h1>
      </div>

      <CheckoutClient
        initialAddresses={userAddresses}
        userEmail={session.user.email}
        userName={session.user.name}
      />
    </main>
  );
}
