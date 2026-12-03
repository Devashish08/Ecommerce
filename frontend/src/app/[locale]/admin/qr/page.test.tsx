import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ShopQrPage from './page';

let adminShops: { id: string; name: string; slug: string }[] = [];
vi.mock('@/store', () => ({
  useAuthStore: (select: (state: { adminShops: typeof adminShops }) => unknown) => select({ adminShops }),
}));

const link = `${window.location.origin}/main-shop`;

describe('shop QR page', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('shows the shop name, a code of the shop link and the link itself', () => {
    adminShops = [{ id: 'shop-1', name: 'Main Shop', slug: 'main-shop' }];
    render(<ShopQrPage />);

    expect(screen.getByText('Main Shop')).toBeTruthy();
    expect(screen.getByTitle(`QR code of ${link}`).closest('svg')).toBeTruthy();
    expect(screen.getByText('Scan to order from your phone')).toBeTruthy();
    expect(screen.getByText(link)).toBeTruthy();
  });

  it('prints the sheet from its button', () => {
    adminShops = [{ id: 'shop-1', name: 'Main Shop', slug: 'main-shop' }];
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(<ShopQrPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Print' }));

    expect(print).toHaveBeenCalledTimes(1);
  });

  it('shows nothing before the shop of the administrator is known', () => {
    adminShops = [];
    const { container } = render(<ShopQrPage />);

    expect(container.textContent).toBe('');
  });
});
