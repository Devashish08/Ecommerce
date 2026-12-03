import { Suspense } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import OrderPage from './page';
import { orderApi } from '@/lib/api';
import type { Order } from '@/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/store', () => ({
  useAuthStore: () => ({ isLoading: false }),
  useShopStore: () => ({ currentShop: null, categories: [] }),
}));
vi.mock('@/lib/api', () => ({ orderApi: { getOrder: vi.fn() } }));
afterEach(cleanup);

const order: Order = {
  id: 'order-1', order_number: '000001', status: 'pending', subtotal: 1000,
  discount: 0, delivery_charge: 0, total: 1000, payment_method: 'pay_at_store',
  payment_status: 'pending', delivery_method: 'pickup', items: [], created_at: '2026-01-01T00:00:00Z',
};

it.each([
  ['pending', 'Order Placed'], ['confirmed', 'Order Confirmed'],
  ['processing', 'Order Being Prepared'], ['ready', 'Ready for Pickup'],
  ['shipped', 'Order Shipped'], ['out_for_delivery', 'Out for Delivery'],
  ['delivered', 'Order Delivered'], ['cancelled', 'Order Cancelled'],
] as const)('describes %s status without promising notifications or real-time tracking', async (status, heading) => {
  vi.mocked(orderApi.getOrder).mockResolvedValue({ success: true, data: { ...order, status }, error: null });
  await act(async () => { render(<Suspense fallback={null}><OrderPage params={Promise.resolve({ shop: 'main', orderId: order.id })} /></Suspense>); });
  expect(await screen.findByRole('heading', { name: heading })).toBeTruthy();
  expect(document.body.textContent).not.toMatch(/notify|notification|real-time|taxes/i);
});

const openOrder = async () => {
  await act(async () => { render(<Suspense fallback={null}><OrderPage params={Promise.resolve({ shop: 'main', orderId: order.id })} /></Suspense>); });
};
const answer = (status: Order['status']) => ({ success: true as const, data: { ...order, status }, error: null });

it('shows a new status by itself while the order can still change', async () => {
  vi.useFakeTimers();
  vi.mocked(orderApi.getOrder).mockReset();
  try {
    vi.mocked(orderApi.getOrder).mockResolvedValueOnce(answer('pending')).mockResolvedValue(answer('confirmed'));
    await openOrder();
    expect(screen.getByRole('heading', { name: 'Order Placed' })).toBeTruthy();

    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });

    expect(screen.getByRole('heading', { name: 'Order Confirmed' })).toBeTruthy();
    expect(orderApi.getOrder).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
    vi.resetAllMocks();
  }
});

it('keeps the order on the screen when a later read fails', async () => {
  vi.useFakeTimers();
  vi.mocked(orderApi.getOrder).mockReset();
  try {
    vi.mocked(orderApi.getOrder).mockResolvedValueOnce(answer('ready'))
      .mockResolvedValueOnce({ success: false, data: null, error: { code: 'NETWORK', message: 'offline' } } as never)
      .mockRejectedValueOnce(new Error('offline'));
    await openOrder();

    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });

    expect(screen.getByRole('heading', { name: 'Ready for Pickup' })).toBeTruthy();
    expect(orderApi.getOrder).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
    vi.resetAllMocks();
  }
});

it('stops asking when the order has ended', async () => {
  vi.useFakeTimers();
  vi.mocked(orderApi.getOrder).mockReset();
  try {
    vi.mocked(orderApi.getOrder).mockResolvedValue(answer('delivered'));
    await openOrder();
    expect(screen.getByRole('heading', { name: 'Order Delivered' })).toBeTruthy();

    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });

    expect(orderApi.getOrder).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
    vi.resetAllMocks();
  }
});

