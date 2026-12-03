import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CheckoutPage from './page';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    use: () => ({ shop: 'green-grocery' }),
  };
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    back: vi.fn(),
    push: vi.fn(),
  }),
}));

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock('@/store', () => ({
  useCartItems: () => [{
    id: 'cart-item-1',
    quantity: 1,
    line_total: 6000,
    product: {
      id: 'product-1',
      name: 'Tomatoes',
      slug: 'tomatoes',
      price: 6000,
      images: [],
      stock: 10,
    },
  }],
  useCartSubtotal: () => 6000,
  useCartStore: () => ({
    clearCart: vi.fn(),
  }),
  useAuthStore: () => ({
    isAuthenticated: false,
    isLoading: false,
  }),
  useShopStore: () => ({
    currentShop: {
      id: 'shop-1',
      slug: 'green-grocery',
      settings: {
        pickup_enabled: true,
        delivery_enabled: true,
        delivery_charge: 500,
      },
    },
  }),
}));

vi.mock('@/lib/api', () => ({
  orderApi: {
    createOrder: vi.fn(),
  },
  userApi: {
    getAddresses: vi.fn(),
  },
}));

describe('checkout auth state', () => {
  it('opens the guest form with a sign-in link after unauthenticated refresh state resolves', async () => {
    render(
      <CheckoutPage params={Promise.resolve({ shop: 'green-grocery' })} />
    );

    expect(await screen.findByText('Your Details')).toBeTruthy();
    expect(document.getElementById('guestName')).toBeTruthy();
    expect(document.getElementById('guestPhone')).toBeTruthy();
    expect(screen.getByRole('link', { name: /sign in/i }).getAttribute('href')).toBe('/auth/login?redirect=/green-grocery/checkout');
    expect(screen.queryByText('Sign in to continue')).toBeNull();
  });
});
