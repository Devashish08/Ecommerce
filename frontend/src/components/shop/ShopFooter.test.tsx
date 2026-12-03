import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ShopFooter } from './ShopFooter';
import { useShopStore } from '@/store';

vi.mock('next/navigation', () => ({
  useParams: () => ({ shop: 'main' }),
  usePathname: () => '/main',
  useRouter: () => ({ replace: vi.fn() }),
}));
afterEach(() => useShopStore.setState({ currentShop: null, categories: [] }));
it('keeps shop links local while loading', () => {
  useShopStore.setState({ currentShop: null });
  render(<ShopFooter />);
  expect(screen.getByRole('link', { name: 'Cart' }).getAttribute('href')).toBe('/main/cart');
  expect(screen.getByRole('link', { name: 'Contact Us' }).getAttribute('href')).toBe('/main/contact');
});
it('uses a globally dialable Indian phone link', () => {
  useShopStore.setState({ currentShop: { id: 'shop-1', slug: 'main', name: 'Main Shop', is_active: true, settings: {}, whatsapp_number: '919876543210' } });
  render(<ShopFooter />);
  expect(screen.getByRole('link', { name: '+91 98765 43210' }).getAttribute('href')).toBe('tel:+919876543210');
});
