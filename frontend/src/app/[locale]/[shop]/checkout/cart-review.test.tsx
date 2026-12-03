import { Suspense } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CheckoutPage from './page';
import { useAuthStore, useCartStore, useShopStore } from '@/store';
import type { Cart, Shop, User } from '@/types';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, back: vi.fn() }) }));
vi.mock('@/lib/firebase', () => ({ getIdToken: async () => 'test-token', onAuthChange: vi.fn(), logOut: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const shop: Shop = { id: 'shop-1', name: 'Test Shop', slug: 'main', is_active: true,
  settings: { pickup_enabled: true, delivery_enabled: false }, created_at: '', updated_at: '' };
const cart: Cart = { id: 'cart-1', subtotal: 1000, items: [{ id: 'item-1', quantity: 1, line_total: 1000,
  product: { id: 'product-1', name: 'Widget', slug: 'widget', price: 1000, images: [], stock: 10 } }] };
const user: User = { id: 'user-1', firebase_uid: 'customer', name: 'Customer',
  phone: '9876543210', role: 'customer', preferred_language: 'en', created_at: '', updated_at: '' };
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ success: true, data, error: null }) });

beforeEach(() => {
  useAuthStore.setState({ user, firebaseUser: { uid: 'customer' } as never, isAuthenticated: true, isLoading: false });
  useShopStore.setState({ currentShop: shop, isLoading: false, error: null });
  useCartStore.setState({ shopSlug: 'main', isLoading: false, isSyncing: false, error: null });
  useCartStore.getState()._syncFromBackend(cart);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

async function openCheckout() {
  await act(async () => { render(<Suspense fallback={null}><CheckoutPage params={Promise.resolve({ shop: 'main' })} /></Suspense>); });
  fireEvent.click(await screen.findByRole('checkbox'));
}

it('keeps checkout unavailable when neither fulfillment mode is configured', async () => {
  useShopStore.setState({ currentShop: { ...shop, settings: {} } });
  vi.stubGlobal('fetch', vi.fn(async () => ok({ addresses: [] })));
  await act(async () => { render(<Suspense fallback={null}><CheckoutPage params={Promise.resolve({ shop: 'main' })} /></Suspense>); });
  expect(screen.getByText('Checkout unavailable')).toBeTruthy();
  expect((screen.getByRole('button', { name: /Place Order/ }) as HTMLButtonElement).disabled).toBe(true);
});

it('explains when merging removed every unavailable guest item', async () => {
  useCartStore.getState()._syncFromBackend({ items: [], subtotal: 0, merge_adjusted: true });
  vi.stubGlobal('fetch', vi.fn(async () => ok({ addresses: [] })));
  await act(async () => { render(<Suspense fallback={null}><CheckoutPage params={Promise.resolve({ shop: 'main' })} /></Suspense>); });
  expect(screen.getByRole('status').textContent).toMatch(/unavailable items removed/);
  expect(screen.getByText('Your cart is empty')).toBeTruthy();
});

it('requires review of a refreshed price, then sends the displayed cart without deleting a later cart', async () => {
  const updated = { ...cart, subtotal: 2000, items: [{ ...cart.items[0], line_total: 2000,
    product: { ...cart.items[0].product, price: 2000 } }] };
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/addresses')) return ok({ addresses: [] });
    if (url.endsWith('/cart/merge')) return ok(updated);
    if (url.endsWith('/shops/main')) return ok(shop);
    return ok({ id: 'order-1' });
  });
  vi.stubGlobal('fetch', fetchMock);
  await openCheckout();
  fireEvent.click(screen.getByRole('button', { name: /Place Order/ }));
  expect(await screen.findByText(/Your cart changed\. Review/)).toBeTruthy();
  expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/orders'))).toBe(false);
  expect(push).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: /Place Order/ }));
  await waitFor(() => expect(push).toHaveBeenCalledWith('/main/orders/order-1'));
  const orderCall = vi.mocked(fetch).mock.calls.find(([url]) => String(url).endsWith('/orders'))!;
  expect(JSON.parse(String(orderCall[1]?.body)).expected_cart).toEqual({ total: 2000,
    items: [{ product_id: 'product-1', quantity: 1, unit_price: 2000 }] });
  expect(vi.mocked(fetch).mock.calls.some(([, options]) => options?.method === 'DELETE')).toBe(false);
});

it('shows stock failures next to the affected item and does not report success', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/addresses')) return ok({ addresses: [] });
    if (url.endsWith('/cart/merge')) return ok(cart);
    if (url.endsWith('/shops/main')) return ok(shop);
    return { ok: false, status: 400, json: async () => ({ success: false, data: null,
      error: { code: 'INSUFFICIENT_STOCK', message: 'insufficient stock', details: {
        items: [{ product_id: 'product-1', reason: 'insufficient_stock', available_stock: 0 }] } } }) };
  }));
  await openCheckout();
  fireEvent.click(screen.getByRole('button', { name: /Place Order/ }));
  expect(await screen.findByText('Only 0 available. Update this item in your cart.')).toBeTruthy();
  expect(screen.getByText('Only 0 available. Update this item in your cart.').closest('[data-cart-item]')?.textContent).toContain('Widget');
  expect(push).not.toHaveBeenCalled();
});

