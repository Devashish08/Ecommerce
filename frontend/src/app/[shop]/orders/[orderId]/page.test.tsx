import { Suspense } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import OrderPage from './page';
import { orderApi } from '@/lib/api';
import type { Order } from '@/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/store', () => ({ useAuthStore: () => ({ isLoading: false }) }));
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
