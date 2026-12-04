import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import type { User, AdminShop } from '@/types';
import { FirebaseUser, onAuthChange, logOut as firebaseLogout } from '@/lib/firebase';
import { userApi } from '@/lib/api';
import { closeOwnerShopView, ownerShopView, subscribeOwnerShopView } from '@/lib/ownerShopView';

let authUnsubscribe: (() => void) | null = null;
let verification: { user: FirebaseUser; promise: Promise<boolean> } | null = null;
let authGeneration = 0;

interface AuthState {
  user: User | null;
  firebaseUser: FirebaseUser | null;
  adminShops: AdminShop[];
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  errorCode: string | null;

  // Actions
  initAuth: () => () => void;
  syncUser: () => Promise<boolean>;
  logout: () => Promise<void>;
  setLoading: (loading: boolean) => void;
  setUser: (user: User) => void;
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  user: null,
  firebaseUser: null,
  adminShops: [],
  isAuthenticated: false,
  isLoading: true,
  error: null,
  errorCode: null,

  setLoading: (isLoading) => set({ isLoading }),

  setUser: (user) => set({ user }),

  logout: async () => {
    try {
      await firebaseLogout();
      closeOwnerShopView();
      authGeneration++;
      verification = null;
      set({
        user: null,
        firebaseUser: null,
        adminShops: [],
        isAuthenticated: false,
        error: null,
        errorCode: null,
        isLoading: false,
      });
    } catch (error) {
      console.error('Logout failed:', error);
      set({ error: 'Failed to logout' });
    }
  },

  syncUser: async () => {
    const { firebaseUser } = get();
    if (!firebaseUser) {
      set({ user: null, adminShops: [], isAuthenticated: false, error: null, errorCode: null });
      return false;
    }
    if (verification?.user === firebaseUser) return verification.promise;
    const generation = authGeneration;
    const isCurrentSession = () => generation === authGeneration && get().firebaseUser === firebaseUser;
    if (get().user?.firebase_uid !== firebaseUser.uid) {
      set({ user: null, adminShops: [], isAuthenticated: false });
    }
    set({ error: null, errorCode: null });
    const fail = (message: string, code: string) => {
      if (!isCurrentSession()) return false;
      if (code === 'UNAUTHORIZED') {
        set({ user: null, adminShops: [], isAuthenticated: false });
      }
      set({ error: message, errorCode: code });
      return false;
    };
    const promise = (async () => {
      try {
        const response = await userApi.verifyToken();
        if (!isCurrentSession()) return false;
        if (response.success && response.data) {
          set({ user: response.data.user, adminShops: response.data.admin_shops || [],
            isAuthenticated: true, error: null, errorCode: null });
          return true;
        }
        return fail(response.error?.message || 'Could not verify sign-in. Please retry.',
          response.error?.code || 'REQUEST_FAILED');
      } catch (error) {
        const code = error && typeof error === 'object' && 'code' in error ? error.code : '';
        const invalidToken = ['auth/user-token-expired', 'auth/invalid-user-token', 'auth/user-disabled', 'auth/user-not-found'].includes(String(code));
        return fail(invalidToken ? 'Your session expired. Please sign in again.' : 'Could not verify sign-in. Please retry.',
          invalidToken ? 'UNAUTHORIZED' : 'NETWORK_ERROR');
      }
    })();
    verification = { user: firebaseUser, promise };
    try {
      return await promise;
    } finally {
      if (verification?.promise === promise) verification = null;
    }
  },

  initAuth: () => {
    if (authUnsubscribe) {
      return () => {};
    }

    const unsubscribe = onAuthChange(async (firebaseUser) => {
      if (get().firebaseUser !== firebaseUser) {
        authGeneration++;
        verification = null;
      }
      const generation = authGeneration;
      if (get().firebaseUser?.uid !== firebaseUser?.uid) {
        set({ user: null, adminShops: [], isAuthenticated: false });
      }
      set({ firebaseUser, isLoading: true, error: null, errorCode: null });

      if (firebaseUser) {
        // Sync with backend to get user data and admin shops
        await get().syncUser();
      } else {
        set({ user: null, adminShops: [], isAuthenticated: false });
      }

      if (generation === authGeneration && get().firebaseUser === firebaseUser) set({ isLoading: false });
    });

    authUnsubscribe = unsubscribe;

    return () => {
      if (authUnsubscribe === unsubscribe) {
        unsubscribe();
        authUnsubscribe = null;
      }
    };
  },
}));

// Selector hooks for convenience
export const useUser = () => useAuthStore((state) => state.user);
export const useFirebaseUser = () => useAuthStore((state) => state.firebaseUser);
export const useAdminShops = () => useAuthStore((state) => state.adminShops);
export const useIsAuthenticated = () => useAuthStore((state) => state.isAuthenticated);
export const useAuthLoading = () => useAuthStore((state) => state.isLoading);
export const useAuthError = () => useAuthStore((state) => state.error);

// The shop that the platform owner has open in the admin area, if any.
export const useOwnerShopView = () => {
  const opened = useSyncExternalStore(subscribeOwnerShopView, ownerShopView, () => null);
  const isOwner = useAuthStore((state) => state.user?.role === 'super_admin');
  return isOwner ? opened : null;
};

// The shop of the admin area: the assigned shop of a shop administrator, or the
// shop that the platform owner has open.
export const useAdminShop = (): AdminShop | undefined => {
  const assigned = useAuthStore((state) => state.adminShops[0]);
  const opened = useOwnerShopView();
  return opened ?? assigned;
};

// Check if user has admin access to any shop
export const useHasAdminAccess = () => {
  const adminShops = useAuthStore((state) => state.adminShops);
  return adminShops.length > 0;
};

// Check if user is admin for a specific shop
export const useIsShopAdmin = (shopSlug: string) => {
  const adminShops = useAuthStore((state) => state.adminShops);
  return adminShops.some((shop) => shop.slug === shopSlug);
};
