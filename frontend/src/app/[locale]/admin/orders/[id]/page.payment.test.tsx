import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AdminOrderDetailPage from './page';
import { adminApi } from '@/lib/api';
import type { Order } from '@/types';

const router = { push: vi.fn() };
vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'order-1' }), useRouter: () => router }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/api', () => ({ adminApi: { getOrder: vi.fn(), markOrderPaid: vi.fn(), updateOrderStatus: vi.fn() } }));

const order: Order = {
  id: 'order-1', order_number: '000001', status: 'pending', subtotal: 1000,
  discount: 0, delivery_charge: 0, total: 1000, payment_method: 'upi',
  payment_status: 'pending', delivery_method: 'pickup', cancel_reason: null,
  customer_name: 'Order Contact', items: [], created_at: '2026-09-01T20:00:00Z',
};
const show = async (overrides: Partial<Order>) => {
  vi.mocked(adminApi.getOrder).mockResolvedValue({ success: true, data: { ...order, ...overrides }, error: null });
  render(<AdminOrderDetailPage />);
  await screen.findByText('Order Contact');
};

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it.each([
  ['upi', 'Pay by UPI'], ['cod', 'Cash on Delivery'], ['pay_at_store', 'Pay at Store'],
] as const)('names the %s payment method of the order', async (method, text) => {
  await show({ payment_method: method });
  const payment = screen.getByText('Payment Method').parentElement!;
  expect(within(payment).getByText(text)).toBeTruthy();
});

it.each([
  ['customer', 'Cancelled by the customer.'],
  ['shop', 'Cancelled by the shop.'],
  ['expired', 'Cancelled automatically: the shop did not confirm it within 24 hours.'],
] as const)('shows who cancelled the order (%s)', async (reason, text) => {
  await show({ status: 'cancelled', cancel_reason: reason });
  expect(screen.getByText(text)).toBeTruthy();
});

it('shows no reason line without a reason or for an order that is not cancelled', async () => {
  await show({ status: 'cancelled', cancel_reason: null });
  expect(screen.queryByText(/^Cancelled (by|automatically)/)).toBeNull();
  cleanup();
  await show({ status: 'pending', cancel_reason: 'shop' });
  expect(screen.queryByText(/^Cancelled (by|automatically)/)).toBeNull();
});

it('shows the shop as the canceller after the admin cancels the order on this page', async () => {
  vi.mocked(adminApi.updateOrderStatus).mockResolvedValue({ success: true, data: null, error: null });
  await show({});
  fireEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
  const dialog = screen.getByRole('dialog', { name: 'Cancel this order?' });
  await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel order' })); });
  expect(await screen.findByText('Cancelled by the shop.')).toBeTruthy();
});
