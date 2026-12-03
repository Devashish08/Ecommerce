import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WishlistPage from './page';
import { wishlistApi } from '@/lib/api';
import { useAuthStore, useCartStore, useShopStore } from '@/store';
import { toast } from 'sonner';
import type { Shop, User, WishlistItem } from '@/types';

const push = vi.fn();
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));

vi.mock('@/lib/api', () => ({
  wishlistApi: {
    getWishlist: vi.fn(),
    removeFromWishlist: vi.fn(),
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

const shop: Shop = {
  id: '20000000-0000-0000-0000-000000000001',
  name: 'Green Grocery',
  slug: 'green-grocery',
  settings: {},
  is_active: true,
};

const wishlistItem: WishlistItem = {
  product: {
    id: '30000000-0000-0000-0000-000000000001',
    shop: { slug: 'green-grocery', name: 'Green Grocery' },
    name: 'Apples',
    slug: 'apples',
    price: 12000,
    images: [],
    stock: 10,
    is_active: true,
    hide_when_out_of_stock: false,
  },
  created_at: '2026-05-31T00:00:00Z',
};

describe('account wishlist', () => {
  it.each([true, false])('awaits add confirmation before reporting the result %s', async accepted => {
    useAuthStore.setState({ user, isAuthenticated: true, isLoading: false });
    useShopStore.setState({ currentShop: shop });
    vi.mocked(wishlistApi.getWishlist).mockResolvedValue({ success: true, data: [wishlistItem], error: null });
    let finish!: (value: boolean) => void;
    const original = useCartStore.getState().addItem;
    useCartStore.setState({ addItem: vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; })) });
    try {
      render(<WishlistPage />);
      fireEvent.click(await screen.findByRole('button', { name: /Add to Cart/i }));
      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
      await act(async () => finish(accepted));
      expect(accepted ? toast.success : toast.error).toHaveBeenCalledWith(accepted ? 'Added to cart' : 'Failed to add to cart');
      expect(accepted ? toast.error : toast.success).not.toHaveBeenCalled();
    } finally {
      useCartStore.setState({ addItem: original });
    }
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    useAuthStore.setState({
      user: null,
      firebaseUser: null,
      adminShops: [],
      isAuthenticated: false,
      isLoading: true,
      error: null,
    });
    useShopStore.setState({
      currentShop: null,
      categories: [],
      isLoading: false,
      error: null,
    });
  });

  it('retries failed wishlist loads without reloading the browser', async () => {
    useAuthStore.setState({
      user,
      firebaseUser: { uid: user.firebase_uid } as never,
      adminShops: [],
      isAuthenticated: true,
      isLoading: false,
      error: null,
    });
    useShopStore.setState({
      currentShop: shop,
      categories: [],
      isLoading: false,
      error: null,
    });

    vi.mocked(wishlistApi.getWishlist)
      .mockResolvedValueOnce({
        success: false,
        data: null,
        error: { code: 'DB_ERROR', message: 'Failed to load wishlist' },
      })
      .mockResolvedValueOnce({
        success: true,
        data: [wishlistItem],
        error: null,
      });

    render(<WishlistPage />);

    expect(await screen.findByRole('heading', { name: 'Failed to load wishlist' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));

    expect(await screen.findByText('Apples')).toBeTruthy();
    expect(wishlistApi.getWishlist).toHaveBeenCalledTimes(2);
  });

  it.each(['Remove Apples from wishlist', 'Delete Apples from wishlist'])(
    'names the icon-only button "%s" and removes the product when it is pressed',
    async (label) => {
      useAuthStore.setState({ user, isAuthenticated: true, isLoading: false });
      useShopStore.setState({ currentShop: shop });
      vi.mocked(wishlistApi.getWishlist).mockResolvedValue({ success: true, data: [wishlistItem], error: null });
      vi.mocked(wishlistApi.removeFromWishlist).mockResolvedValue({ success: true, data: null, error: null });
      render(<WishlistPage />);
      fireEvent.click(await screen.findByRole('button', { name: label }));
      await act(async () => {});
      expect(wishlistApi.removeFromWishlist).toHaveBeenCalledWith(wishlistItem.product.id);
      expect(toast.success).toHaveBeenCalledWith('Removed from wishlist');
    },
  );
});
