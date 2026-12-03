import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShopHomeView as ShopHomePage } from './ShopHomeView';
import { shopApi } from '@/lib/api';
import { useShopStore } from '@/store';
import type { Product, Shop } from '@/types';

vi.mock('@/components/shop/ProductCard', () => ({ ProductCard: ({ product }: { product: Product }) => <div>{product.name}</div> }));

vi.mock('@/lib/api', () => ({
  shopApi: {
    getProducts: vi.fn(),
  },
}));

const pickupOnlyShop: Shop = {
  id: 'shop-1',
  name: 'Main Shop',
  slug: 'main',
  city: 'Bengaluru',
  address: 'Warehouse Road',
  pincode: '560001',
  whatsapp_number: '919876543210',
  is_active: true,
  settings: {
    pickup_enabled: true,
    delivery_enabled: false,
    pickup_hours: '10 AM - 6 PM',
    short_description: 'Pickup only today',
  },
};

describe('shop homepage', () => {
  afterEach(() => {
    cleanup();
    useShopStore.setState({
      currentShop: null,
      categories: [],
      isLoading: false,
      error: null,
    });
    vi.clearAllMocks();
  });

  it('reflects pickup and delivery settings from the current shop', async () => {
    vi.mocked(shopApi.getProducts).mockResolvedValue({
      success: true,
      data: {
        items: [],
        pagination: { total: 0, page: 1, limit: 12, total_pages: 0 },
      },
      error: null,
    });
    useShopStore.setState({ currentShop: pickupOnlyShop, categories: [] });

    render(<ShopHomePage />);

    await waitFor(() => {
      expect(shopApi.getProducts).toHaveBeenCalledWith('main', expect.any(URLSearchParams));
    });

    expect(screen.getByRole('heading', { name: 'Main Shop' })).toBeTruthy();
    expect(screen.getByText('Pickup only today')).toBeTruthy();
    expect(screen.getAllByText('Store Pickup').length).toBeGreaterThan(0);
    expect(screen.queryByText('Delivery Available')).toBeNull();
    expect(screen.queryByText('Local Delivery')).toBeNull();
    expect(screen.getByText('10 AM - 6 PM')).toBeTruthy();
  });

  it('shows a retryable error when featured products fail to load', async () => {
    vi.mocked(shopApi.getProducts).mockResolvedValueOnce({
      success: false,
      data: null,
      error: { code: 'SERVER_ERROR', message: 'Catalog unavailable' },
    }).mockResolvedValueOnce({
      success: true,
      data: {
        items: [{ id: 'product-1', name: 'Tea', slug: 'tea', price: 10000, images: [], stock: 10,
          low_stock_threshold: 5, is_active: true, hide_when_out_of_stock: false, attributes: {}, created_at: '', updated_at: '' }],
        pagination: { page: 1, limit: 12, total: 1, total_pages: 1 },
      },
      error: null,
    });
    useShopStore.setState({ currentShop: pickupOnlyShop, categories: [] });

    render(<ShopHomePage />);

    expect(await screen.findByText('Unable to load products')).toBeTruthy();
    expect(screen.getByText('Catalog unavailable')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByText('Tea')).toBeTruthy();
    expect(screen.queryByText('Catalog unavailable')).toBeNull();
    expect(shopApi.getProducts).toHaveBeenCalledTimes(2);
  });

  it('shows delivery availability when the shop enables delivery only', async () => {
    vi.mocked(shopApi.getProducts).mockResolvedValue({
      success: true, data: { items: [], pagination: { page: 1, limit: 12, total: 0, total_pages: 0 } }, error: null,
    });
    useShopStore.setState({ currentShop: { ...pickupOnlyShop, settings: { pickup_enabled: false, delivery_enabled: true } }, categories: [] });
    render(<ShopHomePage />);
    expect(await screen.findByText('No products')).toBeTruthy();
    expect(screen.getByText('Delivery Available')).toBeTruthy();
    expect(screen.getByText('Local Delivery')).toBeTruthy();
    expect(screen.queryByText('Store Pickup')).toBeNull();
  });

  it('shows the products that the server loaded without asking the API again', async () => {
    useShopStore.setState({ currentShop: pickupOnlyShop, categories: [] });

    render(<ShopHomePage initialProducts={[{ id: 'p-1', name: 'Server Rice', slug: 'server-rice' } as Product]} />);

    expect(screen.getByText('Server Rice')).toBeTruthy();
    await waitFor(() => expect(shopApi.getProducts).not.toHaveBeenCalled());
  });
});
