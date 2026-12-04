import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminApi, api, getGuestOrderToken, setGuestOrderToken, shopApi, userApi } from './api';
import { closeOwnerShopView, openOwnerShopView } from './ownerShopView';

vi.mock('./firebase', () => ({ getIdToken: vi.fn().mockResolvedValue('test-token') }));

function mockFetchResponse(body: unknown, ok = true, status = 200) {
  return vi.fn().mockResolvedValue({
    ok,
    status,
    json: vi.fn().mockResolvedValue(body),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  closeOwnerShopView();
});

describe('the shop header of the platform owner', () => {
  const shop = { id: '10000000-0000-0000-0000-0000000000bb', name: 'Main Shop', slug: 'main' };
  const sentHeaders = (fetchMock: ReturnType<typeof mockFetchResponse>) =>
    fetchMock.mock.calls.map(([url, init]) => [url, (init as RequestInit).headers as Record<string, string>] as const);

  it('goes with every admin request while a shop is open', async () => {
    const fetchMock = mockFetchResponse({ success: true, data: {}, error: null });
    vi.stubGlobal('fetch', fetchMock);
    openOwnerShopView(shop);

    await adminApi.getDashboard();
    await adminApi.markOrderPaid('order-1');
    await adminApi.uploadImage(new File(['x'], 'photo.png', { type: 'image/png' }));

    const calls = sentHeaders(fetchMock);
    expect(calls.map(([url]) => url)).toEqual([
      'http://localhost:8080/api/admin/dashboard',
      'http://localhost:8080/api/admin/orders/order-1/payment',
      'http://localhost:8080/api/admin/upload-image',
    ]);
    for (const [, headers] of calls) {
      expect(headers['X-Admin-Shop-Id']).toBe(shop.id);
    }
  });

  it('does not go to an endpoint outside the admin area', async () => {
    const fetchMock = mockFetchResponse({ success: true, data: {}, error: null });
    vi.stubGlobal('fetch', fetchMock);
    openOwnerShopView(shop);

    await api.get('/users/me', true);
    await api.get('/super-admin/shops', true);
    await api.get('/shops/main/products');

    for (const [, headers] of sentHeaders(fetchMock)) {
      expect(headers).not.toHaveProperty('X-Admin-Shop-Id');
    }
  });

  it('is not sent when no shop is open', async () => {
    const fetchMock = mockFetchResponse({ success: true, data: {}, error: null });
    vi.stubGlobal('fetch', fetchMock);

    await adminApi.getDashboard();
    await adminApi.uploadImage(new File(['x'], 'photo.png', { type: 'image/png' }));

    for (const [, headers] of sentHeaders(fetchMock)) {
      expect(headers).not.toHaveProperty('X-Admin-Shop-Id');
    }
  });
});

describe('account API response contracts', () => {
  const user = { id: 'user-1', firebase_uid: 'firebase-1', name: 'Customer',
    email: 'contact@example.com', role: 'shop_admin', preferred_language: 'en',
    created_at: '', updated_at: '' };
  const address = { id: 'address-1', name: 'Customer', phone: '9876543210',
    address_line1: 'Market Road', city: 'Test City', pincode: '110017',
    is_default: true, created_at: '', updated_at: '' };

  it('unwraps the user returned by profile reads and saves', async () => {
    const fetchMock = mockFetchResponse({ success: true, data: { user }, error: null });
    vi.stubGlobal('fetch', fetchMock);
    expect((await userApi.getProfile()).data).toEqual(user);
    expect((await userApi.updateProfile({ name: user.name, email: user.email })).data).toEqual(user);
    expect(fetchMock).toHaveBeenLastCalledWith('http://localhost:8080/api/users/me',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ name: user.name, email: user.email }) }));
  });

  it('unwraps updated addresses and retains the create ID contract', async () => {
    const fetchMock = mockFetchResponse({ success: true, data: { address }, error: null });
    vi.stubGlobal('fetch', fetchMock);
    expect((await userApi.updateAddress(address.id, address)).data).toEqual(address);
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200,
      json: async () => ({ success: true, data: { id: address.id }, error: null }) });
    expect((await userApi.addAddress(address)).data).toEqual({ id: address.id });
  });

  it('preserves failures without returning a profile or address', async () => {
    const error = { code: 'VALIDATION_ERROR', message: 'Invalid input' };
    vi.stubGlobal('fetch', mockFetchResponse({ success: false, data: null, error }, false, 400));
    for (const response of [await userApi.getProfile(), await userApi.updateProfile({ name: '' }),
      await userApi.updateAddress(address.id, address), await userApi.addAddress(address)]) {
      expect(response).toEqual({ success: false, data: null, error });
    }
  });
});

describe('api client', () => {
  it('normalizes nested category list responses', async () => {
    const fetchMock = mockFetchResponse({
      success: true,
      data: {
        categories: [{ id: 'cat-1', name: 'Category', slug: 'category' }],
      },
      error: null,
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await shopApi.getCategories('main');

    expect(response.success).toBe(true);
    expect(response.data).toEqual([{ id: 'cat-1', name: 'Category', slug: 'category' }]);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:8080/api/shops/main/categories',
      expect.objectContaining({ method: 'GET' })
    );
  });

  it('scopes guest order tokens to matching order endpoints only', async () => {
    const fetchMock = mockFetchResponse({ success: true, data: {}, error: null });
    vi.stubGlobal('fetch', fetchMock);

    await api.requestWithGuestSupport('/shops/main/cart', {
      method: 'GET',
      guestOrderToken: 'guest-secret',
    });

    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.not.objectContaining({ 'X-Guest-Order-Token': 'guest-secret' }),
      })
    );

    await api.requestWithGuestSupport('/orders/00000000-0000-0000-0000-000000000001', {
      method: 'GET',
      guestOrderToken: 'guest-secret',
    });

    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-Guest-Order-Token': 'guest-secret' }),
      })
    );
  });

  it('stores guest order tokens only for valid order IDs', () => {
    setGuestOrderToken('not-an-id', 'token');
    expect(getGuestOrderToken('not-an-id')).toBeNull();

    setGuestOrderToken('00000000-0000-0000-0000-000000000001', ' token ');
    expect(getGuestOrderToken('00000000-0000-0000-0000-000000000001')).toBe('token');
  });
});
