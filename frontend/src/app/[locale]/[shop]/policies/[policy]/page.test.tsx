import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PolicyPage from './page';
import { fetchShop } from '@/lib/serverApi';
import type { Shop } from '@/types';

vi.mock('@/lib/serverApi', () => ({ fetchShop: vi.fn() }));

const shop = (settings: Shop['settings']) => ({ id: 'shop-1', name: 'Main Shop', slug: 'main', settings }) as Shop;

describe('policy route', () => {
  afterEach(() => { cleanup(); vi.resetAllMocks(); });

  it('renders the privacy policy for a shop route', async () => {
    const element = await PolicyPage({
      params: Promise.resolve({ shop: 'main', policy: 'privacy' }),
    });

    render(element);

    expect(screen.getByRole('heading', { name: 'Privacy Policy' })).toBeTruthy();
    expect(screen.queryByText('/main')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Questions and Corrections' })).toBeTruthy();
    expect(fetchShop).not.toHaveBeenCalled();
  });

  it("shows the shop's own refund note above the general refund policy", async () => {
    vi.mocked(fetchShop).mockResolvedValue(shop({ refund_policy_note: 'Fresh items: tell us the same day.\nPacked items: within 3 days.' }));

    render(await PolicyPage({ params: Promise.resolve({ shop: 'main', policy: 'refund' }) }));

    expect(fetchShop).toHaveBeenCalledWith('main');
    expect(screen.getByRole('heading', { name: 'Refund note from Main Shop' })).toBeTruthy();
    expect(screen.getByText(/Fresh items: tell us the same day\./)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Refund and Return Policy' })).toBeTruthy();
  });

  it('shows only the general refund policy when the shop wrote no note', async () => {
    vi.mocked(fetchShop).mockResolvedValue(shop({ refund_policy_note: '   ' }));

    render(await PolicyPage({ params: Promise.resolve({ shop: 'main', policy: 'refund' }) }));

    expect(screen.getByRole('heading', { name: 'Refund and Return Policy' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /Refund note from/ })).toBeNull();
  });
});
