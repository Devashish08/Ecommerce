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
import { closeOwnerShopView, openOwnerShopView, ownerShopView } from '@/lib/ownerShopView';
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
  const user = {
    id: 'user-1', firebase_uid: 'firebase-1', role: 'shop_admin' as const,
    preferred_language: 'en', created_at: '', updated_at: '',
  };

  it.each(['NETWORK_ERROR', 'AUTH_UNAVAILABLE', 'REQUEST_FAILED', 'RATE_LIMITED'])(
    'keeps the verified session on transient %s and reports failure', async (code) => {
      useAuthStore.setState({ user, firebaseUser: { uid: 'firebase-1' } as never,
        isAuthenticated: true, adminShops: [{ id: 'shop-1', slug: 'main', name: 'Main Shop' }] });
      vi.mocked(userApi.verifyToken).mockResolvedValue({ success: false, data: null,
        error: { code, message: 'Please retry verification' } });
      expect(await useAuthStore.getState().syncUser()).toBe(false);
      expect(useAuthStore.getState().user).toEqual(user);
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().adminShops).toHaveLength(1);
      expect(useAuthStore.getState().error).toBe('Please retry verification');
    }
  );

  it('clears a definitively invalid session', async () => {
    useAuthStore.setState({ user, firebaseUser: { uid: 'firebase-1' } as never, isAuthenticated: true });
    vi.mocked(userApi.verifyToken).mockResolvedValue({ success: false, data: null,
      error: { code: 'UNAUTHORIZED', message: 'Sign in again' } });
    expect(await useAuthStore.getState().syncUser()).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('does not restore an old user after sign-out during verification', async () => {
    let resolve!: (value: Awaited<ReturnType<typeof userApi.verifyToken>>) => void;
    vi.mocked(userApi.verifyToken).mockReturnValue(new Promise((done) => { resolve = done; }));
    useAuthStore.setState({ firebaseUser: { uid: 'firebase-1' } as never });
    const pending = useAuthStore.getState().syncUser();
    useAuthStore.setState({ firebaseUser: null });
    resolve({ success: true, data: { user, admin_shops: [] }, error: null });
    await pending;
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('does not preserve another user on a failed verification', async () => {
    useAuthStore.setState({ user, firebaseUser: { uid: 'firebase-2' } as never, isAuthenticated: true });
    vi.mocked(userApi.verifyToken).mockResolvedValue({ success: false, data: null,
      error: { code: 'NETWORK_ERROR', message: 'Offline' } });
    await useAuthStore.getState().syncUser();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('coalesces concurrent verification for the same Firebase session', async () => {
    vi.mocked(userApi.verifyToken).mockResolvedValue({ success: true, data: { user, admin_shops: [] }, error: null });
    useAuthStore.setState({ firebaseUser: { uid: 'firebase-1' } as never });
    const results = await Promise.all([useAuthStore.getState().syncUser(), useAuthStore.getState().syncUser()]);
    expect(results).toEqual([true, true]);
    expect(userApi.verifyToken).toHaveBeenCalledTimes(1);
  });

  it('verifies a new sign-in even when Firebase reuses a user object, and ignores the earlier result', async () => {
    let callback!: (user: unknown) => Promise<void>;
    vi.mocked(onAuthChange).mockImplementation((next) => { callback = next as typeof callback; return vi.fn(); });
    const responses: ((value: Awaited<ReturnType<typeof userApi.verifyToken>>) => void)[] = [];
    vi.mocked(userApi.verifyToken).mockImplementation(() => new Promise((resolve) => { responses.push(resolve); }));
    const cleanup = useAuthStore.getState().initAuth();
    const firebaseUser = { uid: 'firebase-1' };
    const first = callback(firebaseUser);
    await callback(null);
    const second = callback(firebaseUser);
    const calls = responses.length;
    responses[0]({ success: true, data: { user, admin_shops: [] }, error: null });
    await first;
    const staleUser = useAuthStore.getState().user;
    responses[1]?.({ success: true, data: { user: { ...user, role: 'customer' }, admin_shops: [] }, error: null });
    await second;
    cleanup();
    expect(calls).toBe(2);
    expect(staleUser).toBeNull();
    expect(useAuthStore.getState().user?.role).toBe('customer');
  });

  it('shares one auth listener and releases it on cleanup', () => {
    const unsubscribe = vi.fn();
    vi.mocked(onAuthChange).mockReturnValue(unsubscribe);
    const first = useAuthStore.getState().initAuth();
    const second = useAuthStore.getState().initAuth();
    second();
    expect(unsubscribe).not.toHaveBeenCalled();
    first();
    expect(onAuthChange).toHaveBeenCalledTimes(1);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
  it('clears local user state when no Firebase user exists', async () => {
    useAuthStore.setState({
      ...emptyAuthState,
      error: 'Old verification error',
      errorCode: 'AUTH_UNAVAILABLE',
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
    expect(useAuthStore.getState().error).toBeNull();
    expect(useAuthStore.getState().errorCode).toBeNull();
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

  it('closes the shop of the platform owner on logout, so the next account in this tab starts without it', async () => {
    vi.mocked(firebaseLogout).mockResolvedValue(undefined);
    openOwnerShopView({ id: '10000000-0000-0000-0000-0000000000bb', name: 'Main Shop', slug: 'main' });

    await useAuthStore.getState().logout();

    expect(ownerShopView()).toBeNull();
  });

  it('keeps the shop of the platform owner open when the sign-out fails', async () => {
    vi.mocked(firebaseLogout).mockRejectedValue(new Error('offline'));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const shop = { id: '10000000-0000-0000-0000-0000000000bb', name: 'Main Shop', slug: 'main' };
    openOwnerShopView(shop);

    await useAuthStore.getState().logout();

    expect(ownerShopView()).toEqual(shop);
    closeOwnerShopView();
    logged.mockRestore();
  });
});
