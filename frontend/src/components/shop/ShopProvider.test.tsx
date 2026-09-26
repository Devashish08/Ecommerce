import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ShopProvider } from './ShopProvider';
import { useAuthStore } from '@/store/authStore';
import { useCartStore } from '@/store/cartStore';
import { useShopStore } from '@/store/shopStore';

const mocks = vi.hoisted(() => ({ pathname: '/main', getCart: vi.fn(), mergeCart: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => mocks.pathname }));
vi.mock('@/lib/firebase', () => ({ onAuthChange: vi.fn(), logOut: vi.fn() }));
vi.mock('@/lib/api', () => ({ cartApi: mocks, userApi: {}, shopApi: {} }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it.each(['/main', '/main/product/widget', '/main/policies/privacy', '/main/orders/order-1'])(
  'keeps %s available when the initial cart load fails', async pathname => {
    mocks.pathname = pathname;
    useAuthStore.setState({ firebaseUser: null, isLoading: false });
    useCartStore.getState().resetCart();
    useCartStore.setState({ shopSlug: null });
    useShopStore.setState({ currentShop: { slug: 'main' } as never, isLoading: false, error: null,
      fetchShop: vi.fn(), fetchCategories: vi.fn() });
    mocks.getCart.mockResolvedValue({ success: false, data: null, error: { message: 'Cart unavailable' } });
    render(<ShopProvider shopSlug="main"><span>Shop content</span></ShopProvider>);
    expect(await screen.findByText('Shop content')).toBeTruthy();
    await waitFor(() => expect(useCartStore.getState().error).toBe('Cart unavailable'));
    expect(screen.getByText('Shop content')).toBeTruthy();
  });

it('loads on shop entry, cart/checkout navigation and sign-in/out, with retry after failure', async () => {
  mocks.pathname = '/main';
  useAuthStore.setState({ firebaseUser: null, isLoading: false });
  useCartStore.setState({ items: [], shopSlug: null, error: null, isLoading: false });
  useShopStore.setState({ currentShop: { slug: 'main' } as never, isLoading: false, error: null,
    fetchShop: vi.fn(), fetchCategories: vi.fn() });
  mocks.getCart.mockResolvedValue({ success: true, data: { items: [], subtotal: 0 }, error: null });
  mocks.mergeCart.mockResolvedValueOnce({ success: false, data: null, error: { message: 'Merge unavailable' } })
    .mockResolvedValue({ success: true, data: { items: [], subtotal: 0 }, error: null });
  const view = render(<ShopProvider shopSlug="main"><span>Storefront</span></ShopProvider>);
  await waitFor(() => expect(mocks.getCart).toHaveBeenCalledTimes(1));
  mocks.pathname = '/main/cart';
  view.rerender(<ShopProvider shopSlug="main"><span>Storefront</span></ShopProvider>);
  await waitFor(() => expect(mocks.getCart).toHaveBeenCalledTimes(2));
  mocks.pathname = '/main/checkout';
  view.rerender(<ShopProvider shopSlug="main"><span>Storefront</span></ShopProvider>);
  await waitFor(() => expect(mocks.getCart).toHaveBeenCalledTimes(3));
  act(() => useAuthStore.setState({ firebaseUser: { uid: 'customer' } as never }));
  expect(await screen.findByText('Merge unavailable')).toBeTruthy();
  expect(screen.queryByText('Storefront')).toBeNull();
  await act(async () => screen.getByRole('button', { name: 'Try Again' }).click());
  expect(await screen.findByText('Storefront')).toBeTruthy();
  expect(mocks.mergeCart).toHaveBeenCalledTimes(2);
  act(() => useAuthStore.setState({ firebaseUser: null }));
  await waitFor(() => expect(mocks.getCart).toHaveBeenCalledTimes(4));
});
