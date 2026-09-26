import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SuperAdminPage from './page';
import { useAuthStore } from '@/store';
import type { User } from '@/types';

const push = vi.fn();
const replace = vi.fn();
const defaultSyncUser = useAuthStore.getState().syncUser;

vi.mock('next/navigation', () => ({
  usePathname: () => '/super-admin',
  useRouter: () => ({ push, replace }),
}));
vi.mock('@/components/super-admin/SuperAdminWorkspace', () => ({
  SuperAdminWorkspace: () => <div>Platform workspace</div>,
}));

const baseUser: User = { id: 'user-1', firebase_uid: 'firebase-1', role: 'customer', preferred_language: 'en', created_at: '', updated_at: '' };

describe('super admin route gate', () => {
  afterEach(() => {
    push.mockClear();
    replace.mockClear();
    useAuthStore.setState({ user: null, firebaseUser: null, adminShops: [], isAuthenticated: false, isLoading: false, error: null, errorCode: null, syncUser: defaultSyncUser });
  });

  it('waits while auth initializes', () => {
    useAuthStore.setState({ isLoading: true });
    render(<SuperAdminPage />);
    expect(screen.queryByText('Access Denied')).toBeNull();
    expect(screen.queryByText('Platform workspace')).toBeNull();
  });

  it('sends unauthenticated visitors to login only after initialization', () => {
    render(<SuperAdminPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Go to Login' }));
    expect(push).toHaveBeenCalledWith('/auth/login?redirect=%2Fsuper-admin');
  });

  it.each([
    ['customer', 'customer', '/'],
    ['shop admin', 'shop_admin', '/admin'],
  ] as const)('redirects a %s away from the platform workspace', async (_label, role, destination) => {
    useAuthStore.setState({ user: { ...baseUser, role }, firebaseUser: { uid: 'firebase-1' } as never, isAuthenticated: true, isLoading: false });
    render(<SuperAdminPage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith(destination));
    expect(screen.queryByText('Platform workspace')).toBeNull();
  });

  it('admits a verified super admin', () => {
    useAuthStore.setState({ user: { ...baseUser, role: 'super_admin' }, firebaseUser: { uid: 'firebase-1' } as never, isAuthenticated: true, isLoading: false });
    render(<SuperAdminPage />);
    expect(screen.getByText('Platform workspace')).toBeTruthy();
  });

  it('offers retry for a transient verification failure without forcing sign-in', async () => {
    const syncUser = vi.fn().mockResolvedValue(false);
    useAuthStore.setState({ firebaseUser: { uid: 'firebase-1' } as never, isAuthenticated: false, isLoading: false, error: 'Verification is temporarily unavailable', errorCode: 'NETWORK_ERROR', syncUser });
    render(<SuperAdminPage />);
    expect(screen.getByText('Could not verify your sign-in')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Go to Login' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    await act(async () => { await Promise.resolve(); });
    expect(syncUser).toHaveBeenCalledOnce();
  });

  it('shows login after a definitive session expiry', () => {
    useAuthStore.setState({ firebaseUser: { uid: 'firebase-1' } as never, isAuthenticated: false, isLoading: false, error: 'Sign in again', errorCode: 'UNAUTHORIZED' });
    render(<SuperAdminPage />);
    expect(screen.getByRole('button', { name: 'Go to Login' })).toBeTruthy();
  });
});
