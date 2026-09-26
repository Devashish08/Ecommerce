import { Suspense } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CheckoutPage from './page';
import { useAuthStore, useCartStore, useShopStore } from '@/store';
import type { Address, Cart, Shop, User } from '@/types';
import { toast } from 'sonner';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, back: vi.fn() }) }));
vi.mock('@/lib/firebase', () => ({ getIdToken: async () => 'test-token', onAuthChange: vi.fn(), logOut: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const user: User = {
  id: 'user-1', firebase_uid: 'firebase-1', name: 'Profile Customer',
  phone: '9876543210', email: 'customer@example.test', role: 'customer',
  preferred_language: 'en', created_at: '', updated_at: '',
};
const shop: Shop = {
  id: 'shop-1', name: 'Test Shop', slug: 'main', is_active: true,
  settings: { pickup_enabled: true, delivery_enabled: true, serviceable_pincodes: ['411001'] },
  created_at: '', updated_at: '',
};
const cart: Cart = {
  id: 'cart-1', subtotal: 1000, items: [{
    id: 'item-1', quantity: 1, line_total: 1000,
    product: { id: 'product-1', name: 'Widget', slug: 'widget', price: 1000, images: [], stock: 10 },
  }],
};
const address: Address = {
  id: 'address-1', name: 'Delivery Recipient', phone: '9876543211',
  address_line1: 'Main Road', city: 'Pune', state: 'Maharashtra', pincode: '411001',
  is_default: true, created_at: '', updated_at: '',
};
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ success: true, data, error: null }) });

beforeEach(() => {
  useAuthStore.setState({ user, firebaseUser: { uid: user.firebase_uid } as never, isAuthenticated: true, isLoading: false });
  useShopStore.setState({ currentShop: shop, isLoading: false, error: null });
  useCartStore.setState({ shopSlug: 'main', isLoading: false, isSyncing: false, error: null });
  useCartStore.getState()._syncFromBackend(cart);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function renderCheckout(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('fetch', fetchMock);
  await act(async () => {
    render(<Suspense fallback={null}><CheckoutPage params={Promise.resolve({ shop: 'main' })} /></Suspense>);
  });
}

it('prefills authenticated contact and exposes saved delivery addresses', async () => {
  await renderCheckout(vi.fn(async (url: string) => url.endsWith('/addresses') ? ok({ addresses: [address] }) : ok(shop)));
  expect((await screen.findByLabelText('Contact name') as HTMLInputElement).value).toBe('Profile Customer');
  expect((screen.getByLabelText('Contact phone') as HTMLInputElement).value).toBe('9876543210');
  expect(await screen.findByText('Saved Addresses')).toBeTruthy();
  fireEvent.click(screen.getByRole('radio', { name: /Delivery Recipient/ }));
  expect((screen.getByLabelText('Full Name *') as HTMLInputElement).value).toBe('Delivery Recipient');
  expect((screen.getByLabelText('Contact name') as HTMLInputElement).value).toBe('Profile Customer');
});

it('sends authenticated pickup contact without guest identity fields', async () => {
  useAuthStore.setState({ user: { ...user, phone: undefined } });
  const fetchMock = vi.fn<(url: string, options?: RequestInit) => Promise<ReturnType<typeof ok>>>(async (url) => {
    if (url.endsWith('/addresses')) return ok({ addresses: [] });
    if (url.endsWith('/cart/merge')) return ok(cart);
    if (url.endsWith('/shops/main')) return ok(shop);
    return ok({ id: 'order-1' });
  });
  await renderCheckout(fetchMock);
  const phone = screen.getByLabelText('Contact phone') as HTMLInputElement;
  expect(phone.value).toBe('');
  fireEvent.change(phone, { target: { value: '9876543210' } });
  fireEvent.click(screen.getByRole('radio', { name: /Store Pickup/ }));
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: /Place Order/ }));
  await waitFor(() => expect(push).toHaveBeenCalledWith('/main/orders/order-1'));
  const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/orders'))!;
  const body = JSON.parse(String(call[1]?.body));
  expect(body).toMatchObject({ contact_name: 'Profile Customer', contact_phone: '9876543210' });
  expect(body).not.toHaveProperty('guest_name');
  expect(body).not.toHaveProperty('guest_phone');
});

it('reloads addresses for an account switch and ignores the old response', async () => {
  let resolveOld!: (response: ReturnType<typeof ok>) => void;
  const otherAddress = { ...address, id: 'address-2', user_id: 'user-2', name: 'Other Recipient' };
  let addressRequests = 0;
  const fetchMock = vi.fn(async (url: string) => {
    if (!url.endsWith('/addresses')) return ok(shop);
    addressRequests += 1;
    if (addressRequests === 1) {
      return new Promise<ReturnType<typeof ok>>(resolve => { resolveOld = resolve; });
    }
    return ok({ addresses: [otherAddress] });
  });
  await renderCheckout(fetchMock);
  await waitFor(() => expect(resolveOld).toBeTypeOf('function'));
  await act(async () => {
    useAuthStore.setState({
      user: { ...user, id: 'user-2', firebase_uid: 'firebase-2', name: 'Other Customer' },
      firebaseUser: { uid: 'firebase-2' } as never,
    });
    useCartStore.setState({ shopSlug: 'main' });
    useCartStore.getState()._syncFromBackend(cart);
  });
  expect(await screen.findByText('Other Recipient')).toBeTruthy();
  await act(async () => { resolveOld(ok({ addresses: [address] })); });
  expect(screen.queryByText('Delivery Recipient')).toBeNull();
  expect((screen.getByLabelText('Contact name') as HTMLInputElement).value).toBe('Other Customer');
});

it('reports an unsuccessful saved-address response', async () => {
  await renderCheckout(vi.fn(async (url: string) => url.endsWith('/addresses')
    ? { ok: true, status: 200, json: async () => ({
      success: false, data: null, error: { code: 'DB_ERROR', message: 'Address lookup failed' },
    }) }
    : ok(shop)));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Address lookup failed'));
});
