import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
  customer_name: 'Order Contact', customer_phone: '9876543210', items: [], created_at: '2026-09-01T20:00:00Z',
};
const show = async (overrides: Partial<Order>) => {
  vi.mocked(adminApi.getOrder).mockResolvedValue({ success: true, data: { ...order, ...overrides }, error: null });
  render(<AdminOrderDetailPage />);
  await screen.findByText('Order Contact');
};

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('order detail actions', () => {
  it('shows the customer phone as a call link', async () => {
    await show({});
    expect(screen.getByRole('link', { name: 'Call 9876543210' }).getAttribute('href')).toBe('tel:9876543210');
  });

  it('offers Mark as Paid for an open order that is not paid', async () => {
    await show({});
    expect(screen.getByRole('button', { name: 'Mark as Paid' })).toBeTruthy();
  });

  it.each(['cancelled', 'not_collected'] as const)('does not offer Mark as Paid for a %s order', async (status) => {
    await show({ status });
    expect(screen.queryByRole('button', { name: 'Mark as Paid' })).toBeNull();
  });

  it('does not offer Mark as Paid for an order that is already paid', async () => {
    await show({ payment_status: 'paid' });
    expect(screen.queryByRole('button', { name: 'Mark as Paid' })).toBeNull();
  });

  it('offers not collected for a ready order that is not paid', async () => {
    await show({ status: 'ready' });
    expect(screen.getByRole('button', { name: 'Mark not collected' })).toBeTruthy();
  });

  it('does not offer not collected for a ready order that is paid', async () => {
    await show({ status: 'ready', payment_status: 'paid' });
    expect(screen.queryByRole('button', { name: 'Mark not collected' })).toBeNull();
  });
});
