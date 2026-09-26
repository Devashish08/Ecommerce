import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCartStore } from './cartStore';
import type { Cart, Product } from '@/types';

const mockCartApi = vi.hoisted(() => ({
  updateCartItem: vi.fn(),
  clearCart: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  cartApi: mockCartApi,
}));

const emptyState = {
  items: [],
  shopSlug: null,
  owner: null,
  isLoading: false,
  isSyncing: false,
  error: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  useCartStore.setState(emptyState);
});

describe('cart store', () => {
  const product: Product = {
    id: 'product-1',
    name: 'Widget',
    slug: 'widget',
    price: 1000,
    compare_price: 0,
    images: [],
    stock: 5,
    low_stock_threshold: 5,
    is_active: true,
    hide_when_out_of_stock: false,
    attributes: {},
    created_at: '',
    updated_at: '',
  };

  it('syncs backend cart items into local cart state', () => {
    const cart: Cart = {
      id: 'cart-1',
      items: [
        {
          id: 'item-1',
          quantity: 2,
          line_total: 2000,
          product: {
            id: 'product-1',
            name: 'Widget',
            slug: 'widget',
            price: 1000,
            compare_price: 1200,
            images: ['https://placehold.co/100x100'],
            stock: 5,
          },
        },
      ],
      subtotal: 2000,
    };

    useCartStore.getState()._syncFromBackend(cart);

    expect(useCartStore.getState().items).toEqual([
      expect.objectContaining({
        id: 'item-1',
        quantity: 2,
        product: expect.objectContaining({
          id: 'product-1',
          low_stock_threshold: 5,
          is_active: true,
        }),
      }),
    ]);
    expect(useCartStore.getState().error).toBeNull();
  });

  it('clears cart items when switching shops', () => {
    useCartStore.setState({
      ...emptyState,
      shopSlug: 'first-shop',
      items: [
        {
          id: 'item-1',
          quantity: 1,
          line_total: 1000,
          attributes: {},
          product,
        },
      ],
    });

    useCartStore.getState().setShopSlug('second-shop');

    expect(useCartStore.getState().shopSlug).toBe('second-shop');
    expect(useCartStore.getState().items).toEqual([]);
  });

  it('rolls back optimistic quantity updates when backend rejects the change', async () => {
    useCartStore.setState({
      ...emptyState,
      shopSlug: 'main-shop',
      items: [{ id: 'item-1', quantity: 1, line_total: 1000, attributes: {}, product }],
    });
    mockCartApi.updateCartItem.mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'FAILED', message: 'Failed to update quantity' },
    });

    await useCartStore.getState().updateQuantity('item-1', 3);

    expect(useCartStore.getState().items[0].quantity).toBe(1);
    expect(useCartStore.getState().error).toBe('Failed to update quantity');
  });

  it('rolls back optimistic clear cart when backend rejects the change', async () => {
    useCartStore.setState({
      ...emptyState,
      shopSlug: 'main-shop',
      items: [{ id: 'item-1', quantity: 1, line_total: 1000, attributes: {}, product }],
    });
    mockCartApi.clearCart.mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'FAILED', message: 'Failed to clear cart' },
    });

    await useCartStore.getState().clearCart();

    expect(useCartStore.getState().items).toHaveLength(1);
    expect(useCartStore.getState().error).toBe('Failed to clear cart');
  });
});
