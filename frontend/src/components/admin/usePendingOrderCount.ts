'use client';

import { useEffect, useRef, useState } from 'react';
import { adminApi } from '@/lib/api';

const POLL_INTERVAL_MS = 30_000;

// How many orders wait for the shop to confirm them, refreshed while the admin
// area is open. `onNewOrder` runs when the number goes up after the first read,
// so opening the page with old pending orders is silent.
export function usePendingOrderCount(onNewOrder?: (count: number) => void): number | null {
  const [count, setCount] = useState<number | null>(null);
  const previous = useRef<number | null>(null);
  const notify = useRef(onNewOrder);

  useEffect(() => {
    notify.current = onNewOrder;
  }, [onNewOrder]);

  useEffect(() => {
    let stopped = false;

    const read = async () => {
      const params = new URLSearchParams({ status: 'pending', page: '1', limit: '1' });
      try {
        const response = await adminApi.getOrders(params);
        if (stopped || !response.success || !response.data) return;
        const next = response.data.pagination.total;
        if (previous.current !== null && next > previous.current) notify.current?.(next);
        previous.current = next;
        setCount(next);
      } catch {
        // A failed read keeps the last number; the next read tries again.
      }
    };

    void read();
    const timer = window.setInterval(() => void read(), POLL_INTERVAL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, []);

  return count;
}
