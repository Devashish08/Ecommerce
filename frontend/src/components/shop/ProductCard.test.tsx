import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductCard } from './ProductCard';
import type { Product } from '@/types';
import { wishlistApi } from '@/lib/api';
import { toast } from 'sonner';

let authenticated = false;
let userId = 0;
const push = vi.fn();
const addItem = vi.fn();
const updateQuantity = vi.fn();
let cartItems: { id: string; quantity: number; product: { id: string } }[] = [];
let pathname = '/green-grocery';
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => pathname }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('@/store', () => {
  const authState = () => ({ isAuthenticated: authenticated, user: authenticated ? { id: `user-${userId}` } : null });
  return {
  useShopStore: () => ({
    currentShop: { slug: 'green-grocery' },
  }),
  useCartStore: () => ({
    addItem,
    updateQuantity,
    items: cartItems,
  }),
  useAuthStore: Object.assign(authState, { getState: authState }),
  };
});

vi.mock('@/lib/api', () => ({
  wishlistApi: {
    addToWishlist: vi.fn(),
    removeFromWishlist: vi.fn(),
    getWishlist: vi.fn(),
  },
}));

const product: Product = {
  id: 'product-1',
  category_id: 'category-1',
  name: 'Tomatoes',
  slug: 'tomatoes',
  description: 'Fresh tomatoes',
  price: 6000,
  compare_price: 7000,
  images: ['https://res.cloudinary.com/demo/image/upload/product.png'],
  stock: 10,
  low_stock_threshold: 5,
  sku: 'TOM-1KG',
  is_active: true,
  hide_when_out_of_stock: false,
  attributes: {},
  created_at: '2026-05-31T00:00:00Z',
  updated_at: '2026-05-31T00:00:00Z',
};

