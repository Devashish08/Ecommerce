import { afterEach, describe, expect, it, vi } from 'vitest';

// React's cache() works only inside a server render; outside it would throw.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T,>(fn: T) => fn,
}));

function answerWithShop() {
  return vi.fn().mockResolvedValue({
    status: 200,
    ok: true,
    json: async () => ({ success: true, data: { slug: 'green-grocery' } }),
  });
}

describe('server API address', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('calls the API beside the site when an internal address is set', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://shop.example.test/api');
    vi.stubEnv('API_INTERNAL_URL', 'http://127.0.0.1:8081/api');
    const fetchMock = answerWithShop();
    vi.stubGlobal('fetch', fetchMock);

    const { fetchShop } = await import('./serverApi');
    await fetchShop('green-grocery');

    expect(fetchMock.mock.calls[0][0]).toBe('http://127.0.0.1:8081/api/shops/green-grocery');
  });

  it('calls the public API address when there is no internal one', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.test/api');
    vi.stubEnv('API_INTERNAL_URL', '');
    const fetchMock = answerWithShop();
    vi.stubGlobal('fetch', fetchMock);

    const { fetchShop } = await import('./serverApi');
    await fetchShop('green-grocery');

    expect(fetchMock.mock.calls[0][0]).toBe('https://api.example.test/api/shops/green-grocery');
  });
});
