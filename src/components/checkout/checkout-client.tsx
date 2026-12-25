'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Script from 'next/script';
import { useRouter } from 'next/navigation';
import {
  MapPin,
  Plus,
  ShieldCheck,
  Truck,
  Banknote,
  CreditCard,
  AlertCircle,
  CheckCircle2,
  Trash2,
  Minus,
} from 'lucide-react';
import { useCart } from '@/components/cart/cart-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { INDIAN_STATES, type GstOrderSummary } from '@/lib/gst';
import { formatInr, cn } from '@/lib/utils';

export interface SavedAddressDto {
  id: string;
  fullName: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  isDefault: boolean;
}

interface PreviewResponse {
  gst: GstOrderSummary;
  codEligible: boolean;
  estimatedDays: string;
  freeShippingApplied: boolean;
  error?: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (res: { error?: { description?: string } }) => void) => void;
    };
  }
}

export function CheckoutClient({
  initialAddresses,
  userEmail,
  userName,
}: {
  initialAddresses: SavedAddressDto[];
  userEmail: string;
  userName: string;
}) {
  const router = useRouter();
  const { items, hydrated, updateQuantity, removeItem, clearCart } = useCart();

  const [savedAddresses, setSavedAddresses] = useState<SavedAddressDto[]>(initialAddresses);
  const [selectedAddressId, setSelectedAddressId] = useState<string>(
    initialAddresses.find((a) => a.isDefault)?.id ?? initialAddresses[0]?.id ?? ''
  );
  const [showAddressForm, setShowAddressForm] = useState(initialAddresses.length === 0);

  // New Address Form
  const [fullName, setFullName] = useState(userName);
  const [phone, setPhone] = useState('');
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('19');
  const [pincode, setPincode] = useState('');
  const [savingAddr, setSavingAddr] = useState(false);

  // Shipping & Payment
  const [shippingMode, setShippingMode] = useState<'EXPRESS' | 'SURFACE'>('EXPRESS');
  const [paymentMethod, setPaymentMethod] = useState<'RAZORPAY' | 'COD'>('RAZORPAY');
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Fetch live server-side GST & Delhivery shipping preview whenever cart, address, or mode changes
  useEffect(() => {
    if (!hydrated || items.length === 0 || !selectedAddressId) {
      setPreview(null);
      return;
    }

    let cancelled = false;
    const loadPreview = async () => {
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const res = await fetch('/api/checkout/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
            addressId: selectedAddressId,
            shippingMode,
          }),
        });
        const data = (await res.json()) as PreviewResponse;
        if (cancelled) return;
        if (!res.ok) {
          setPreviewError(data.error || 'Could not verify shipping & GST for this address.');
          setPreview(null);
        } else {
          setPreview(data);
          if (!data.codEligible && paymentMethod === 'COD') {
            setPaymentMethod('RAZORPAY');
          }
        }
      } catch {
        if (!cancelled) {
          setPreviewError('Network error calculating GST and Delhivery shipping.');
          setPreview(null);
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    };

    void loadPreview();
    return () => {
      cancelled = true;
    };
  }, [hydrated, items, selectedAddressId, shippingMode, paymentMethod]);

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAddr(true);
    setCheckoutError(null);

    const stateObj = INDIAN_STATES.find((s) => s.code === stateCode);
    try {
      const res = await fetch('/api/addresses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          phone,
          line1,
          line2: line2 || null,
          city,
          state: stateObj?.name ?? 'West Bengal',
          stateCode,
          pincode,
          isDefault: savedAddresses.length === 0,
        }),
      });
      const data = (await res.json()) as { address?: SavedAddressDto; error?: string };
      if (!res.ok || !data.address) {
        setCheckoutError(data.error || 'Unable to save address.');
        return;
      }
      setSavedAddresses((prev) => [data.address!, ...prev]);
      setSelectedAddressId(data.address.id);
      setShowAddressForm(false);
    } catch {
      setCheckoutError('Network error saving delivery address.');
    } finally {
      setSavingAddr(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!selectedAddressId || items.length === 0) return;
    setSubmitting(true);
    setCheckoutError(null);

    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
          addressId: selectedAddressId,
          paymentMethod,
          shippingMode,
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        orderNumber: string;
        paymentMethod: 'RAZORPAY' | 'COD';
        razorpay: {
          orderId: string;
          amount: number;
          currency: string;
          keyId: string;
        } | null;
      };

      if (!res.ok) {
        setCheckoutError(data.error || 'Checkout failed.');
        setSubmitting(false);
        return;
      }

      if (data.paymentMethod === 'COD' || !data.razorpay) {
        clearCart();
        router.push(`/orders/${data.orderNumber}`);
        return;
      }

      if (!window.Razorpay) {
        setCheckoutError('Razorpay SDK is still loading. Please try again in a moment.');
        setSubmitting(false);
        return;
      }

      const selectedAddr = savedAddresses.find((a) => a.id === selectedAddressId);
      const rzp = new window.Razorpay({
        key: data.razorpay.keyId,
        amount: data.razorpay.amount,
        currency: data.razorpay.currency,
        name: 'KurtiKatha (কুর্টিকথা)',
        description: `Order #${data.orderNumber}`,
        order_id: data.razorpay.orderId,
        prefill: {
          name: selectedAddr?.fullName || userName,
          email: userEmail,
          contact: selectedAddr?.phone || '',
        },
        theme: { color: '#8B1E24' },
        handler: async (paymentResp: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          const verifyRes = await fetch('/api/checkout/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              orderNumber: data.orderNumber,
              ...paymentResp,
            }),
          });
          if (verifyRes.ok) {
            clearCart();
            router.push(`/orders/${data.orderNumber}`);
          } else {
            setCheckoutError('Payment captured, verifying status in Orders...');
            router.push(`/orders/${data.orderNumber}`);
          }
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
            setCheckoutError('Payment window closed. You can retry checkout anytime.');
          },
        },
      });

      rzp.on('payment.failed', (failRes) => {
        setSubmitting(false);
        setCheckoutError(failRes.error?.description || 'Razorpay payment failed.');
      });

      rzp.open();
    } catch {
      setCheckoutError('Unable to initialize checkout right now.');
      setSubmitting(false);
    }
  };

  if (!hydrated) {
    return <div className="py-12 text-sm text-muted-foreground">Loading checkout...</div>;
  }

  if (items.length === 0) {
    return (
      <Card className="mx-auto max-w-lg text-center">
        <CardContent className="p-10 space-y-4">
          <h2 className="font-serif text-2xl font-semibold">Your Bag is Empty</h2>
          <p className="text-sm text-muted-foreground">
            Add handcrafted kurtis to your bag before checking out.
          </p>
          <Button asChild>
            <Link href="/shop">Explore Collection</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Delivery Address, Shipping Mode & Payment Method */}
        <div className="space-y-6 lg:col-span-7">
          {checkoutError && (
            <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{checkoutError}</span>
            </div>
          )}

          {/* 1. Delivery Address */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-xl">
                <MapPin className="size-5 text-primary" />
                <span>1. Delivery Address (GST Place of Supply)</span>
              </CardTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowAddressForm((v) => !v)}
              >
                <Plus className="size-3.5" />
                <span>{showAddressForm ? 'Cancel' : 'New Address'}</span>
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {savedAddresses.length > 0 && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {savedAddresses.map((addr) => {
                    const active = selectedAddressId === addr.id;
                    return (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => setSelectedAddressId(addr.id)}
                        className={cn(
                          'rounded-xl border p-3.5 text-left transition-all cursor-pointer space-y-1',
                          active
                            ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                            : 'border-border bg-card hover:border-primary/50'
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold">{addr.fullName}</span>
                          <Badge variant="outline" className="text-[10px]">
                            Code {addr.stateCode}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {addr.line1}
                          {addr.line2 ? `, ${addr.line2}` : ''}, {addr.city}, {addr.state} -{' '}
                          {addr.pincode}
                        </p>
                        <p className="text-xs font-medium text-foreground">Ph: {addr.phone}</p>
                      </button>
                    );
                  })}
                </div>
              )}

              {showAddressForm && (
                <form
                  onSubmit={handleSaveAddress}
                  className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-secondary/25 p-4 sm:grid-cols-2"
                >
                  <div className="space-y-1">
                    <Label htmlFor="addr-name">Full Name</Label>
                    <Input
                      id="addr-name"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="addr-phone">10-Digit Mobile</Label>
                    <Input
                      id="addr-phone"
                      required
                      maxLength={10}
                      inputMode="numeric"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="9830011223"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="addr-line1">Address Line 1</Label>
                    <Input
                      id="addr-line1"
                      required
                      value={line1}
                      onChange={(e) => setLine1(e.target.value)}
                      placeholder="House/Flat No, Building, Street"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="addr-line2">Landmark / Locality (Optional)</Label>
                    <Input
                      id="addr-line2"
                      value={line2}
                      onChange={(e) => setLine2(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="addr-city">City</Label>
                    <Input
                      id="addr-city"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="addr-pin">6-Digit Pincode</Label>
                    <Input
                      id="addr-pin"
                      required
                      maxLength={6}
                      inputMode="numeric"
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="700029"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="addr-state">State / UT (Official GST Code)</Label>
                    <select
                      id="addr-state"
                      value={stateCode}
                      onChange={(e) => setStateCode(e.target.value)}
                      className="flex h-11 w-full rounded-xl border border-input bg-card px-3 text-sm"
                    >
                      {INDIAN_STATES.map((st) => (
                        <option key={st.code} value={st.code}>
                          {st.name} ({st.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2 flex justify-end">
                    <Button type="submit" disabled={savingAddr}>
                      {savingAddr ? 'Saving...' : 'Save & Use Address'}
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>

          {/* 2. Delhivery Speed & Payment Method */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-xl">
                <Truck className="size-5 text-primary" />
                <span>2. Delhivery Mode & Payment</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(['EXPRESS', 'SURFACE'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setShippingMode(mode)}
                    className={cn(
                      'rounded-xl border p-3.5 text-left transition-all cursor-pointer',
                      shippingMode === mode
                        ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                        : 'border-border bg-card'
                    )}
                  >
                    <p className="text-sm font-semibold">
                      {mode === 'EXPRESS' ? 'Delhivery Express Air' : 'Delhivery Surface'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {mode === 'EXPRESS' ? 'Fastest 3-5 day Pan-India delivery' : 'Economical ground delivery'}
                    </p>
                  </button>
                ))}
              </div>

              <div className="space-y-2.5 border-t border-border pt-4">
                <Label>Select Payment Method</Label>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('RAZORPAY')}
                    className={cn(
                      'flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer',
                      paymentMethod === 'RAZORPAY'
                        ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                        : 'border-border bg-card'
                    )}
                  >
                    <CreditCard className="size-5 text-primary shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold">Razorpay (UPI / Cards / Netbanking)</p>
                      <p className="text-xs text-muted-foreground">
                        GPay, PhonePe, Paytm, Visa, RuPay
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={!preview?.codEligible}
                    onClick={() => setPaymentMethod('COD')}
                    className={cn(
                      'flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all',
                      !preview?.codEligible
                        ? 'border-border bg-secondary/50 opacity-50 cursor-not-allowed'
                        : paymentMethod === 'COD'
                          ? 'border-primary bg-primary/5 ring-2 ring-primary/20 cursor-pointer'
                          : 'border-border bg-card cursor-pointer'
                    )}
                  >
                    <Banknote className="size-5 text-primary shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold">Cash on Delivery (COD)</p>
                      <p className="text-xs text-muted-foreground">
                        {preview
                          ? preview.codEligible
                            ? 'Available at your Delhivery pincode'
                            : 'Not serviceable for COD at this pincode'
                          : 'Select address to check COD eligibility'}
                      </p>
                    </div>
                  </button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Editable Bag Summary + Live Server GST Breakdown */}
        <div className="lg:col-span-5">
          <Card className="sticky top-24">
            <CardHeader>
              <CardTitle>Bag & Live GST Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Editable Bag Items */}
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {items.map((item) => (
                  <div
                    key={item.variantId}
                    className="flex items-center justify-between gap-3 border-b border-border/60 pb-3 last:border-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{item.title}</p>
                      <p className="text-xs text-muted-foreground">
                        Size {item.size} · {formatInr(item.priceInPaise)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                        className="flex size-7 items-center justify-center rounded-md border border-border hover:bg-secondary cursor-pointer"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="size-3" />
                      </button>
                      <span className="min-w-5 text-center text-xs font-semibold">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={item.quantity >= item.maxStock}
                        onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                        className="flex size-7 items-center justify-center rounded-md border border-border hover:bg-secondary disabled:opacity-40 cursor-pointer"
                        aria-label="Increase quantity"
                      >
                        <Plus className="size-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(item.variantId)}
                        className="ml-1 text-muted-foreground hover:text-destructive cursor-pointer"
                        aria-label="Remove item"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {previewLoading && (
                <p className="text-xs text-muted-foreground animate-pulse">
                  Calculating Delhivery shipping & Indian GST breakup...
                </p>
              )}

              {previewError && (
                <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                  {previewError}
                </div>
              )}

              {preview && (
                <div className="space-y-2 border-t border-border pt-4 text-xs">
                  <div className="flex items-center justify-between text-emerald-700 font-medium">
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="size-3.5" />
                      Place of Supply: {preview.gst.placeOfSupplyStateName} (
                      {preview.gst.placeOfSupplyStateCode})
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {preview.gst.supplyType === 'INTRA_STATE' ? 'CGST+SGST' : 'IGST'}
                    </Badge>
                  </div>

                  <div className="flex justify-between text-muted-foreground">
                    <span>Taxable Value (Goods)</span>
                    <span>{formatInr(preview.gst.taxableSubtotalPaise)}</span>
                  </div>

                  {preview.gst.supplyType === 'INTRA_STATE' ? (
                    <>
                      <div className="flex justify-between text-muted-foreground">
                        <span>CGST (Goods)</span>
                        <span>{formatInr(preview.gst.cgstPaise)}</span>
                      </div>
                      <div className="flex justify-between text-muted-foreground">
                        <span>SGST (Goods)</span>
                        <span>{formatInr(preview.gst.sgstPaise)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between text-muted-foreground">
                      <span>IGST (Goods)</span>
                      <span>{formatInr(preview.gst.igstPaise)}</span>
                    </div>
                  )}

                  <div className="flex justify-between text-muted-foreground">
                    <span>Delhivery Shipping ({preview.estimatedDays})</span>
                    <span>
                      {preview.freeShippingApplied
                        ? 'FREE'
                        : formatInr(preview.gst.shippingPaise)}
                    </span>
                  </div>

                  <div className="flex justify-between border-t border-border pt-3 text-base font-bold text-foreground">
                    <span>Total Payable (incl. GST)</span>
                    <span className="text-primary">{formatInr(preview.gst.totalPaise)}</span>
                  </div>
                </div>
              )}

              <Button
                type="button"
                size="lg"
                className="w-full"
                disabled={!preview || previewLoading || submitting}
                onClick={handlePlaceOrder}
              >
                <ShieldCheck className="size-4" />
                <span>
                  {submitting
                    ? 'Processing Order...'
                    : paymentMethod === 'COD'
                      ? 'Confirm COD Order'
                      : 'Pay Securely with Razorpay'}
                </span>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
