import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-secondary/40 pb-20 md:pb-8">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-12 sm:grid-cols-2 lg:grid-cols-4 sm:px-6 lg:px-8">
        <div className="space-y-3">
          <div className="flex items-baseline gap-2">
            <span className="font-serif text-xl font-bold">KurtiKatha</span>
            <span className="font-bengali text-base font-bold text-primary">কুর্টিকথা</span>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Handcrafted breathable Indian kurtis tailored in Kolkata & delivered across India via
            Delhivery Express with compliant GST tax invoicing.
          </p>
        </div>

        <div className="space-y-2.5 text-sm">
          <h3 className="font-semibold text-foreground">Collections</h3>
          <ul className="space-y-1.5 text-muted-foreground">
            <li>
              <Link href="/categories/daily-cotton-kurtis" className="hover:text-primary">
                Daily Cotton Kurtis
              </Link>
            </li>
            <li>
              <Link href="/categories/festive-anarkali-sets" className="hover:text-primary">
                Festive Anarkali Sets
              </Link>
            </li>
            <li>
              <Link href="/categories/lucknowi-chikankari" className="hover:text-primary">
                Lucknowi Chikankari
              </Link>
            </li>
            <li>
              <Link href="/categories/office-straight-kurtis" className="hover:text-primary">
                Office & Straight Kurtis
              </Link>
            </li>
          </ul>
        </div>

        <div className="space-y-2.5 text-sm">
          <h3 className="font-semibold text-foreground">Customer Care</h3>
          <ul className="space-y-1.5 text-muted-foreground">
            <li>
              <Link href="/orders" className="hover:text-primary">
                Track My Order & Invoices
              </Link>
            </li>
            <li>
              <Link href="/shop?price=under-1050" className="hover:text-primary">
                Value Kurtis (5% GST Slab)
              </Link>
            </li>
            <li>
              <Link href="/login" className="hover:text-primary">
                Account Sign In
              </Link>
            </li>
          </ul>
        </div>

        <div className="space-y-2 text-sm text-muted-foreground">
          <h3 className="font-semibold text-foreground">Store & Compliance</h3>
          <p>14B Gariahat Road, Ballygunge, Kolkata - 700019</p>
          <p>Payments: Razorpay UPI / Cards & Verified COD</p>
          <p>Logistics: Delhivery B2C Express</p>
        </div>
      </div>

      <div className="border-t border-border py-4 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} KurtiKatha Ethnic Wear. All prices inclusive of Indian GST.
      </div>
    </footer>
  );
}
