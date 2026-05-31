import { Suspense } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import OrdersPage from './page';
import { orderApi } from '@/lib/api';
import { useAuthStore } from '@/store';
import type { Order, User } from '@/types';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));

vi.mock('@/lib/api', () => ({
  orderApi: {
    getOrders: vi.fn(),
  },
}));

const user: User = {
  id: '10000000-0000-0000-0000-000000000001',
  firebase_uid: 'firebase-user-1',
  email: 'customer@example.com',
  name: 'Customer',
  role: 'customer',
  preferred_language: 'en',
  created_at: '2026-05-31T00:00:00Z',
  updated_at: '2026-05-31T00:00:00Z',
};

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
  items: [
    {
      id: 'item-1',
      product_id: 'product-1',
      product_name: 'Widget',
      quantity: 1,
      price: 2000,
      total: 2000,
    },
  ],
  shop: { slug: 'main', name: 'Main Shop' },
  created_at: '2026-05-31T00:00:00Z',
};

describe('shop order history', () => {
  afterEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: null,
      firebaseUser: null,
      adminShops: [],
      isAuthenticated: false,
      isLoading: true,
      error: null,
    });
  });

  it('retries failed order loads without reloading the browser', async () => {
    useAuthStore.setState({
      user,
      firebaseUser: { uid: user.firebase_uid } as never,
      adminShops: [],
      isAuthenticated: true,
      isLoading: false,
      error: null,
    });

    vi.mocked(orderApi.getOrders)
      .mockResolvedValueOnce({
        success: false,
        data: null,
        error: { code: 'DB_ERROR', message: 'Failed to load orders' },
      })
      .mockResolvedValueOnce({
        success: true,
        data: [order],
        error: null,
      });

    await act(async () => {
      render(
        <Suspense fallback={null}>
          <OrdersPage params={Promise.resolve({ shop: 'main' })} />
        </Suspense>
      );
    });

    expect(await screen.findByRole('heading', { name: 'Failed to load orders' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));

    expect(await screen.findByText('Order #000007')).toBeTruthy();
    expect(orderApi.getOrders).toHaveBeenCalledTimes(2);
  });
});
