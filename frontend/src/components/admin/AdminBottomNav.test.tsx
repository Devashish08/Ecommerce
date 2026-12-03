import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminBottomNav } from './AdminBottomNav';

let pathname = '/admin/orders/order-1';
vi.mock('next/navigation', () => ({ usePathname: () => pathname, useRouter: () => ({ push: vi.fn() }) }));

describe('AdminBottomNav', () => {
  afterEach(() => { cleanup(); pathname = '/admin/orders/order-1'; });

  it('marks the section of the open page and shows how many orders wait', () => {
    render(<AdminBottomNav pendingOrders={3} onMore={vi.fn()} />);
    const nav = screen.getByRole('navigation', { name: 'Admin sections' });
    const orders = within(nav).getByRole('link', { name: /Orders/ });
    expect(orders.getAttribute('aria-current')).toBe('page');
    expect(orders.getAttribute('href')).toBe('/admin/orders');
    expect(within(orders).getByText('3 orders wait for you')).toBeTruthy();
    expect(within(nav).getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBeNull();
  });

  it('shows no badge when no order waits or the number is not known yet', () => {
    pathname = '/admin';
    const view = render(<AdminBottomNav pendingOrders={0} onMore={vi.fn()} />);
    expect(screen.queryByText(/wait for you|waits for you/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBe('page');
    view.rerender(<AdminBottomNav pendingOrders={null} onMore={vi.fn()} />);
    expect(screen.queryByText(/wait for you|waits for you/)).toBeNull();
  });

  it('opens the full menu from More', () => {
    const onMore = vi.fn();
    render(<AdminBottomNav pendingOrders={1} onMore={onMore} />);
    expect(screen.getByText('1 order waits for you')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(onMore).toHaveBeenCalledTimes(1);
  });
});
