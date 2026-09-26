import { afterEach, describe, expect, it, vi } from 'vitest';
import { superAdminApi } from './superAdminApi';

vi.mock('./firebase', () => ({ getIdToken: vi.fn().mockResolvedValue('test-token') }));

function response(data: unknown) {
  return vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: vi.fn().mockResolvedValue({ success: true, data, error: null }),
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('super admin API contracts', () => {
  it('unwraps shops and users from the super-admin endpoints', async () => {
    const shops = [{ id: 'shop-1', name: 'Main Shop', slug: 'main', settings: {}, is_active: true }];
    const users = [{ id: 'user-1', firebase_uid: 'firebase-1', role: 'customer', preferred_language: 'en' }];
    const fetchMock = response({ shops });
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200,
      json: async () => ({ success: true, data: { shops }, error: null }) });
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200,
      json: async () => ({ success: true, data: { users }, error: null }) });
    vi.stubGlobal('fetch', fetchMock);

    expect((await superAdminApi.getShops()).data).toEqual(shops);
    expect((await superAdminApi.getUsers()).data).toEqual(users);
    expect(fetchMock).toHaveBeenNthCalledWith(1, 'http://localhost:8080/api/super-admin/shops',
      expect.objectContaining({ method: 'GET', headers: expect.objectContaining({ Authorization: 'Bearer test-token' }) }));
  });

  it('omits settings on edit so the server preserves them, and sends a deliberate assignment action', async () => {
    const fetchMock = response({ id: 'shop-1' });
    vi.stubGlobal('fetch', fetchMock);
    const shop = {
      name: 'Main Shop', slug: 'main', city: 'Pune', address: 'Market Road', pincode: '411001',
      whatsapp_number: '9876543210', is_active: true,
    };

    await superAdminApi.updateShop('shop-1', shop);
    await superAdminApi.updateShopUser('shop-1', 'user-1', 'assign');

    expect(fetchMock).toHaveBeenNthCalledWith(1, 'http://localhost:8080/api/super-admin/shops/shop-1',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify(shop) }));
    expect(fetchMock).toHaveBeenNthCalledWith(2, 'http://localhost:8080/api/super-admin/shop-users',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ shop_id: 'shop-1', user_id: 'user-1', action: 'assign' }) }));
  });
});
