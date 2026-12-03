import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShareShopCard } from './ShareShopCard';

const link = `${window.location.origin}/main-shop`;

function withClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
}

describe('ShareShopCard', () => {
  afterEach(() => { cleanup(); });

  it('shows the shop link and a WhatsApp message that carries the shop name and the link', () => {
    render(<ShareShopCard shopName="Main Shop" shopSlug="main-shop" />);

    expect(screen.getByText(link)).toBeTruthy();
    const href = screen.getByRole('link', { name: 'Share on WhatsApp' }).getAttribute('href');
    expect(href).toBe(`https://wa.me/?text=${encodeURIComponent(`Order from Main Shop on your phone: ${link}`)}`);
    expect(screen.getByRole('link', { name: 'QR code for your counter' }).getAttribute('href')).toBe('/admin/qr');
  });

  it('copies the link and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    withClipboard(writeText);
    render(<ShareShopCard shopName="Main Shop" shopSlug="main-shop" />);

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy link' })); });

    expect(writeText).toHaveBeenCalledWith(link);
    expect(screen.getByRole('button', { name: 'Link copied' })).toBeTruthy();
  });

  it('says that the copy failed and leaves the link on the screen', async () => {
    withClipboard(vi.fn().mockRejectedValue(new Error('denied')));
    render(<ShareShopCard shopName="Main Shop" shopSlug="main-shop" />);

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy link' })); });

    expect(screen.getByRole('alert').textContent).toBe('Could not copy the link. Press and hold the link to copy it.');
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
    expect(screen.getByText(link)).toBeTruthy();
  });
});
