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

const shop: Shop = { id: 'shop-1', name: 'Test Shop', slug: 'main', is_active: true, created_at: '', updated_at: '',
  settings: { pickup_enabled: true, delivery_enabled: true, serviceable_pincodes: ['411001'], upi_id: 'testshop@okbank' } };
const cart: Cart = { id: 'cart-1', subtotal: 1000, items: [{ id: 'item-1', quantity: 1, line_total: 1000,
  product: { id: 'product-1', name: 'Widget', slug: 'widget', price: 1000, images: [], stock: 10 } }] };
const user: User = { id: 'user-1', firebase_uid: 'customer', name: 'Customer',
  phone: '9876543210', role: 'customer', preferred_language: 'en', created_at: '', updated_at: '' };
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ success: true, data, error: null }) });
const refused = (status: number, code: string, message: string) => ({ ok: false, status,
  json: async () => ({ success: false, data: null, error: { code, message } }) });

beforeEach(() => {
  useAuthStore.setState({ user, firebaseUser: { uid: 'customer' } as never, isAuthenticated: true, isLoading: false });
  useShopStore.setState({ currentShop: shop, isLoading: false, error: null });
  useCartStore.setState({ shopSlug: 'main', isLoading: false, isSyncing: false, error: null });
  useCartStore.getState()._syncFromBackend(cart);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

async function openCheckout() {
  await act(async () => { render(<Suspense fallback={null}><CheckoutPage params={Promise.resolve({ shop: 'main' })} /></Suspense>); });
  await screen.findByRole('checkbox');
}
const stubApi = (answer: (url: string, options?: RequestInit) => unknown = () => ok({ id: 'order-1' })) => {
  const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/addresses')) return ok({ addresses: [] });
    if (url.endsWith('/cart/merge') || url.endsWith('/cart')) return ok(cart);
    if (url.endsWith('/shops/main')) return ok(useShopStore.getState().currentShop);
    return answer(url, options);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};
const radio = (name: RegExp) => screen.getByRole('radio', { name });
const checked = (name: RegExp) => radio(name).getAttribute('aria-checked') === 'true';
const placeOrderButton = () => screen.getByRole('button', { name: /Place Order/ }) as HTMLButtonElement;

it('offers payment by UPI for pickup and delivery when the shop has a UPI ID', async () => {
  stubApi();
  await openCheckout();
  expect(radio(/^Delivery/)).toBeTruthy();
  expect(radio(/Pay by UPI/).closest('label')?.textContent).toContain("shop's UPI ID after you place the order");
  fireEvent.click(radio(/Store Pickup/));
  expect(radio(/Pay by UPI/)).toBeTruthy();
  expect(radio(/Pay at Store/)).toBeTruthy();
});

it('does not offer payment by UPI when the shop has no UPI ID', async () => {
  useShopStore.setState({ currentShop: { ...shop, settings: { ...shop.settings, upi_id: undefined } } });
  stubApi();
  await openCheckout();
  expect(screen.queryByRole('radio', { name: /UPI/ })).toBeNull();
  fireEvent.click(radio(/Store Pickup/));
  expect(screen.queryByRole('radio', { name: /UPI/ })).toBeNull();
});

it('keeps UPI when the order type changes to delivery, but not pay at store', async () => {
  stubApi();
  await openCheckout();
  fireEvent.click(radio(/Store Pickup/));
  fireEvent.click(radio(/Pay by UPI/));
  expect(checked(/Pay by UPI/)).toBe(true);
  fireEvent.click(radio(/^Delivery/));
  expect(checked(/Pay by UPI/)).toBe(true);

  fireEvent.click(radio(/Store Pickup/));
  fireEvent.click(radio(/Pay at Store/));
  expect(checked(/Pay at Store/)).toBe(true);
  fireEvent.click(radio(/^Delivery/));
  expect(checked(/Cash on Delivery/)).toBe(true);
  expect(checked(/Pay by UPI/)).toBe(false);
});

it('offers cash at the shop counter for pickup and cash at the door for delivery, never both', async () => {
  stubApi();
  await openCheckout();
  expect(checked(/Cash on Delivery/)).toBe(true);
  expect(screen.queryByRole('radio', { name: /Pay at Store/ })).toBeNull();

  fireEvent.click(radio(/Store Pickup/));
  expect(checked(/Pay at Store/)).toBe(true);
  expect(screen.queryByRole('radio', { name: /Cash on Delivery/ })).toBeNull();
});

it('sends a pickup order with payment method pay_at_store when the customer chooses nothing', async () => {
  useShopStore.setState({ currentShop: { ...shop, settings: { ...shop.settings, delivery_enabled: false } } });
  const fetchMock = stubApi();
  await openCheckout();
  expect(checked(/Pay at Store/)).toBe(true);
  fireEvent.click(screen.getByRole('checkbox'));
  await act(async () => { fireEvent.click(placeOrderButton()); });
  await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/orders'))).toBe(true));
  const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/orders'))!;
  expect(JSON.parse(String(call[1]?.body)).payment_method).toBe('pay_at_store');
});

it('falls back to cash when the UPI ID disappears from the shop while UPI is chosen', async () => {
  stubApi();
  await openCheckout();
  fireEvent.click(radio(/Pay by UPI/));
  await act(async () => {
    useShopStore.setState({ currentShop: { ...shop, settings: { ...shop.settings, upi_id: undefined } } });
  });
  expect(screen.queryByRole('radio', { name: /UPI/ })).toBeNull();
  expect(checked(/Cash on Delivery/)).toBe(true);
});

it('sends the order with payment method upi', async () => {
  useShopStore.setState({ currentShop: { ...shop, settings: { ...shop.settings, delivery_enabled: false } } });
  const fetchMock = stubApi();
  await openCheckout();
  fireEvent.click(radio(/Pay by UPI/));
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(placeOrderButton());
  await waitFor(() => expect(push).toHaveBeenCalledWith('/main/orders/order-1'));
  const orderCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/orders'))!;
  expect(JSON.parse(String(orderCall[1]?.body))).toMatchObject({ delivery_method: 'pickup', payment_method: 'upi' });
});

it('shows the shop message while orders are paused and keeps the order button disabled', async () => {
  useShopStore.setState({ currentShop: { ...shop, settings: { ...shop.settings, orders_paused: true,
    orders_paused_message: 'Back on Monday' } } });
  const fetchMock = stubApi();
  await openCheckout();
  expect(screen.getByText('Back on Monday')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(placeOrderButton().disabled).toBe(true);
  fireEvent.click(placeOrderButton());
  expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/orders'))).toBe(false);
});

it('shows a default text when orders are paused without a message', async () => {
  useShopStore.setState({ currentShop: { ...shop, settings: { ...shop.settings, orders_paused: true } } });
  stubApi();
  await openCheckout();
  expect(screen.getByText('This shop is not taking orders right now.')).toBeTruthy();
  expect(placeOrderButton().disabled).toBe(true);
});

it('shows the server message and reloads the shop when the shop paused orders after the page opened', async () => {
  const paused = { ...shop, settings: { ...shop.settings, orders_paused: true, orders_paused_message: 'Closed for Diwali' } };
  let shopReads = 0;
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/addresses')) return ok({ addresses: [] });
    if (url.endsWith('/cart/merge')) return ok(cart);
    if (url.endsWith('/shops/main')) { shopReads += 1; return ok(shopReads === 1 ? shop : paused); }
    return refused(409, 'SHOP_ORDERS_PAUSED', 'Closed for Diwali');
  });
  vi.stubGlobal('fetch', fetchMock);
  await openCheckout();
  expect(screen.queryByText('Closed for Diwali')).toBeNull();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(radio(/Store Pickup/));
  fireEvent.click(placeOrderButton());
  await waitFor(() => expect(shopReads).toBe(2));
  await waitFor(() => expect(placeOrderButton().disabled).toBe(true));
  expect(screen.getAllByText('Closed for Diwali').length).toBeGreaterThanOrEqual(2);
  expect(useShopStore.getState().currentShop?.settings.orders_paused).toBe(true);
  expect(push).not.toHaveBeenCalled();
});

it('shows the message of the guest order limit', async () => {
  useAuthStore.setState({ user: null, firebaseUser: null, isAuthenticated: false });
  // A change of customer empties the cart in the store, as it should.
  useCartStore.getState()._syncFromBackend(cart);
  stubApi(() => refused(409, 'GUEST_ORDER_LIMIT', 'Too many open orders for this phone number'));
  await openCheckout();
  fireEvent.click(radio(/Store Pickup/));
  fireEvent.change(document.getElementById('guestName')!, { target: { value: 'Guest' } });
  fireEvent.change(document.getElementById('guestPhone')!, { target: { value: '9876543210' } });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(placeOrderButton());
  expect(await screen.findByText(/Too many open orders for this phone number/)).toBeTruthy();
  expect(push).not.toHaveBeenCalled();
});
