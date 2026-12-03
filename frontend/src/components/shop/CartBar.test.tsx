import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CartBar } from './CartBar';
import { useCartStore } from '@/store';

let pathname = '/main';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));
vi.mock('@/lib/firebase', () => ({ onAuthChange: vi.fn(), logOut: vi.fn() }));

const item = (quantity: number) => ({ id: `item-${quantity}`, quantity, line_total: 0, attributes: {}, product: {} as never });

afterEach(() => {
  cleanup();
  pathname = '/main';
  useCartStore.setState({ items: [], subtotal: 0 });
});

it('is absent while the cart is empty', () => {
  render(<CartBar shopSlug="main" />);
  expect(screen.queryByRole('link')).toBeNull();
});

it('shows the item count and total and opens the cart', () => {
  useCartStore.setState({ items: [item(2), item(1)], subtotal: 19500 });
  render(<CartBar shopSlug="main" />);

  const link = screen.getByRole('link');
  expect(link.getAttribute('href')).toBe('/main/cart');
  expect(link.textContent).toContain('3 items · ₹195');
  expect(link.textContent).toContain('View cart');
});

it.each(['/main/cart', '/main/checkout', '/main/orders/order-1', '/main/product/tea'])('stays out of the way on %s', (path) => {
  pathname = path;
  useCartStore.setState({ items: [item(1)], subtotal: 6500 });
  render(<CartBar shopSlug="main" />);
  expect(screen.queryByRole('link')).toBeNull();
});