describe('ProductCard', () => {
  afterEach(() => { cleanup(); authenticated = false; userId++; pathname = '/green-grocery'; cartItems = []; vi.clearAllMocks(); });

  it('reports a failed add after the server responds', async () => {
    let finish!: (value: boolean) => void;
    addItem.mockReturnValue(new Promise<boolean>(resolve => { finish = resolve; }));
    render(<ProductCard product={product} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(toast.error).not.toHaveBeenCalled();
    await act(async () => finish(false));
    expect(toast.error).toHaveBeenCalledWith('Failed to add to cart');
    expect(toast.success).not.toHaveBeenCalled();
  });

  it.each(['/green-grocery', '//unsafe.example'])('sends guests to login with a safe return path from %s', (path) => {
    pathname = path;
    const { container } = render(<ProductCard product={product} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to wishlist' }));
    expect(push).toHaveBeenCalledWith(`/auth/login?redirect=${encodeURIComponent(path.startsWith('//') ? '/' : path)}`);
    expect(wishlistApi.addToWishlist).not.toHaveBeenCalled();
    expect(container.querySelector('a button')).toBeNull();
  });

  it('loads shared wishlist state once and toggles with visible feedback', async () => {
    authenticated = true;
    vi.mocked(wishlistApi.getWishlist).mockResolvedValue({ success: true, data: [
      { product: { ...product, shop: { slug: 'green-grocery', name: 'Green Grocery' } }, created_at: '' },
    ], error: null });
    vi.mocked(wishlistApi.removeFromWishlist).mockResolvedValue({ success: true, data: null, error: null });
    vi.mocked(wishlistApi.addToWishlist).mockResolvedValue({ success: true,
      data: { product: { ...product, shop: { slug: 'green-grocery', name: 'Green Grocery' } }, created_at: '' }, error: null });
    const { container } = render(<><ProductCard product={product} /><ProductCard product={{ ...product, id: 'product-2' }} /></>);
    const remove = await screen.findByRole('button', { name: 'Remove from wishlist' });
    expect(remove.getAttribute('aria-pressed')).toBe('true');
    expect(wishlistApi.getWishlist).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.click(remove); });
    expect(wishlistApi.removeFromWishlist).toHaveBeenCalledWith('product-1');
    expect(toast.success).toHaveBeenCalledWith('Removed from wishlist');
    expect(screen.queryByRole('button', { name: 'Remove from wishlist' })).toBeNull();
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Add to wishlist' })[0]); });
    expect(wishlistApi.addToWishlist).toHaveBeenCalledWith('product-1');
    expect(screen.getByRole('button', { name: 'Remove from wishlist' })).toBeTruthy();
    expect(toast.success).toHaveBeenCalledWith('Added to wishlist');
    expect(container.querySelector('a button')).toBeNull();
  });

  it('reports a failed mutation without marking the item saved', async () => {
    authenticated = true;
    vi.mocked(wishlistApi.getWishlist).mockResolvedValue({ success: true, data: [], error: null });
    vi.mocked(wishlistApi.addToWishlist).mockResolvedValue({ success: false, data: null,
      error: { code: 'DB_ERROR', message: 'Could not save item' } });
    render(<ProductCard product={product} />);
    await waitFor(() => { expect((screen.getByRole('button', { name: 'Add to wishlist' }) as HTMLButtonElement).disabled).toBe(false); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add to wishlist' })); });
    expect(toast.error).toHaveBeenCalledWith('Could not save item');
    expect(screen.queryByRole('button', { name: 'Remove from wishlist' })).toBeNull();
  });

  it.each(['success', 'failure', 'throw'])('ignores a late %s after the customer signs out', async (outcome) => {
    authenticated = true;
    vi.mocked(wishlistApi.getWishlist).mockResolvedValue({ success: true, data: [], error: null });
    let resolve!: (value: Awaited<ReturnType<typeof wishlistApi.addToWishlist>>) => void;
    let reject!: (reason: Error) => void;
    vi.mocked(wishlistApi.addToWishlist).mockReturnValue(new Promise((done, fail) => { resolve = done; reject = fail; }));
    render(<ProductCard product={product} />);
    await waitFor(() => { expect((screen.getByRole('button', { name: 'Add to wishlist' }) as HTMLButtonElement).disabled).toBe(false); });
    fireEvent.click(screen.getByRole('button', { name: 'Add to wishlist' }));
    authenticated = false;
    await act(async () => {
      if (outcome === 'throw') reject(new Error('Offline'));
      else resolve({ success: outcome === 'success', data: null,
        error: outcome === 'failure' ? { code: 'DB_ERROR', message: 'Could not save item' } : null });
    });
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('offers a retry when the saved wishlist cannot be loaded', async () => {
    authenticated = true;
    vi.mocked(wishlistApi.getWishlist)
      .mockResolvedValueOnce({ success: false, data: null, error: { code: 'NETWORK_ERROR', message: 'Offline' } })
      .mockResolvedValueOnce({ success: true, data: [], error: null });
    render(<ProductCard product={product} />);
    const retry = await screen.findByRole('button', { name: 'Retry wishlist' });
    expect(retry.textContent).toContain('Retry');
    await act(async () => { fireEvent.click(retry); });
    expect(wishlistApi.getWishlist).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Add to wishlist' })).toBeTruthy();
    expect(wishlistApi.addToWishlist).not.toHaveBeenCalled();
  });
  it('renders the uploaded product image in the storefront card', () => {
    render(<ProductCard product={product} />);

    const image = screen.getByAltText('Tomatoes') as HTMLImageElement;
    expect(image.getAttribute('src')).toBe('https://res.cloudinary.com/demo/image/upload/product.png');
  });

  it('shows a quantity stepper in place of Add once the product is in the cart', () => {
    cartItems = [{ id: 'item-1', quantity: 2, product: { id: product.id } }];
    render(<ProductCard product={product} />);

    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
    expect(screen.getByLabelText('2 in cart').textContent).toBe('2');
    fireEvent.click(screen.getByRole('button', { name: 'Increase quantity of Tomatoes' }));
    expect(updateQuantity).toHaveBeenCalledWith('item-1', 3);
  });

  it('does not let the stepper pass the stock that is left', () => {
    cartItems = [{ id: 'item-1', quantity: 10, product: { id: product.id } }];
    render(<ProductCard product={product} />);

    expect((screen.getByRole('button', { name: 'Increase quantity of Tomatoes' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Decrease quantity of Tomatoes' }));
    expect(updateQuantity).toHaveBeenCalledWith('item-1', 9);
  });

  it('links the picture and the name to the product page of the shop', () => {
    const { container } = render(<ProductCard product={product} />);
    const hrefs = [...container.querySelectorAll('a')].map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(['/green-grocery/product/tomatoes', '/green-grocery/product/tomatoes']);
  });
});
