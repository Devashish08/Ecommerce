import { create } from 'zustand';
import type { Shop, Category } from '@/types';
import { shopApi } from '@/lib/api';

interface ShopState {
  currentShop: Shop | null;
  categories: Category[];
  isLoading: boolean;
  error: string | null;

  // Actions
  setShop: (shop: Shop) => void;
  setCategories: (categories: Category[]) => void;
  fetchShop: (slug: string) => Promise<Shop | null>;
  fetchCategories: (shopSlug: string) => Promise<void>;
  clearShop: () => void;
}

export const useShopStore = create<ShopState>()((set, get) => ({
  currentShop: null,
  categories: [],
  isLoading: false,
  error: null,

  setShop: (shop) => set({ currentShop: shop, error: null }),

  setCategories: (categories) => set({ categories }),

  fetchShop: async (slug) => {
    set({ isLoading: true, error: null });

    try {
      const response = await shopApi.getShop(slug);

      if (response.success && response.data) {
        set({ currentShop: response.data, isLoading: false });
        return response.data;
      } else {
        set({
          error: response.error?.message || 'Failed to load shop',
          isLoading: false
        });
        return null;
      }
    } catch (error) {
      set({
        error: 'Failed to load shop',
        isLoading: false
      });
      return null;
    }
  },

  fetchCategories: async (shopSlug) => {
    try {
      const response = await shopApi.getCategories(shopSlug);

      if (response.success && response.data) {
        set({ categories: response.data });
      }
    } catch (error) {
      console.error('Failed to fetch categories:', error);
    }
  },

  clearShop: () => set({ currentShop: null, categories: [], error: null }),
}));
