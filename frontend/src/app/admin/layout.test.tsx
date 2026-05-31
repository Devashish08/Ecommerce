import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminLayout from './layout';
import { useAuthStore } from '@/store';
import type { User } from '@/types';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin',
  useRouter: () => ({
    push,
  }),
}));

const adminUser: User = {
  id: 'user-1',
  firebase_uid: 'firebase-1',
  role: 'shop_admin',
  preferred_language: 'en',
  created_at: '',
  updated_at: '',
};

const customerUser: User = {
  ...adminUser,
  role: 'customer',
};

describe('admin layout auth gate', () => {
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

  it('renders admin content for an authenticated shop admin', () => {
    useAuthStore.setState({
      user: adminUser,
      firebaseUser: { uid: 'firebase-1' } as never,
      adminShops: [{ id: 'shop-1', slug: 'main', name: 'Main Shop', role: 'admin' }],
      isAuthenticated: true,
      isLoading: false,
      error: null,
    });

    render(
      <AdminLayout>
        <div>Admin dashboard content</div>
      </AdminLayout>
    );

    expect(screen.getByText('Admin dashboard content')).toBeTruthy();
  });

  it('shows the login gate for unauthenticated admin refresh state', () => {
    useAuthStore.setState({
      user: null,
      firebaseUser: null,
      adminShops: [],
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });

    render(
      <AdminLayout>
        <div>Admin dashboard content</div>
      </AdminLayout>
    );

    expect(screen.getByText('Please log in to access the admin panel.')).toBeTruthy();
    expect(screen.queryByText('Admin dashboard content')).toBeNull();
  });

  it('preserves the admin path when sending unauthenticated users to login', () => {
    useAuthStore.setState({
      user: null,
      firebaseUser: null,
      adminShops: [],
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });

    render(
      <AdminLayout>
        <div>Admin dashboard content</div>
      </AdminLayout>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Go to Login' }));

    expect(push).toHaveBeenCalledWith('/auth/login?redirect=%2Fadmin');
  });

  it('blocks authenticated non-admin users', () => {
    useAuthStore.setState({
      user: customerUser,
      firebaseUser: { uid: 'firebase-1' } as never,
      adminShops: [],
      isAuthenticated: true,
      isLoading: false,
      error: null,
    });

    render(
      <AdminLayout>
        <div>Admin dashboard content</div>
      </AdminLayout>
    );

    expect(screen.getByText("You don't have permission to access the admin panel.")).toBeTruthy();
    expect(screen.queryByText('Admin dashboard content')).toBeNull();
  });
});
