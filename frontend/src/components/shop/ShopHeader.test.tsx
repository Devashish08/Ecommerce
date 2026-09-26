import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShopHeader } from './ShopHeader';
import { useAuthStore, useShopStore } from '@/store';
import type { Shop } from '@/types';

vi.mock('next/navigation', () => ({
  useParams: () => ({ shop: 'green-grocery' }),
  usePathname: () => '/green-grocery/product/apples',
  useRouter: () => ({
    push: vi.fn(),
  }),
}));

const shop: Shop = {
  id: '10000000-0000-0000-0000-000000000001',
  name: 'Green Grocery',
  slug: 'green-grocery',
  settings: {},
  is_active: true,
};

describe('ShopHeader', () => {
  afterEach(() => {
    useShopStore.setState({
      currentShop: null,
      categories: [],
      isLoading: false,
      error: null,
    });
    useAuthStore.setState({
      user: null,
      firebaseUser: null,
      adminShops: [],
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });
  });

  it('preserves the current storefront path when linking unauthenticated users to login', () => {
    useShopStore.setState({ currentShop: shop, categories: [] });
    useAuthStore.setState({ isAuthenticated: false, isLoading: false });

    render(<ShopHeader />);

    expect(screen.getByRole('link', { name: 'Login' }).getAttribute('href')).toBe(
      '/auth/login?redirect=%2Fgreen-grocery%2Fproduct%2Fapples'
    );
  });

  it('uses the route slug before loading and names icon controls without nested buttons', () => {
    useShopStore.setState({ currentShop: null, categories: [] });
    useAuthStore.setState({ isAuthenticated: true });
    const { container } = render(<ShopHeader />);
    expect(screen.getByRole('link', { name: 'Cart' }).getAttribute('href')).toBe('/green-grocery/cart');
    expect(screen.getByRole('link', { name: 'My account' }).getAttribute('href')).toBe('/account');
    expect(screen.getByRole('button', { name: 'Open shop menu' })).toBeTruthy();
    expect(screen.getByRole('searchbox', { name: 'Search products' })).toBeTruthy();
    expect(container.querySelector('a button')).toBeNull();
  });
});
