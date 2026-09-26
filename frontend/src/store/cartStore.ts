import { create } from 'zustand';
import type { ApiResponse, Cart, CartItem, Product } from '@/types';
import { cartApi } from '@/lib/api';
import { useAuthStore } from './authStore';

export interface LocalCartItem {
  id: string;
  product: Product;
  quantity: number;
  line_total: number;
  attributes: Record<string, string>;
}

interface CartState {
  items: LocalCartItem[];
  subtotal: number;
  shopSlug: string | null;
  owner: string | null | undefined;
  isLoading: boolean;
  isSyncing: boolean;
  error: string | null;
  notice: string | null;
  initCart: (shopSlug: string) => Promise<boolean>;
  addItem: (product: Product, shopSlug: string, quantity?: number, attributes?: Record<string, string>) => Promise<boolean>;
  removeItem: (itemId: string) => Promise<void>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  clearCart: () => Promise<void>;
  resetCart: () => void;
  getItem: (productId: string) => LocalCartItem | undefined;
  setShopSlug: (slug: string) => void;
  _syncFromBackend: (cart: Cart) => void;
  _setError: (error: string | null) => void;
}

function backendToLocalItem(item: CartItem): LocalCartItem {
  return { id: item.id, quantity: item.quantity, line_total: item.line_total, attributes: {},
    product: { ...item.product, low_stock_threshold: 5, is_active: true,
      hide_when_out_of_stock: false, attributes: {}, created_at: '', updated_at: '' } };
}

const currentOwner = () => useAuthStore.getState().firebaseUser?.uid ?? null;
async function waitForAuth() {
  if (!useAuthStore.getState().isLoading) return;
  await new Promise<void>(resolve => {
    const unsubscribe = useAuthStore.subscribe(state => {
      if (!state.isLoading) { unsubscribe(); resolve(); }
    });
  });
}

let generation = 0;
let queue: Promise<unknown> = Promise.resolve();

export const useCartStore = create<CartState>()((set, get) => {
  // Serialize reads and writes; discard completions for a previous shop/user.
  const run = (request: () => Promise<ApiResponse<Cart>>, loading: boolean, fallback: string) => {
    const version = generation;
    const owner = currentOwner();
    const pending = queue.then(async () => {
      if (version !== generation) return false;
      if (!loading && get().owner !== owner) {
        set({ error: 'Please refresh your cart before changing it.' });
        return false;
      }
      set(loading ? { isLoading: true, items: [], subtotal: 0, error: null }
        : { isSyncing: true, error: null });
      try {
        const response = await request();
        if (version !== generation || owner !== currentOwner()) return false;
        if (!response.success || !response.data) {
          set({ error: response.error?.message || fallback });
          return false;
        }
        get()._syncFromBackend(response.data);
        if (!loading) set({ notice: null });
        set({ owner });
        return true;
      } catch {
        if (version === generation) set({ error: fallback });
        return false;
      } finally {
        if (version === generation) set({ isLoading: false, isSyncing: false });
      }
    });
    queue = pending;
    return pending;
  };

  return {
    items: [], subtotal: 0, shopSlug: null, owner: undefined,
    isLoading: false, isSyncing: false, error: null, notice: null,
    _setError: error => set({ error }),
    _syncFromBackend: cart => set({ items: cart.items.map(backendToLocalItem),
      subtotal: cart.subtotal, error: null,
      ...(cart.merge_adjusted ? { notice: 'Some quantities were reduced or unavailable items removed while combining your carts. Please review your cart.' } : {}) }),
    resetCart: () => {
      generation++;
      queue = Promise.resolve();
      set({ items: [], subtotal: 0, owner: undefined, isLoading: false, isSyncing: false, error: null, notice: null });
    },
    setShopSlug: shopSlug => {
      if (get().shopSlug !== shopSlug) get().resetCart();
      set({ shopSlug });
    },
    initCart: async shopSlug => {
      await waitForAuth();
      get().setShopSlug(shopSlug);
      return run(() => currentOwner() ? cartApi.mergeCart(shopSlug) : cartApi.getCart(shopSlug),
        true, 'Failed to load cart');
    },
    addItem: async (product, shopSlug, quantity = 1, attributes = {}) => {
      await waitForAuth();
      get().setShopSlug(shopSlug);
      if (get().owner !== currentOwner() && !await get().initCart(shopSlug)) return false;
      return run(() => cartApi.addToCart(shopSlug, product.id, quantity, attributes), false, 'Failed to add item to cart');
    },
    removeItem: async itemId => {
      const { shopSlug } = get();
      if (!shopSlug) return;
      await run(() => cartApi.removeFromCart(shopSlug, itemId), false, 'Failed to remove item');
    },
    updateQuantity: async (itemId, quantity) => {
      const { shopSlug } = get();
      if (!shopSlug) return;
      if (quantity <= 0) return get().removeItem(itemId);
      await run(() => cartApi.updateCartItem(shopSlug, itemId, quantity), false, 'Failed to update quantity');
    },
    clearCart: async () => {
      const { shopSlug } = get();
      if (!shopSlug) return;
      await run(() => cartApi.clearCart(shopSlug), false, 'Failed to clear cart');
    },
    getItem: productId => get().items.find(item => item.product.id === productId),
  };
});

useAuthStore.subscribe((state, previous) => {
  if (state.firebaseUser?.uid !== previous.firebaseUser?.uid) useCartStore.getState().resetCart();
});

export const useCartItemCount = () => useCartStore(state => state.items.reduce((sum, item) => sum + item.quantity, 0));
export const useCartSubtotal = () => useCartStore(state => state.subtotal);
export const useCartItems = () => useCartStore(state => state.items);
export const useCartShopSlug = () => useCartStore(state => state.shopSlug);
export const useCartLoading = () => useCartStore(state => state.isLoading);
export const useCartSyncing = () => useCartStore(state => state.isSyncing);
export const useCartError = () => useCartStore(state => state.error);
