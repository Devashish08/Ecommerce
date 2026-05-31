import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import OrdersPage from './page';
import { orderApi } from '@/lib/api';
import type { Order } from '@/types';

vi.mock('@/lib/api', () => ({
  orderApi: {
    getOrders: vi.fn(),
  },
}));

const order: Order = {
  id: '40000000-0000-0000-0000-000000000001',
  order_number: '000007',
  status: 'pending',
  subtotal: 2000,
  discount: 0,
  delivery_charge: 0,
  total: 2000,
  payment_method: 'cod',
  payment_status: 'pending',
  delivery_method: 'pickup',
  items: [{ id: 'item-1', product_id: 'product-1', product_name: 'Widget', quantity: 1, price: 2000, total: 2000 }],
  shop: { slug: 'main', name: 'Main Shop' },
  created_at: '2026-05-31T00:00:00Z',
};

describe('account order history', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('links logged-in order history rows to the shop-scoped order detail route', async () => {
    vi.mocked(orderApi.getOrders).mockResolvedValue({
      success: true,
      data: [order],
      error: null,
    });

    const { container } = render(<OrdersPage />);

    expect(await screen.findByText('Order #000007')).toBeTruthy();
    await waitFor(() => {
      expect(orderApi.getOrders).toHaveBeenCalled();
    });
    expect(container.querySelector('a[href="/main/orders/40000000-0000-0000-0000-000000000001"]')).toBeTruthy();
  });
});
