import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { fetchShop } from '@/lib/serverApi';
import type { Shop } from '@/types';

vi.mock('@/lib/serverApi', () => ({ fetchShop: vi.fn() }));

const get = (file: string) => GET(new Request(`http://localhost/manifests/${file}`), { params: Promise.resolve({ file }) });

describe('install manifests', () => {
  afterEach(() => { vi.resetAllMocks(); vi.restoreAllMocks(); });

  it('gives a shop its own installable app that opens at the shop', async () => {
    vi.mocked(fetchShop).mockResolvedValue({ id: 's', name: 'Green Grocery', slug: 'green-grocery', settings: { short_description: 'Fresh daily' } } as Shop);

    const response = await get('green-grocery.webmanifest');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/manifest+json');
    expect(fetchShop).toHaveBeenCalledWith('green-grocery');
    const manifest = await response.json();
    expect(manifest).toMatchObject({
      id: '/green-grocery', name: 'Green Grocery', start_url: '/green-grocery', scope: '/',
      display: 'standalone', description: 'Fresh daily',
    });
    expect(manifest.icons.map((icon: { src: string }) => icon.src)).toContain('/icons/icon-512.png');
  });

  it('opens the admin area and the shop list from their own manifests without asking the API', async () => {
    const admin = await (await get('admin.webmanifest')).json();
    const site = await (await get('_site.webmanifest')).json();

    expect(admin).toMatchObject({ id: '/admin', start_url: '/admin' });
    expect(site).toMatchObject({ id: '/', start_url: '/' });
    expect(fetchShop).not.toHaveBeenCalled();
  });

  it('answers 404 for a shop that does not exist and for a name that is not a manifest', async () => {
    vi.mocked(fetchShop).mockResolvedValue(null);

    expect((await get('gone.webmanifest')).status).toBe(404);
    expect((await get('green-grocery.json')).status).toBe(404);
    expect((await get('Bad Name.webmanifest')).status).toBe(404);
  });

  it('answers 502, not an empty manifest, when the API does not answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(fetchShop).mockRejectedValue(new Error('API answered 503'));

    expect((await get('green-grocery.webmanifest')).status).toBe(502);
  });
});
