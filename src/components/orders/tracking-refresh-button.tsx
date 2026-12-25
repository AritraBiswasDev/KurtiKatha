'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function TrackingRefreshButton({ orderNumber }: { orderNumber: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const handleRefresh = async () => {
    setLoading(true);
    setNote(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/track`, {
        method: 'POST',
      });
      const data = (await res.json()) as { cached?: boolean; error?: string };
      if (!res.ok) {
        setNote(data.error || 'Could not refresh tracking.');
      } else {
        setNote(data.cached ? 'Showing recent scan (refreshes every 5 min).' : 'Tracking updated!');
        router.refresh();
      }
    } catch {
      setNote('Network error refreshing tracking.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center gap-3">
      <Button type="button" variant="outline" size="sm" onClick={handleRefresh} disabled={loading}>
        <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
        <span>{loading ? 'Syncing...' : 'Refresh Delhivery Status'}</span>
      </Button>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </div>
  );
}
