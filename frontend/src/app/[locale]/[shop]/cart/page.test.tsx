import { Suspense } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CartPage from './page';
import { useCartStore } from '@/store';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));

describe('shop cart page', () => {
  it('explains when merging removed every unavailable guest item', async () => {
    useCartStore.setState({ items: [], shopSlug: 'main', isLoading: false, error: null,
      notice: 'Unavailable items were removed while combining your carts.' });
    await act(async () => { render(<Suspense fallback={null}><CartPage params={Promise.resolve({ shop: 'main' })} /></Suspense>); });
    expect(screen.getByRole('status').textContent).toContain('Unavailable items were removed');
    expect(screen.getByText('Your cart is empty')).toBeTruthy();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    useCartStore.setState({
      items: [],
      shopSlug: null,
      isLoading: false,
      isSyncing: false,
      error: null,
      notice: null,
    });
  });

  it('uses in-app navigation from the empty cart state', async () => {
    useCartStore.setState({
      items: [],
      shopSlug: 'main',
      isLoading: false,
      isSyncing: false,
      error: null,
    });

    await act(async () => {
      render(
        <Suspense fallback={null}>
          <CartPage params={Promise.resolve({ shop: 'main' })} />
        </Suspense>
      );
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Continue Shopping' }));

    expect(push).toHaveBeenCalledWith('/main');
  });
});
