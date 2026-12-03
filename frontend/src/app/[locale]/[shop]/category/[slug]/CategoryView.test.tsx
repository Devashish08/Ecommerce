import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Suspense } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CategoryView as CategoryPage } from './CategoryView';
import { shopApi } from '@/lib/api';
import { useShopStore } from '@/store';
import type { Category, Shop, Product } from '@/types';

vi.mock('@/components/shop/ProductCard', () => ({ ProductCard: ({ product }: { product: Product }) => <div>{product.name}</div> }));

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

const product = (id: number): Product => ({
  id: `product-${id}`, name: `Product ${id}`, slug: `product-${id}`, price: 10000,
  images: [], stock: 10, low_stock_threshold: 5, is_active: true,
  hide_when_out_of_stock: false, attributes: {}, created_at: '', updated_at: '',
});
const pageResponse = (page = 1, items = [product(1)], totalPages = 2) => ({
  success: true, data: { items, pagination: { page, limit: 20, total: 21, total_pages: totalPages } }, error: null,
});
async function renderCategory(slug = 'tea-snacks') {
  useShopStore.setState({ currentShop: shop, categories: [category] });
  await act(async () => { render(<Suspense fallback={null}><CategoryPage params={Promise.resolve({ shop: 'main', slug })} /></Suspense>); });
}
async function debouncePrices() {
  await act(async () => { await vi.advanceTimersByTimeAsync(400); });
}

