import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HomePage from './page';
import { shopApi } from '@/lib/api';

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock('@/lib/api', () => ({
  shopApi: {
    listShops: vi.fn(),
  },
}));

describe('shop directory', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('lists active shops without developer or admin links', async () => {
    vi.mocked(shopApi.listShops).mockResolvedValue({
      success: true,
      data: [
        { id: 'shop-1', name: 'Corner Store', slug: 'corner-store', city: 'Pune' },
        { id: 'shop-2', name: 'Stationery House', slug: 'stationery-house', city: 'Mysuru' },
      ],
      error: null,
    });

    const { container } = render(<HomePage />);

    expect(await screen.findByRole('heading', { name: 'Choose a shop' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Corner Store/ }).getAttribute('href')).toBe('/corner-store');
    expect(screen.getByRole('link', { name: /Stationery House/ }).getAttribute('href')).toBe('/stationery-house');
    expect(screen.getByText('Pune')).toBeTruthy();
    expect(screen.getByText('Mysuru')).toBeTruthy();
    expect(screen.getByText('Browse local shops and see what is available.')).toBeTruthy();
    expect(screen.queryByText(/accepting online orders/i)).toBeNull();
    expect(container.querySelector('a[href="/green-grocery"]')).toBeNull();
    expect(container.querySelector('a[href="/admin"]')).toBeNull();
    expect(screen.queryByText(/demo/i)).toBeNull();
  });

  it('shows a loading state while shops are requested', () => {
    vi.mocked(shopApi.listShops).mockReturnValue(new Promise(() => {}));

    render(<HomePage />);

    expect(screen.getByRole('status').textContent).toContain('Loading shops');
  });

  it('retries a failed request', async () => {
    vi.mocked(shopApi.listShops)
      .mockResolvedValueOnce({
        success: false,
        data: null,
        error: { code: 'DB_ERROR', message: 'Directory unavailable' },
      })
      .mockResolvedValueOnce({
        success: true,
        data: [{ id: 'shop-1', name: 'Corner Store', slug: 'corner-store', city: 'Pune' }],
        error: null,
      });

    render(<HomePage />);

    expect((await screen.findByRole('alert')).textContent).toContain('Directory unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByRole('link', { name: /Corner Store/ })).toBeTruthy();
    expect(shopApi.listShops).toHaveBeenCalledTimes(2);
  });

  it('shows a useful empty state', async () => {
    vi.mocked(shopApi.listShops).mockResolvedValue({ success: true, data: [], error: null });

    render(<HomePage />);

    expect(await screen.findByRole('heading', { name: 'No shops available' })).toBeTruthy();
    expect(screen.getByText('Please check back soon.')).toBeTruthy();
  });
});
