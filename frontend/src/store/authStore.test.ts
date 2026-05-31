import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/firebase', () => ({
  onAuthChange: vi.fn(),
  logOut: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  userApi: {
    verifyToken: vi.fn(),
  },
}));

import { userApi } from '@/lib/api';
import { logOut as firebaseLogout, onAuthChange } from '@/lib/firebase';
import { useAuthStore } from './authStore';

const emptyAuthState = {
  user: null,
  firebaseUser: null,
  adminShops: [],
  isAuthenticated: false,
  isLoading: false,
  error: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState(emptyAuthState);
});

describe('auth store', () => {
  it('clears local user state when no Firebase user exists', async () => {
    useAuthStore.setState({
      ...emptyAuthState,
      user: {
        id: 'user-1',
        firebase_uid: 'firebase-1',
        role: 'customer',
        preferred_language: 'en',
        created_at: '',
        updated_at: '',
      },
      isAuthenticated: true,
    });

    await useAuthStore.getState().syncUser();

    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('syncs Firebase user to backend user and admin shops', async () => {
    vi.mocked(userApi.verifyToken).mockResolvedValue({
      success: true,
      data: {
        user: {
          id: 'user-1',
          firebase_uid: 'firebase-1',
          role: 'shop_admin',
          preferred_language: 'en',
          created_at: '',
          updated_at: '',
        },
        admin_shops: [{ id: 'shop-1', slug: 'main', name: 'Main Shop' }],
      },
      error: null,
    });
    useAuthStore.setState({
      ...emptyAuthState,
      firebaseUser: { uid: 'firebase-1' } as never,
    });

    await useAuthStore.getState().syncUser();

    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().user?.role).toBe('shop_admin');
    expect(useAuthStore.getState().adminShops).toEqual([{ id: 'shop-1', slug: 'main', name: 'Main Shop' }]);
  });

  it('restores a logged-in user when global auth initializes', async () => {
    let authCallback: ((user: unknown) => void | Promise<void>) | undefined;
    const unsubscribe = vi.fn();
    vi.mocked(onAuthChange).mockImplementation((callback) => {
      authCallback = callback as (user: unknown) => void | Promise<void>;
      return unsubscribe;
    });
    vi.mocked(userApi.verifyToken).mockResolvedValue({
      success: true,
      data: {
        user: {
          id: 'user-1',
          firebase_uid: 'firebase-1',
          role: 'shop_admin',
          preferred_language: 'en',
          created_at: '',
          updated_at: '',
        },
        admin_shops: [{ id: 'shop-1', slug: 'main', name: 'Main Shop' }],
      },
      error: null,
    });

    const cleanup = useAuthStore.getState().initAuth();
    await authCallback?.({ uid: 'firebase-1' });

    expect(userApi.verifyToken).toHaveBeenCalled();
    expect(useAuthStore.getState().isLoading).toBe(false);
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().user?.role).toBe('shop_admin');

    cleanup();
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('clears auth state on logout', async () => {
    vi.mocked(firebaseLogout).mockResolvedValue(undefined);
    useAuthStore.setState({
      ...emptyAuthState,
      user: {
        id: 'user-1',
        firebase_uid: 'firebase-1',
        role: 'customer',
        preferred_language: 'en',
        created_at: '',
        updated_at: '',
      },
      isAuthenticated: true,
    });

    await useAuthStore.getState().logout();

    expect(firebaseLogout).toHaveBeenCalled();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });
});
