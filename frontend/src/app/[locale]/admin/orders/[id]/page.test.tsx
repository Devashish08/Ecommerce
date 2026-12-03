import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AdminOrderDetailPage from './page';
import { adminApi } from '@/lib/api';
import type { Order } from '@/types';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'order-1' }),
  useRouter: () => router,
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/api', () => ({ adminApi: {
  getOrder: vi.fn(), markOrderPaid: vi.fn(), updateOrderStatus: vi.fn(),
} }));

const order: Order = {
  id: 'order-1', order_number: '000001', status: 'pending', subtotal: 1000,
  discount: 0, delivery_charge: 0, total: 1000, payment_method: 'cod',
  payment_status: 'pending', delivery_method: 'delivery',
  customer_name: 'Order Contact', customer_phone: '9876543210',
  customer_email: 'contact@example.test',
  shipping_address: {
    name: 'Delivery Recipient', phone: '9876543211', address_line1: 'Main Road',
    city: 'Pune', state: 'Maharashtra', pincode: '411001',
  },
  items: [], created_at: '2026-09-01T20:00:00Z',
};
const router = { push: vi.fn() };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('keeps order contact separate from the shipping recipient', async () => {
  vi.mocked(adminApi.getOrder).mockResolvedValue({ success: true, data: order, error: null });
  render(<AdminOrderDetailPage />);
  expect(await screen.findByText('Order Contact')).toBeTruthy();
  expect(screen.getByText('9876543210')).toBeTruthy();
  expect(screen.getByText('contact@example.test')).toBeTruthy();
  expect(screen.getByText('Delivery Recipient')).toBeTruthy();
  expect(screen.getByText('Phone: 9876543211')).toBeTruthy();
});

it('shows the order timestamp in IST on screen and in the print content', async () => {
  vi.mocked(adminApi.getOrder).mockResolvedValue({ success: true, data: order, error: null });
  render(<AdminOrderDetailPage />);
  expect(await screen.findByText('Created on 02 Sep 2026, 01:30 AM IST')).toBeTruthy();
  expect(screen.getByText('Date: 02 Sep 2026, 01:30 AM IST')).toBeTruthy();
  expect(screen.getByText('01:30 AM IST')).toBeTruthy();
});
