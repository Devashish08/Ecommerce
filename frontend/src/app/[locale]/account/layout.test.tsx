import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AccountLayout from './layout';
import { useAuthStore } from '@/store';
import type { User } from '@/types';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => '/account/orders',
  useRouter: () => ({
    push,
  }),
}));

const customerUser: User = {
  id: 'user-1',
  firebase_uid: 'firebase-1',
  name: 'Jane Customer',
  email: 'jane@example.com',
  role: 'customer',
  preferred_language: 'en',
  created_at: '',
  updated_at: '',
};

describe('account layout auth state', () => {
  afterEach(() => {
    push.mockClear();
    useAuthStore.setState({
      user: null,
      firebaseUser: null,
      adminShops: [],
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });
  });

  it('redirects unauthenticated account refresh state to login', async () => {
    useAuthStore.setState({
      user: null,
      firebaseUser: null,
      adminShops: [],
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });

    render(
      <AccountLayout>
        <div>Account content</div>
      </AccountLayout>
    );

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith('/auth/login?redirect=%2Faccount%2Forders');
    });
    expect(screen.queryByText('Account content')).toBeNull();
  });

  it('renders account content after authenticated refresh state is restored', () => {
    useAuthStore.setState({
      user: customerUser,
      firebaseUser: { uid: 'firebase-1' } as never,
      adminShops: [],
      isAuthenticated: true,
      isLoading: false,
      error: null,
    });

    render(
      <AccountLayout>
        <div>Account content</div>
      </AccountLayout>
    );

    expect(screen.getByText('Account content')).toBeTruthy();
    expect(screen.getAllByText('Jane Customer').length).toBeGreaterThan(0);
  });
});
