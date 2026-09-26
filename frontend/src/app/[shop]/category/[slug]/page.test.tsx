import { act, render, screen, waitFor } from '@testing-library/react';
import { Suspense } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CategoryPage from './page';
import { shopApi } from '@/lib/api';
import { useShopStore } from '@/store';
import type { Category, Shop } from '@/types';

vi.mock('@/lib/api', () => ({
  shopApi: {
    getProducts: vi.fn(),
  },
}));

const shop: Shop = {
  id: 'shop-1',
  name: 'Main Shop',
  slug: 'main',
  is_active: true,
  settings: {},
};

const category: Category = {
  id: 'cat-1',
  name: 'Tea & Snacks',
  slug: 'tea-snacks',
  sort_order: 1,
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

describe('category storefront page', () => {
  afterEach(() => {
    useShopStore.setState({
      currentShop: null,
      categories: [],
      isLoading: false,
      error: null,
    });
    vi.clearAllMocks();
  });

  it('renders the current category name and filters products by category slug', async () => {
    vi.mocked(shopApi.getProducts).mockResolvedValue({
      success: true,
      data: {
        items: [],
        pagination: { page: 1, limit: 20, total: 0, total_pages: 0 },
      },
      error: null,
    });
    useShopStore.setState({ currentShop: shop, categories: [category] });

    await act(async () => {
      render(
        <Suspense fallback={null}>
          <CategoryPage
            params={Promise.resolve({ shop: 'main', slug: 'tea-snacks' })}
          />
        </Suspense>
      );
    });

    expect(await screen.findByRole('heading', { name: 'Tea & Snacks' })).toBeTruthy();

    await waitFor(() => {
      expect(shopApi.getProducts).toHaveBeenCalledWith('main', expect.any(URLSearchParams));
    });
    const params = vi.mocked(shopApi.getProducts).mock.calls[0][1];
    expect(params?.get('category')).toBe('tea-snacks');
  });

  it('shows a retryable error when category products fail to load', async () => {
    vi.mocked(shopApi.getProducts).mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'SERVER_ERROR', message: 'Category unavailable' },
    });
    useShopStore.setState({ currentShop: shop, categories: [category] });

    await act(async () => {
      render(
        <Suspense fallback={null}>
          <CategoryPage
            params={Promise.resolve({ shop: 'main', slug: 'tea-snacks' })}
          />
        </Suspense>
      );
    });

    expect(await screen.findByText('Unable to load products')).toBeTruthy();
    expect(screen.getByText('Category unavailable')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeTruthy();
  });
});
