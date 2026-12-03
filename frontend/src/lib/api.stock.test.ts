import { afterEach, expect, it, vi } from 'vitest';
import { adminApi } from './api';

vi.mock('./firebase', () => ({ getIdToken: vi.fn().mockResolvedValue('test-token') }));

afterEach(() => { vi.unstubAllGlobals(); });

it('patches the stock of a product with one of set or add', async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200,
    json: async () => ({ success: true, data: { id: 'product-1', stock: 4 }, error: null }) });
  vi.stubGlobal('fetch', fetchMock);

  expect((await adminApi.changeProductStock('product-1', { delta: -1 })).data).toEqual({ id: 'product-1', stock: 4 });
  await adminApi.changeProductStock('product-1', { stock: 0 });

  expect(fetchMock).toHaveBeenNthCalledWith(1, 'http://localhost:8080/api/admin/products/product-1/stock',
    expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ delta: -1 }) }));
  expect(fetchMock).toHaveBeenNthCalledWith(2, 'http://localhost:8080/api/admin/products/product-1/stock',
    expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ stock: 0 }) }));
});
