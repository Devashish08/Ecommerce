import { create } from 'zustand';
import type { User, AdminShop, VerifyTokenResponse } from '@/types';
import { FirebaseUser, onAuthChange, logOut as firebaseLogout } from '@/lib/firebase';
import { userApi } from '@/lib/api';

let authUnsubscribe: (() => void) | null = null;

interface AuthState {
  user: User | null;
  firebaseUser: FirebaseUser | null;
  adminShops: AdminShop[];
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;

  // Actions
  initAuth: () => () => void;
  syncUser: () => Promise<void>;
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

  setLoading: (isLoading) => set({ isLoading }),

  setUser: (user) => set({ user }),

  logout: async () => {
    try {
      await firebaseLogout();
      set({
        user: null,
        firebaseUser: null,
        adminShops: [],
        isAuthenticated: false,
        error: null,
      });
    } catch (error) {
      console.error('Logout failed:', error);
      set({ error: 'Failed to logout' });
    }
  },

  syncUser: async () => {
    const { firebaseUser } = get();
    if (!firebaseUser) {
      set({ user: null, adminShops: [], isAuthenticated: false });
      return;
    }

    try {
      // Call POST /api/auth/verify-token to get/create user in backend
      const response = await userApi.verifyToken();

      if (response.success && response.data) {
        const data = response.data as VerifyTokenResponse;
        set({
          user: data.user,
          adminShops: data.admin_shops || [],
          isAuthenticated: true,
          error: null,
        });
      } else {
        set({
          user: null,
          adminShops: [],
          isAuthenticated: false,
          error: response.error?.message || 'Failed to verify token',
        });
      }
    } catch (error) {
      console.error('Failed to sync user:', error);
      set({
        user: null,
        adminShops: [],
        isAuthenticated: false,
        error: error instanceof Error ? error.message : 'Failed to sync user',
      });
    }
  },

  initAuth: () => {
    if (authUnsubscribe) {
      return () => {};
    }

    const unsubscribe = onAuthChange(async (firebaseUser) => {
      set({ firebaseUser, isLoading: true, error: null });

      if (firebaseUser) {
        // Sync with backend to get user data and admin shops
        await get().syncUser();
      } else {
        set({ user: null, adminShops: [], isAuthenticated: false });
      }

      set({ isLoading: false });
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
