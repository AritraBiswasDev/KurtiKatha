'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileDown, Printer, RefreshCw, RotateCcw, Truck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { formatInr } from '@/lib/utils';
import {
  initiateReversePickupAction,
  manifestOrderWithDelhiveryAction,
  syncOrderTrackingAction,
} from '@/app/admin/orders/actions';

export interface AdminOrderRow {
  id: string;
  orderNumber: string;
  status: string;
  paymentMethod: 'RAZORPAY' | 'COD';
  totalPaise: number;
  gstSupplyType: 'INTRA_STATE' | 'INTER_STATE';
  placeOfSupplyStateCode: string;
  customerName: string;
  city: string;
  pincode: string;
  createdAtIso: string;
  invoiceNumber: string | null;
  waybill: string | null;
  carrierStatus: string | null;
}

export function AdminOrdersManager({ initialOrders }: { initialOrders: AdminOrderRow[] }) {
  const router = useRouter();
  const [busyOrder, setBusyOrder] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const runAction = async (
    orderNumber: string,
    fn: () => Promise<{ ok: boolean; error?: string; waybill?: string; returnWaybill?: string; status?: string }>
  ) => {
    setBusyOrder(orderNumber);
    setFeedback(null);
    const res = await fn();
    setBusyOrder(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Operation failed' });
      return;
    }
    if (res.waybill) {
      setFeedback({ type: 'success', text: `Manifested! Delhivery AWB: ${res.waybill}` });
    } else if (res.returnWaybill) {
      setFeedback({ type: 'success', text: `Reverse pickup AWB: ${res.returnWaybill}` });
    } else if (res.status) {
      setFeedback({ type: 'success', text: `Synced status: ${res.status}` });
    }
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-destructive/30 bg-destructive/10 text-destructive'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {initialOrders.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-muted-foreground">
            No customer orders found yet.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {initialOrders.map((ord) => {
            const isBusy = busyOrder === ord.orderNumber;
            const canManifest =
              !ord.waybill &&
              ['PAID', 'PACKED'].includes(ord.status);

            return (
              <Card key={ord.id}>
                <CardContent className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-foreground">
                          {ord.orderNumber}
                        </span>
                        <Badge>{ord.status.replace(/_/g, ' ')}</Badge>
                        <Badge variant="outline">{ord.paymentMethod}</Badge>
                        <Badge variant="secondary">
                          {ord.gstSupplyType === 'INTRA_STATE' ? 'CGST+SGST' : 'IGST'} ({ord.placeOfSupplyStateCode})
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {ord.customerName} · {ord.city} ({ord.pincode}) ·{' '}
                        {ord.invoiceNumber ? `Invoice ${ord.invoiceNumber}` : 'Invoice pending payment'}
                        {ord.waybill ? ` · AWB ${ord.waybill} (${ord.carrierStatus})` : ''}
                      </p>
                    </div>

                    <div className="text-base font-bold text-primary">
                      {formatInr(ord.totalPaise)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                    {canManifest && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                          runAction(ord.orderNumber, () =>
                            manifestOrderWithDelhiveryAction({
                              orderNumber: ord.orderNumber,
                              shippingMode: 'EXPRESS',
                            })
                          )
                        }
                      >
                        <Truck className="size-3.5" />
                        <span>{isBusy ? 'Manifesting...' : 'Manifest with Delhivery (Generate AWB)'}</span>
                      </Button>
                    )}

                    {ord.waybill && (
                      <>
                        <Button asChild size="sm" variant="outline">
                          <Link
                            href={`/admin/orders/${ord.orderNumber}/packing-slip`}
                            className="flex items-center gap-1.5"
                          >
                            <Printer className="size-3.5" />
                            <span>Print Packing Slip</span>
                          </Link>
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() =>
                            runAction(ord.orderNumber, () => syncOrderTrackingAction(ord.orderNumber))
                          }
                        >
                          <RefreshCw className="size-3.5" />
                          <span>Sync Tracking</span>
                        </Button>
                      </>
                    )}

                    {ord.invoiceNumber && (
                      <Button asChild size="sm" variant="outline">
                        <a
                          href={`/api/orders/${ord.orderNumber}/invoice`}
                          className="flex items-center gap-1.5"
                        >
                          <FileDown className="size-3.5" />
                          <span>Download Tax Invoice PDF</span>
                        </a>
                      </Button>
                    )}

                    {ord.status === 'DELIVERED' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() =>
                          runAction(ord.orderNumber, () =>
                            initiateReversePickupAction(ord.orderNumber)
                          )
                        }
                      >
                        <RotateCcw className="size-3.5" />
                        <span>Initiate Reverse Pickup</span>
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
