import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCartStore } from './cartStore';
import { useAuthStore } from './authStore';
import type { Cart, Product } from '@/types';

const auth = vi.hoisted(() => ({ token: null as string | null }));
vi.mock('@/lib/firebase', () => ({ getIdToken: async () => auth.token,
  onAuthChange: vi.fn(), logOut: vi.fn() }));
const product: Product = { id: 'product-1', name: 'Widget', slug: 'widget', price: 1000,
  images: [], stock: 10, low_stock_threshold: 5, is_active: true,
  hide_when_out_of_stock: false, attributes: {}, created_at: '', updated_at: '' };
const cart: Cart = { id: 'cart-1', subtotal: 6000, items: [{ id: 'server-item',
  product: { ...product, price: 3000 }, quantity: 2, line_total: 6000 }] };
const response = (data: Cart) => ({ ok: true, status: 200,
  json: async () => ({ success: true, data, error: null }) });
const failure = { ok: false, status: 503, json: async () => ({ success: false,
  data: null, error: { code: 'UNAVAILABLE', message: 'Please retry' } }) };
const seed = () => useCartStore.setState({ shopSlug: 'main', owner: null, items: [{ id: 'old-item',
  product, quantity: 1, line_total: 1000, attributes: {} }], isLoading: false, isSyncing: false, error: null });

beforeEach(() => {
  auth.token = null;
  useAuthStore.setState({ firebaseUser: null, user: null, isLoading: false, isAuthenticated: false });
  useCartStore.setState({ shopSlug: null, items: [], isLoading: false, isSyncing: false, error: null });
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe('server-owned cart', () => {
  it('returns the confirmed result of an add to its caller', async () => {
    seed();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(failure).mockResolvedValueOnce(response(cart)));
    expect(await useCartStore.getState().addItem(product, 'main')).toBe(false);
    expect(await useCartStore.getState().addItem(product, 'main')).toBe(true);
  });

  it('preserves merge warnings through refreshes and clears them after a successful edit', async () => {
    seed();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ ...cart, merge_adjusted: true }))
      .mockResolvedValueOnce(response(cart)).mockResolvedValueOnce(failure).mockResolvedValueOnce(response(cart)));
    await useCartStore.getState().initCart('main');
    expect(useCartStore.getState().notice).toMatch(/quantities were reduced/);
    await useCartStore.getState().initCart('main');
    expect(useCartStore.getState().notice).toMatch(/quantities were reduced/);
    await useCartStore.getState().updateQuantity('server-item', 2);
    expect(useCartStore.getState().notice).toMatch(/quantities were reduced/);
    await useCartStore.getState().updateQuantity('server-item', 2);
    expect(useCartStore.getState().notice).toBeNull();
  });

  it('replaces old prices and IDs with the server cart and subtotal', async () => {
    seed();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(cart)));
    await useCartStore.getState().initCart('main');
    expect(useCartStore.getState().items[0]).toMatchObject({ id: 'server-item', quantity: 2,
      product: { price: 3000 }, line_total: 6000 });
    expect(useCartStore.getState()).toMatchObject({ subtotal: 6000, error: null });
  });

  it('exposes a rejected load and permits retry without displaying stale items', async () => {
    seed();
    const fetchMock = vi.fn().mockResolvedValueOnce(failure).mockResolvedValueOnce(response(cart));
    vi.stubGlobal('fetch', fetchMock);
    await useCartStore.getState().initCart('main');
    expect(useCartStore.getState()).toMatchObject({ items: [], error: 'Please retry', isLoading: false });
    await useCartStore.getState().initCart('main');
    expect(useCartStore.getState().items[0].id).toBe('server-item');
  });

  it('clears guest state on sign-in and loads the merged cart with both credentials', async () => {
    seed();
    localStorage.setItem('guest_session_id', '00000000-0000-0000-0000-000000000123');
    auth.token = 'signed-in';
    useAuthStore.setState({ firebaseUser: { uid: 'user-1' } as never, isAuthenticated: true });
    expect(useCartStore.getState().items).toEqual([]);
    const fetchMock = vi.fn().mockResolvedValue(response(cart));
    vi.stubGlobal('fetch', fetchMock);
    await useCartStore.getState().initCart('main');
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:8080/api/shops/main/cart/merge',
      expect.objectContaining({ method: 'POST', headers: expect.objectContaining({
        Authorization: 'Bearer signed-in', 'X-Session-Id': '00000000-0000-0000-0000-000000000123' }) }));
    expect(useCartStore.getState().items[0].id).toBe('server-item');
    useAuthStore.setState({ firebaseUser: null, isAuthenticated: false });
    expect(useCartStore.getState().items).toEqual([]);
  });

  it('does not restore an earlier identity from a late response', async () => {
    let finish!: (value: ReturnType<typeof response>) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { finish = resolve; })));
    const pending = useCartStore.getState().initCart('main');
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    useAuthStore.setState({ firebaseUser: { uid: 'next-user' } as never });
    finish(response(cart));
    await pending;
    expect(useCartStore.getState().items).toEqual([]);
  });

  it('does not restore another shop when adding to the new shop fails', async () => {
    seed();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(failure));
    await useCartStore.getState().addItem({ ...product, id: 'other-product' }, 'other-shop');
    expect(useCartStore.getState()).toMatchObject({ shopSlug: 'other-shop', items: [], error: 'Please retry' });
  });

  it('keeps confirmed quantities visible until the server accepts an edit', async () => {
    seed();
    let finish!: (value: typeof failure) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { finish = resolve; })));
    const pending = useCartStore.getState().updateQuantity('old-item', 3);
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    expect(useCartStore.getState().items[0].quantity).toBe(1);
    finish(failure);
    await pending;
    expect(useCartStore.getState().items[0].quantity).toBe(1);
    expect(useCartStore.getState().error).toBe('Please retry');
  });

  it('does not send a stale clear action under the next identity', async () => {
    useAuthStore.setState({ firebaseUser: { uid: 'previous-user' } as never });
    seed();
    useAuthStore.setState({ firebaseUser: null });
    const fetchMock = vi.fn().mockResolvedValue(response({ items: [], subtotal: 0 }));
    vi.stubGlobal('fetch', fetchMock);
    await useCartStore.getState().clearCart();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