describe('category storefront page', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    useShopStore.setState({
      currentShop: null,
      categories: [],
      isLoading: false,
      error: null,
    });
    vi.clearAllMocks();
  });

  it('appends page two, disables repeat clicks, and keeps earlier products', async () => {
    let resolve!: (response: ReturnType<typeof pageResponse>) => void;
    vi.mocked(shopApi.getProducts).mockResolvedValueOnce(pageResponse(1, Array.from({ length: 20 }, (_, i) => product(i + 1))))
      .mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    await renderCategory();
    const button = screen.getByRole('button', { name: 'Load More' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(shopApi.getProducts).toHaveBeenCalledTimes(2);
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(vi.mocked(shopApi.getProducts).mock.calls[1][1]?.get('page')).toBe('2');
    await act(async () => { resolve(pageResponse(2, [product(20), product(21)])); });
    expect(screen.getByText('Product 1')).toBeTruthy();
    expect(screen.getAllByText('Product 20')).toHaveLength(1);
    expect(screen.getByText('Product 21')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Load More' })).toBeNull();
  });

  it('keeps the current list on a page-two failure and retries that page', async () => {
    vi.mocked(shopApi.getProducts).mockResolvedValueOnce(pageResponse())
      .mockResolvedValueOnce({ success: false, data: null, error: { code: 'DB_ERROR', message: 'Page unavailable' } })
      .mockResolvedValueOnce(pageResponse(2, [product(2)]));
    await renderCategory();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Load More' })); });
    expect(screen.getByText('Product 1')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Page unavailable');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try Again' })); });
    expect(screen.getByText('Product 2')).toBeTruthy();
    expect(vi.mocked(shopApi.getProducts).mock.calls.slice(1).map(([, params]) => params?.get('page'))).toEqual(['2', '2']);
  });

  it('debounces rupee inputs and sends paise, including decimal prices', async () => {
    vi.mocked(shopApi.getProducts).mockResolvedValue(pageResponse());
    await renderCategory();
    vi.useFakeTimers();
    fireEvent.change(screen.getByPlaceholderText('Min'), { target: { value: '99.5' } });
    fireEvent.change(screen.getByPlaceholderText('Max'), { target: { value: '5' } });
    fireEvent.change(screen.getByPlaceholderText('Max'), { target: { value: '500' } });
    expect(shopApi.getProducts).toHaveBeenCalledTimes(1);
    await debouncePrices();
    expect(shopApi.getProducts).toHaveBeenCalledTimes(2);
    const params = vi.mocked(shopApi.getProducts).mock.calls[1][1];
    expect(params?.get('min_price')).toBe('9950');
    expect(params?.get('max_price')).toBe('50000');
    expect(params?.get('page')).toBe('1');
    expect(screen.getByRole('spinbutton', { name: 'Minimum price in rupees' })).toBeTruthy();
  });

  it('keeps zero as a valid price filter', async () => {
    vi.mocked(shopApi.getProducts).mockResolvedValue(pageResponse());
    await renderCategory();
    vi.useFakeTimers();
    fireEvent.change(screen.getByPlaceholderText('Max'), { target: { value: '0' } });
    await debouncePrices();
    expect(vi.mocked(shopApi.getProducts).mock.calls[1][1]?.get('max_price')).toBe('0');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('rejects a negative price smaller than one paisa', async () => {
    vi.mocked(shopApi.getProducts).mockResolvedValue(pageResponse());
    await renderCategory();
    vi.useFakeTimers();
    fireEvent.change(screen.getByPlaceholderText('Min'), { target: { value: '-0.001' } });
    await debouncePrices();
    expect(screen.getByRole('alert').textContent).toContain('non-negative');
    expect(shopApi.getProducts).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid ranges without requesting them and resets filters immediately', async () => {
    vi.mocked(shopApi.getProducts).mockResolvedValue(pageResponse());
    await renderCategory('all');
    vi.useFakeTimers();
    fireEvent.change(screen.getByPlaceholderText('Min'), { target: { value: '-1' } });
    await debouncePrices();
    expect(screen.getByRole('alert').textContent).toContain('non-negative');
    expect(shopApi.getProducts).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByPlaceholderText('Min'), { target: { value: '100' } });
    fireEvent.change(screen.getByPlaceholderText('Max'), { target: { value: '50' } });
    await debouncePrices();
    expect(screen.getByRole('alert').textContent).toContain('Minimum');
    expect(shopApi.getProducts).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByPlaceholderText('Max'), { target: { value: '500' } });
    await debouncePrices();
    expect(shopApi.getProducts).toHaveBeenCalledTimes(2);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reset Filters' })); });
    expect(shopApi.getProducts).toHaveBeenCalledTimes(3);
    const params = vi.mocked(shopApi.getProducts).mock.calls[2][1];
    expect(params?.get('min_price')).toBeNull();
    expect(params?.get('max_price')).toBeNull();
    expect(params?.get('category')).toBeNull();
  });

  it('resets paging on a stock-filter change and ignores the previous page response', async () => {
    let resolve!: (response: ReturnType<typeof pageResponse>) => void;
    vi.mocked(shopApi.getProducts).mockResolvedValueOnce(pageResponse())
      .mockReturnValueOnce(new Promise((done) => { resolve = done; }))
      .mockResolvedValueOnce(pageResponse(1, [product(3)], 1));
    await renderCategory();
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }));
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: 'In Stock Only' })); });
    expect(await screen.findByText('Product 3')).toBeTruthy();
    const params = vi.mocked(shopApi.getProducts).mock.calls[2][1];
    expect(params?.get('page')).toBe('1');
    expect(params?.get('in_stock')).toBe('true');
    await act(async () => { resolve(pageResponse(2, [product(2)])); });
    expect(screen.queryByText('Product 1')).toBeNull();
    expect(screen.queryByText('Product 2')).toBeNull();
    expect(screen.getByText('Product 3')).toBeTruthy();
  });

  it('replaces loaded pages when the sort order changes', async () => {
    // jsdom has no layout/scrolling; Radix scrolls the focused option into view.
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
    vi.mocked(shopApi.getProducts).mockResolvedValueOnce(pageResponse())
      .mockResolvedValueOnce(pageResponse(2, [product(2)]))
      .mockResolvedValueOnce(pageResponse(1, [product(3)], 1));
    await renderCategory();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Load More' })); });
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    await act(async () => { fireEvent.keyDown(screen.getByRole('option', { name: 'Price: Low to High' }), { key: 'Enter' }); });
    expect(screen.getByText('Product 3')).toBeTruthy();
    expect(screen.queryByText('Product 1')).toBeNull();
    expect(screen.queryByText('Product 2')).toBeNull();
    const params = vi.mocked(shopApi.getProducts).mock.calls[2][1];
    expect(params?.get('page')).toBe('1');
    expect(params?.get('sort')).toBe('price_asc');
  });

  it('starts with the list from the server and asks the API only for what the customer does next', async () => {
    const serverPage = pageResponse(1, Array.from({ length: 20 }, (_, i) => product(i + 1))).data;
    vi.mocked(shopApi.getProducts).mockResolvedValue(pageResponse(2, [product(21)]));
    useShopStore.setState({ currentShop: shop, categories: [category] });
    await act(async () => {
      render(
        <Suspense fallback={null}>
          <CategoryPage params={Promise.resolve({ shop: 'main', slug: 'tea-snacks' })} initialProducts={serverPage} />
        </Suspense>
      );
    });

    expect(screen.getByText('Product 1')).toBeTruthy();
    expect(screen.getByText('21 products found')).toBeTruthy();
    expect(shopApi.getProducts).not.toHaveBeenCalled();

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Load More' })); });
    const next = vi.mocked(shopApi.getProducts).mock.calls[0][1];
    expect(next?.get('page')).toBe('2');
    expect(next?.get('category')).toBe('tea-snacks');
    expect(screen.getByText('Product 1')).toBeTruthy();
    expect(screen.getByText('Product 21')).toBeTruthy();
  });

  it('counts one product in the singular', async () => {
    useShopStore.setState({ currentShop: shop, categories: [category] });
    const one = { items: [product(1)], pagination: { page: 1, limit: 20, total: 1, total_pages: 1 } };
    await act(async () => {
      render(
        <Suspense fallback={null}>
          <CategoryPage params={Promise.resolve({ shop: 'main', slug: 'tea-snacks' })} initialProducts={one} />
        </Suspense>
      );
    });

    expect(screen.getByText('1 product found')).toBeTruthy();
  });

  it('does not show the server list for a filter that the server did not apply', async () => {
    const serverPage = pageResponse(1, [product(1)], 1).data;
    vi.mocked(shopApi.getProducts).mockResolvedValue(pageResponse(1, [product(7)], 1));
    useShopStore.setState({ currentShop: shop, categories: [category] });
    await act(async () => {
      render(
        <Suspense fallback={null}>
          <CategoryPage params={Promise.resolve({ shop: 'main', slug: 'tea-snacks' })} initialProducts={serverPage} />
        </Suspense>
      );
    });
    expect(shopApi.getProducts).not.toHaveBeenCalled();

    await act(async () => { fireEvent.click(screen.getAllByRole('checkbox', { name: 'In Stock Only' })[0]); });

    expect(vi.mocked(shopApi.getProducts).mock.calls[0][1]?.get('in_stock')).toBe('true');
    expect(await screen.findByText('Product 7')).toBeTruthy();
    expect(screen.queryByText('Product 1')).toBeNull();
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
    vi.mocked(shopApi.getProducts).mockResolvedValueOnce({
      success: false,
      data: null,
      error: { code: 'SERVER_ERROR', message: 'Category unavailable' },
    }).mockResolvedValueOnce(pageResponse(1, [product(1)], 1));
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
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByText('Product 1')).toBeTruthy();
    expect(shopApi.getProducts).toHaveBeenCalledTimes(2);
  });
});