it('does not submit when identity changes during the final settings refresh', async () => {
  let finish!: (response: ReturnType<typeof ok>) => void;
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/addresses')) return ok({ addresses: [] });
    if (url.endsWith('/cart/merge')) return ok(cart);
    if (url.endsWith('/shops/main')) return new Promise<ReturnType<typeof ok>>(resolve => { finish = resolve; });
    return ok({ id: 'wrong-owner-order' });
  });
  vi.stubGlobal('fetch', fetchMock);
  await openCheckout();
  fireEvent.click(screen.getByRole('button', { name: /Place Order/ }));
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  await act(async () => {
    useAuthStore.setState({ firebaseUser: { uid: 'another-customer' } as never });
    useCartStore.getState()._syncFromBackend(cart);
    finish(ok(shop));
  });
  expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/orders'))).toBe(false);
  expect(push).not.toHaveBeenCalled();
});

type OrderAnswer = () => unknown;

function stubOrderAnswers(answers: OrderAnswer[]) {
  const orderKeys: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/addresses')) return ok({ addresses: [] });
    if (url.endsWith('/cart/merge')) return ok(cart);
    if (url.endsWith('/shops/main')) return ok(shop);
    orderKeys.push((options?.headers as Record<string, string>)['Idempotency-Key']);
    return answers[orderKeys.length - 1]();
  }));
  return orderKeys;
}

async function placeOrder(attempt: number, orderKeys: string[]) {
  const button = () => screen.getByRole('button', { name: /Place Order/ }) as HTMLButtonElement;
  await waitFor(() => expect(button().disabled).toBe(false));
  fireEvent.click(button());
  await waitFor(() => expect(orderKeys).toHaveLength(attempt));
}

const failedWith = (status: number, code: string) => () => ({ ok: false, status, json: async () => ({
  success: false, data: null, error: { code, message: 'failed' } }) });

it('sends the same Idempotency-Key when a retry follows a network failure', async () => {
  const orderKeys = stubOrderAnswers([
    () => { throw new TypeError('Failed to fetch'); },
    () => ok({ id: 'order-1' }),
  ]);
  await openCheckout();
  await placeOrder(1, orderKeys);
  await placeOrder(2, orderKeys);
  expect(orderKeys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(orderKeys[1]).toBe(orderKeys[0]);
  await waitFor(() => expect(push).toHaveBeenCalledWith('/main/orders/order-1'));
});

it('sends the same Idempotency-Key when a retry follows an HTTP 5xx answer', async () => {
  const orderKeys = stubOrderAnswers([failedWith(503, 'DB_ERROR'), () => ok({ id: 'order-1' })]);
  await openCheckout();
  await placeOrder(1, orderKeys);
  await placeOrder(2, orderKeys);
  expect(orderKeys[1]).toBe(orderKeys[0]);
});

it('sends a new Idempotency-Key after a definitive 4xx answer', async () => {
  const orderKeys = stubOrderAnswers([failedWith(400, 'VALIDATION_ERROR'), () => ok({ id: 'order-1' })]);
  await openCheckout();
  await placeOrder(1, orderKeys);
  await placeOrder(2, orderKeys);
  expect(orderKeys[0]).toBeTruthy();
  expect(orderKeys[1]).toBeTruthy();
  expect(orderKeys[1]).not.toBe(orderKeys[0]);
});

it('repeats the same order after a lost answer although the cart on the server is already empty', async () => {
  const orderKeys: string[] = [];
  const orderBodies: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/addresses')) return ok({ addresses: [] });
    if (url.endsWith('/shops/main')) return ok(shop);
    // The first order request reached the server: from then on the cart is empty.
    if (url.endsWith('/cart/merge')) return ok(orderKeys.length === 0 ? cart : { ...cart, items: [], subtotal: 0 });
    orderKeys.push((options?.headers as Record<string, string>)['Idempotency-Key']);
    orderBodies.push(String(options?.body));
    if (orderKeys.length === 1) throw new TypeError('Failed to fetch');
    return ok({ id: 'order-1', replayed: true });
  }));
  await openCheckout();
  await placeOrder(1, orderKeys);
  await placeOrder(2, orderKeys);

  expect(orderKeys[1]).toBe(orderKeys[0]);
  expect(orderBodies[1]).toBe(orderBodies[0]);
  await waitFor(() => expect(push).toHaveBeenCalledWith('/main/orders/order-1'));
});
