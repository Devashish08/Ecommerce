import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, getGuestOrderToken, setGuestOrderToken, shopApi } from './api';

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

