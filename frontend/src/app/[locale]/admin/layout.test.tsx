import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminLayout from './layout';
import { adminApi } from '@/lib/api';
import { closeOwnerShopView, openOwnerShopView, ownerShopView } from '@/lib/ownerShopView';
import { useAuthStore } from '@/store';
import type { User } from '@/types';

const push = vi.fn();
const replace = vi.fn();
const defaultSyncUser = useAuthStore.getState().syncUser;

// The admin frame asks for the number of waiting orders; these tests are about the sign-in gate.
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  adminApi: {
    getOrders: vi.fn(async () => ({
      success: true,
      data: { items: [], pagination: { page: 1, limit: 1, total: 2, total_pages: 2 } },
      error: null,
    })),
  },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin',
  useRouter: () => ({
    push,
    replace,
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

const superAdminUser: User = {
  ...adminUser,
  role: 'super_admin',
};

describe('admin layout auth gate', () => {
  afterEach(() => {
    push.mockClear();
    replace.mockClear();
    closeOwnerShopView();
    useAuthStore.setState({
      user: null,
      firebaseUser: null,
      adminShops: [],
      isAuthenticated: false,
      isLoading: false,
      error: null,
      errorCode: null,
      syncUser: defaultSyncUser,
    });
  });

  it('renders admin content for an authenticated shop admin', () => {
    useAuthStore.setState({
      user: adminUser,
      firebaseUser: { uid: 'firebase-1' } as never,
      adminShops: [{ id: 'shop-1', slug: 'main', name: 'Main Shop' }],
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

  it('names the shop, links to its storefront and shows the waiting orders', async () => {
    useAuthStore.setState({
      user: adminUser,
      firebaseUser: { uid: 'firebase-1' } as never,
      adminShops: [{ id: 'shop-1', slug: 'main', name: 'Main Shop' }],
      isAuthenticated: true,
      isLoading: false,
      error: null,
    });

    render(
      <AdminLayout>
        <div>Admin dashboard content</div>
      </AdminLayout>
    );

    expect(screen.getAllByText('Main Shop').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'View shop' }).getAttribute('href')).toBe('/main');
    // The number shows on the Orders entry of the side menu and of the phone navigation.
    expect(await screen.findAllByText('2 orders wait for you')).toHaveLength(2);
    // jsdom trims the title, and this test page has no title of its own.
    await waitFor(() => expect(document.title).toBe('(2)'));
  });

  it('does not ask for orders before the visitor is a verified shop administrator', () => {
    vi.mocked(adminApi.getOrders).mockClear();
    render(
      <AdminLayout>
        <div>Admin dashboard content</div>
      </AdminLayout>
    );

    expect(screen.getByText('Please log in to access the admin panel.')).toBeTruthy();
    expect(adminApi.getOrders).not.toHaveBeenCalled();
  });

  it('redirects a super admin to the platform workspace', async () => {
    useAuthStore.setState({
      user: superAdminUser,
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

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/super-admin'));
    expect(screen.queryByText('Admin dashboard content')).toBeNull();
  });

  it('lets a super admin work in the shop opened from the platform workspace, and says so', async () => {
    openOwnerShopView({ id: '10000000-0000-0000-0000-0000000000bb', slug: 'second', name: 'Second Shop' });
    useAuthStore.setState({
      user: superAdminUser,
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

    expect(screen.getByText('Admin dashboard content')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('You work in Second Shop as the platform owner. Each change is recorded under your name.');
    expect(screen.getByRole('link', { name: 'View shop' }).getAttribute('href')).toBe('/second');
    expect(replace).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Back to platform' }));

    expect(ownerShopView()).toBeNull();
    expect(push).toHaveBeenCalledWith('/super-admin');
    await waitFor(() => expect(screen.queryByText('Admin dashboard content')).toBeNull());
  });

  it('shows a shop admin the assigned shop, whatever shop this tab had open before', () => {
    openOwnerShopView({ id: '10000000-0000-0000-0000-0000000000bb', slug: 'second', name: 'Second Shop' });
    useAuthStore.setState({
      user: adminUser,
      firebaseUser: { uid: 'firebase-1' } as never,
      adminShops: [{ id: 'shop-1', slug: 'main', name: 'Main Shop' }],
      isAuthenticated: true,
      isLoading: false,
      error: null,
    });

    render(
      <AdminLayout>
        <div>Admin dashboard content</div>
      </AdminLayout>
    );

    expect(screen.getByRole('link', { name: 'View shop' }).getAttribute('href')).toBe('/main');
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByText('Second Shop')).toBeNull();
  });

  it('does not open the admin area for a customer in a tab that had a shop open', () => {
    openOwnerShopView({ id: '10000000-0000-0000-0000-0000000000bb', slug: 'second', name: 'Second Shop' });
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

  it('shows a retryable verification failure to a Firebase session instead of a login gate', async () => {
    const syncUser = vi.fn().mockResolvedValue(false);
    useAuthStore.setState({
      user: null,
      firebaseUser: { uid: 'firebase-1' } as never,
      adminShops: [],
      isAuthenticated: false,
      isLoading: false,
      error: 'Could not verify sign-in. Please retry.',
      errorCode: 'NETWORK_ERROR',
      syncUser,
    });

    render(
      <AdminLayout>
        <div>Admin dashboard content</div>
      </AdminLayout>
    );

    expect(screen.getByText('Could not verify sign-in. Please retry.')).toBeTruthy();
    expect(screen.queryByText('Please log in to access the admin panel.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(syncUser).toHaveBeenCalledOnce();
  });

  it('keeps retry feedback visible while a retry clears the store error', async () => {
    let resolveRetry: ((result: boolean) => void) | undefined;
    const syncUser = vi.fn().mockImplementation(() => {
      useAuthStore.setState({ error: null, errorCode: null });
      return new Promise<boolean>((resolve) => {
        resolveRetry = resolve;
      });
    });
    useAuthStore.setState({
      user: null,
      firebaseUser: { uid: 'firebase-1' } as never,
      adminShops: [],
      isAuthenticated: false,
      isLoading: false,
      error: 'Could not verify sign-in. Please retry.',
      errorCode: 'NETWORK_ERROR',
      syncUser,
    });

    render(
      <AdminLayout>
        <div>Admin dashboard content</div>
      </AdminLayout>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(screen.getByText('Could not verify sign-in. Please retry.')).toBeTruthy();
    expect(screen.queryByText('Please log in to access the admin panel.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Retrying...' }).hasAttribute('disabled')).toBe(true);

    await act(async () => {
      useAuthStore.setState({ error: 'Your session expired. Please sign in again.', errorCode: 'UNAUTHORIZED' });
      resolveRetry?.(false);
    });
    await waitFor(() => {
      expect(screen.getByText('Please log in to access the admin panel.')).toBeTruthy();
    });
  });

  it('keeps a verified admin on the panel when a later verification is temporarily unavailable', () => {
    useAuthStore.setState({
      user: adminUser,
      firebaseUser: { uid: 'firebase-1' } as never,
      adminShops: [{ id: 'shop-1', slug: 'main', name: 'Main Shop' }],
      isAuthenticated: true,
      isLoading: false,
      error: 'Could not verify sign-in. Please retry.',
      errorCode: 'NETWORK_ERROR',
    });

    render(
      <AdminLayout>
        <div>Admin dashboard content</div>
      </AdminLayout>
    );

    expect(screen.getByText('Admin dashboard content')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try Again' })).toBeNull();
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
