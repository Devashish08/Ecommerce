import { beforeEach, describe, expect, it } from 'vitest';
import { useCartStore } from './cartStore';
import type { Cart } from '@/types';

const emptyState = {
  items: [],
  shopSlug: null,
  isLoading: false,
  isSyncing: false,
  error: null,
};

beforeEach(() => {
  useCartStore.setState(emptyState);
});

describe('cart store', () => {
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
          attributes: {},
          product: {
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
          },
        },
      ],
    });

    useCartStore.getState().setShopSlug('second-shop');

    expect(useCartStore.getState().shopSlug).toBe('second-shop');
    expect(useCartStore.getState().items).toEqual([]);
  });
});

