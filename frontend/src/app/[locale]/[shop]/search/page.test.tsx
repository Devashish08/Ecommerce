import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SearchPage from './page';
import { shopApi } from '@/lib/api';
import { useShopStore } from '@/store';
import type { Product } from '@/types';

let query = 'tea';
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams({ q: query }) }));
vi.mock('@/lib/api', () => ({ shopApi: { getProducts: vi.fn(), searchProducts: vi.fn() } }));
vi.mock('@/components/shop/ProductCard', () => ({ ProductCard: ({ product }: { product: Product }) => <div>{product.name}</div> }));

const product = (id: number): Product => ({
  id: `product-${id}`, name: `Product ${id}`, slug: `product-${id}`, price: 10000,
  images: [], stock: 10, low_stock_threshold: 5, is_active: true,
  hide_when_out_of_stock: false, attributes: {}, created_at: '', updated_at: '',
});
const response = (page: number, id: number) => ({
  success: true, data: { items: [product(id)], pagination: { page, limit: 20, total: 21, total_pages: 2 } }, error: null,
});
const params = Promise.resolve({ shop: 'main' });
async function renderSearch() {
  useShopStore.setState({ currentShop: { id: 'shop-1', slug: 'main', name: 'Main Shop', settings: {}, is_active: true } });
  let view!: ReturnType<typeof render>;
  await act(async () => { view = render(<Suspense fallback={null}><SearchPage params={params} /></Suspense>); });
  return view;
}

describe('search results', () => {
  afterEach(() => { cleanup(); useShopStore.setState({ currentShop: null }); vi.resetAllMocks(); query = 'tea'; });

  it('loads subsequent search pages and keeps the search term on every request', async () => {
    vi.mocked(shopApi.getProducts).mockResolvedValueOnce(response(1, 1)).mockResolvedValueOnce(response(2, 2));
    // The old search helper drops pagination; supply its existing shape on the baseline.
    vi.mocked(shopApi.searchProducts).mockResolvedValue({ success: true, data: [product(1)], error: null });
    await renderSearch();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Load More' })); });
    expect(screen.getByText('Product 1')).toBeTruthy();
    expect(screen.getByText('Product 2')).toBeTruthy();
    expect(vi.mocked(shopApi.getProducts).mock.calls.map(([slug, params]) => [slug, params?.get('q'), params?.get('page')]))
      .toEqual([['main', 'tea', '1'], ['main', 'tea', '2']]);
    expect(screen.queryByRole('button', { name: 'Load More' })).toBeNull();
  });

  it('starts a changed query at page one and ignores an older page response', async () => {
    let resolve!: (value: ReturnType<typeof response>) => void;
    vi.mocked(shopApi.getProducts).mockResolvedValueOnce(response(1, 1))
      .mockReturnValueOnce(new Promise((done) => { resolve = done; })).mockResolvedValueOnce(response(1, 3));
    vi.mocked(shopApi.searchProducts).mockResolvedValue({ success: true, data: [product(1)], error: null });
    const view = await renderSearch();
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }));
    query = 'rice';
    await act(async () => { view.rerender(<Suspense fallback={null}><SearchPage params={params} /></Suspense>); });
    await act(async () => { resolve(response(2, 2)); });
    expect(screen.getByText('Product 3')).toBeTruthy();
    expect(screen.queryByText('Product 1')).toBeNull();
    expect(screen.queryByText('Product 2')).toBeNull();
    const request = vi.mocked(shopApi.getProducts).mock.calls[2][1];
    expect(request?.get('q')).toBe('rice');
    expect(request?.get('page')).toBe('1');
    expect((screen.getByRole('searchbox', { name: 'Search products' }) as HTMLInputElement).value).toBe('rice');
  });

  it('does not request products for an empty query', async () => {
    query = '   ';
    await renderSearch();
    expect(screen.getByText('Search for a product to begin.')).toBeTruthy();
    expect(shopApi.getProducts).not.toHaveBeenCalled();
    expect(shopApi.searchProducts).not.toHaveBeenCalled();
  });

  it('retries a rejected first request with the current query', async () => {
    vi.mocked(shopApi.getProducts).mockRejectedValueOnce(new Error('Network unavailable'))
      .mockResolvedValueOnce(response(1, 1));
    await renderSearch();
    expect(screen.getByText('Unable to search products')).toBeTruthy();
    expect(screen.getByText('Failed to load products')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try Again' })); });
    expect(screen.getByText('Product 1')).toBeTruthy();
    expect(vi.mocked(shopApi.getProducts).mock.calls.map(([, params]) => [params?.get('q'), params?.get('page')]))
      .toEqual([['tea', '1'], ['tea', '1']]);
  });
});
