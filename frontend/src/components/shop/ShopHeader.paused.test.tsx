import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShopHeader } from './ShopHeader';
import { useAuthStore, useShopStore } from '@/store';
import type { Shop } from '@/types';

let pathname = '/green-grocery';
vi.mock('next/navigation', () => ({
  useParams: () => ({ shop: 'green-grocery' }),
  usePathname: () => pathname,
  useRouter: () => ({ push: vi.fn() }),
}));

const shop: Shop = { id: 'shop-1', name: 'Green Grocery', slug: 'green-grocery', settings: {}, is_active: true };
const setShop = (settings: Shop['settings']) => useShopStore.setState({ currentShop: { ...shop, settings }, categories: [] });

describe('ShopHeader pause strip', () => {
  afterEach(() => {
    cleanup();
    pathname = '/green-grocery';
    useShopStore.setState({ currentShop: null, categories: [], isLoading: false, error: null });
    useAuthStore.setState({ user: null, firebaseUser: null, adminShops: [], isAuthenticated: false, isLoading: false, error: null });
  });

  it('shows the shop message under the header while orders are paused', () => {
    setShop({ orders_paused: true, orders_paused_message: 'Back on Monday' });
    render(<ShopHeader />);
    const strip = screen.getByRole('status');
    expect(strip.textContent).toContain('Orders are paused');
    expect(strip.textContent).toContain('Back on Monday');
  });

  it('shows a default text when the shop gave no message', () => {
    setShop({ orders_paused: true });
    render(<ShopHeader />);
    expect(screen.getByRole('status').textContent).toContain('This shop is not taking orders right now.');
  });

  it('shows nothing when orders are open', () => {
    setShop({ orders_paused: false, orders_paused_message: 'Old text' });
    render(<ShopHeader />);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByText('Old text')).toBeNull();
  });

  it('leaves the checkout page to its own notice next to the order button', () => {
    pathname = '/green-grocery/checkout';
    setShop({ orders_paused: true });
    render(<ShopHeader />);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
