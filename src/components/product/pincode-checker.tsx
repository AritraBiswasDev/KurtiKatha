'use client';

import React, { useState } from 'react';
import { CheckCircle2, MapPin, Truck, XCircle, Banknote } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { PincodeServiceability } from '@/lib/delhivery';

export function PincodeChecker() {
  const [pincode, setPincode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PincodeServiceability | null>(null);

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pincode.trim();
    if (!/^[1-9][0-9]{5}$/.test(cleaned)) {
      setError('Enter a valid 6-digit Indian pincode (e.g. 700029)');
      setResult(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/delhivery/pincode?pincode=${encodeURIComponent(cleaned)}`);
      const data = (await res.json()) as PincodeServiceability & { error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not check pincode right now.');
        setResult(null);
      } else {
        setResult(data);
      }
    } catch {
      setError('Network error while checking courier serviceability.');
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-secondary/35 p-4 space-y-3">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-foreground">
        <MapPin className="size-4 text-primary" />
        <span>Check Delhivery Delivery & COD Availability</span>
      </div>

      <form onSubmit={handleCheck} className="flex gap-2">
        <Input
          type="text"
          inputMode="numeric"
          maxLength={6}
          placeholder="Enter 6-digit PIN (e.g. 700029)"
          value={pincode}
          onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          className="h-10 bg-background"
          aria-label="Delivery pincode"
        />
        <Button type="submit" size="sm" variant="outline" disabled={loading} className="h-10 px-4">
          {loading ? 'Checking...' : 'Check'}
        </Button>
      </form>

      {error && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-destructive">
          <XCircle className="size-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {result && (
        <div className="space-y-1.5 text-xs">
          {result.serviceable ? (
            <>
              <p className="flex items-center gap-1.5 font-semibold text-emerald-700">
                <CheckCircle2 className="size-4 shrink-0" />
                <span>
                  Deliverable to {result.city ? `${result.city} (${result.pincode})` : result.pincode} in{' '}
                  {result.estimatedDays}
                </span>
              </p>
              <div className="flex flex-wrap gap-3 pt-0.5 text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Truck className="size-3.5 text-primary" /> Prepaid Razorpay Eligible
                </span>
                <span className="inline-flex items-center gap-1">
                  <Banknote className="size-3.5 text-primary" />
                  {result.cod ? 'Cash on Delivery (COD) Available' : 'Prepaid Only (No COD at this PIN)'}
                </span>
              </div>
            </>
          ) : (
            <p className="flex items-center gap-1.5 font-medium text-destructive">
              <XCircle className="size-4 shrink-0" />
              <span>{result.reason || 'Sorry, this pincode is currently non-serviceable.'}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
