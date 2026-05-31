import { Suspense } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CartPage from './page';
import { useCartStore } from '@/store';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));

describe('shop cart page', () => {
  afterEach(() => {
    vi.clearAllMocks();
    useCartStore.setState({
      items: [],
      shopSlug: null,
      isLoading: false,
      isSyncing: false,
      error: null,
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
