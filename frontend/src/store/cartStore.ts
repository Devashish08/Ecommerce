import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Cart, CartItem, Product } from '@/types';
import { cartApi } from '@/lib/api';

// Local cart item type for optimistic updates (includes full product for display)
export interface LocalCartItem {
  id: string; // Backend cart item ID (empty for optimistic items)
  product: Product;
  quantity: number;
  attributes: Record<string, string>;
}

interface CartState {
  items: LocalCartItem[];
  shopSlug: string | null;
  isLoading: boolean;
  isSyncing: boolean;
  error: string | null;

  // Actions
  initCart: (shopSlug: string) => Promise<void>;
  addItem: (product: Product, shopSlug: string, quantity?: number, attributes?: Record<string, string>) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  clearCart: () => Promise<void>;
  getItem: (productId: string) => LocalCartItem | undefined;
  setShopSlug: (slug: string) => void;

  // Internal helpers
  _syncFromBackend: (cart: Cart) => void;
  _setError: (error: string | null) => void;
}

/**
 * Convert backend CartItem to LocalCartItem
 * The backend cart item has a nested product with limited fields,
 * but we store a full Product for local display
 */
function backendToLocalItem(item: CartItem): LocalCartItem {
  return {
    id: item.id,
    product: {
      id: item.product.id,
      name: item.product.name,
      slug: item.product.slug,
      price: item.product.price,
      compare_price: item.product.compare_price,
      images: item.product.images,
      stock: item.product.stock,
      // Fill in required Product fields with defaults
      category_id: undefined,
      description: undefined,
      low_stock_threshold: 5,
      sku: undefined,
      is_active: true,
      hide_when_out_of_stock: false,
      attributes: {},
      created_at: '',
      updated_at: '',
    },
    quantity: item.quantity,
    attributes: {},
  };
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      shopSlug: null,
      isLoading: false,
      isSyncing: false,
      error: null,

      _setError: (error) => set({ error }),

      _syncFromBackend: (cart) => {
        const localItems = cart.items.map(backendToLocalItem);
        set({ items: localItems, isSyncing: false, error: null });
      },

      setShopSlug: (slug) => {
        const currentSlug = get().shopSlug;
        // Clear cart if switching shops
        if (currentSlug && currentSlug !== slug) {
          set({ items: [], shopSlug: slug, error: null });
        } else {
          set({ shopSlug: slug });
        }
      },

      initCart: async (shopSlug) => {
        const currentSlug = get().shopSlug;

        // If switching shops, clear local cart first
        if (currentSlug && currentSlug !== shopSlug) {
          set({ items: [], shopSlug, isLoading: true, error: null });
        } else {
          set({ shopSlug, isLoading: true, error: null });
        }

        try {
          const response = await cartApi.getCart(shopSlug);
          if (response.success && response.data) {
            get()._syncFromBackend(response.data);
          }
        } catch (error) {
          console.error('Failed to load cart:', error);
          set({ error: 'Failed to load cart' });
        } finally {
          set({ isLoading: false });
        }
      },

      addItem: async (product, shopSlug, quantity = 1, attributes = {}) => {
        const { items, shopSlug: currentShopSlug } = get();

        // If cart belongs to a different shop, we need to handle it
        if (currentShopSlug && currentShopSlug !== shopSlug) {
          // Clear local state and set new shop
          set({ items: [], shopSlug, isSyncing: true, error: null });
        } else {
          set({ shopSlug, isSyncing: true, error: null });
        }

        // Optimistic update - find existing item or add new
        const existingIndex = items.findIndex(
          (item) => item.product.id === product.id
        );

        if (existingIndex >= 0) {
          // Update quantity optimistically
          const newItems = [...items];
          const newQuantity = Math.min(
            newItems[existingIndex].quantity + quantity,
            product.stock
          );
          newItems[existingIndex] = {
            ...newItems[existingIndex],
            quantity: newQuantity,
          };
          set({ items: newItems });
        } else {
          // Add new item optimistically
          const optimisticItem: LocalCartItem = {
            id: '', // Will be set after backend response
            product,
            quantity: Math.min(quantity, product.stock),
            attributes,
          };
          set({ items: [...get().items, optimisticItem] });
        }

        // Sync with backend
        try {
          const response = await cartApi.addToCart(
            shopSlug,
            product.id,
            quantity,
            attributes
          );

          if (response.success && response.data) {
            get()._syncFromBackend(response.data);
          } else {
            // Revert optimistic update on failure
            set({
              items,
              error: response.error?.message || 'Failed to add item to cart'
            });
          }
        } catch (error) {
          console.error('Failed to add to cart:', error);
          // Revert optimistic update
          set({
            items,
            error: 'Failed to add item to cart'
          });
        } finally {
          set({ isSyncing: false });
        }
      },

      removeItem: async (itemId) => {
        const { items, shopSlug } = get();
        if (!shopSlug) return;

        // Find the item to remove
        const itemIndex = items.findIndex((item) => item.id === itemId);
        if (itemIndex < 0) return;

        // Optimistic update
        const newItems = items.filter((item) => item.id !== itemId);
        set({
          items: newItems,
          shopSlug: newItems.length === 0 ? null : shopSlug,
          isSyncing: true,
          error: null,
        });

        // Sync with backend
        try {
          const response = await cartApi.removeFromCart(shopSlug, itemId);
          if (response.success && response.data) {
            get()._syncFromBackend(response.data);
          } else if (!response.success) {
            // Revert on failure
            set({
              items,
              shopSlug,
              error: response.error?.message || 'Failed to remove item'
            });
          }
        } catch (error) {
          console.error('Failed to remove from cart:', error);
          // Revert optimistic update
          set({
            items,
            shopSlug,
            error: 'Failed to remove item from cart'
          });
        } finally {
          set({ isSyncing: false });
        }
      },

      updateQuantity: async (itemId, quantity) => {
        const { items, shopSlug } = get();
        if (!shopSlug) return;

        const index = items.findIndex((item) => item.id === itemId);
        if (index < 0) return;

        // If quantity is 0 or less, remove the item
        if (quantity <= 0) {
          await get().removeItem(itemId);
          return;
        }

        // Optimistic update
        const originalItems = [...items];
        const newItems = [...items];
        newItems[index] = {
          ...newItems[index],
          quantity: Math.min(quantity, newItems[index].product.stock),
        };
        set({ items: newItems, isSyncing: true, error: null });

        // Sync with backend
        try {
          const response = await cartApi.updateCartItem(shopSlug, itemId, quantity);
          if (response.success && response.data) {
            get()._syncFromBackend(response.data);
          } else {
            // Revert on failure
            set({
              items: originalItems,
              error: response.error?.message || 'Failed to update quantity'
            });
          }
        } catch (error) {
          console.error('Failed to update cart:', error);
          // Revert optimistic update
          set({
            items: originalItems,
            error: 'Failed to update cart'
          });
        } finally {
          set({ isSyncing: false });
        }
      },

      clearCart: async () => {
        const { items, shopSlug } = get();
        if (!shopSlug) return;

        // Optimistic update
        set({ items: [], shopSlug: null, isSyncing: true, error: null });

        // Sync with backend
        try {
          const response = await cartApi.clearCart(shopSlug);
          if (!response.success) {
            // Revert on failure
            set({
              items,
              shopSlug,
              error: response.error?.message || 'Failed to clear cart'
            });
          }
        } catch (error) {
          console.error('Failed to clear cart:', error);
          // Revert optimistic update
          set({
            items,
            shopSlug,
            error: 'Failed to clear cart'
          });
        } finally {
          set({ isSyncing: false });
        }
      },

      getItem: (productId) => {
        return get().items.find((item) => item.product.id === productId);
      },
    }),
    {
      name: 'cart-storage',
      partialize: (state) => ({
        items: state.items,
        shopSlug: state.shopSlug,
      }),
    }
  )
);

// Selector hooks for computed values
export const useCartItemCount = () => {
  const items = useCartStore((state) => state.items);
  return items.reduce((sum, item) => sum + item.quantity, 0);
};

export const useCartSubtotal = () => {
  const items = useCartStore((state) => state.items);
  return items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
};

// Get all cart items
export const useCartItems = () => {
  return useCartStore((state) => state.items);
};

// Get current shop slug
export const useCartShopSlug = () => {
  return useCartStore((state) => state.shopSlug);
};

// Get loading state
export const useCartLoading = () => {
  return useCartStore((state) => state.isLoading);
};

// Get syncing state
export const useCartSyncing = () => {
  return useCartStore((state) => state.isSyncing);
};

// Get error state
export const useCartError = () => {
  return useCartStore((state) => state.error);
};
