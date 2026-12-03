import { create } from 'zustand';
import { wishlistApi } from '@/lib/api';

export const useWishlistState = create<{
  userId: string | null;
  ids: string[];
  loading: boolean;
  // True when the last load failed; the button words the failure in the customer's language.
  error: boolean;
}>(() => ({ userId: null, ids: [], loading: false, error: false }));

let pending: { userId: string; token: object; promise: Promise<void> } | null = null;

// Share a request across cards, but refresh when a new page mounts: the account
// wishlist can also change these items. Never keep another user's saved items.
export function loadWishlist(userId: string): Promise<void> {
  if (pending?.userId === userId) return pending.promise;
  const state = useWishlistState.getState();
  useWishlistState.setState({ userId, ids: state.userId === userId ? state.ids : [], loading: true, error: false });
  const token = {};
  const request = Promise.resolve().then(async () => {
    try {
      const response = await wishlistApi.getWishlist();
      if (pending?.token !== token) return;
      if (!response.success || !response.data) throw new Error(response.error?.message || 'Could not load wishlist');
      useWishlistState.setState({ ids: response.data.map((item) => item.product.id) });
    } catch {
      if (pending?.token === token) {
        useWishlistState.setState({ error: true });
      }
    } finally {
      if (pending?.token === token) {
        pending = null;
        useWishlistState.setState({ loading: false });
      }
    }
  });
  pending = { userId, token, promise: request };
  return request;
}

export function clearWishlist() {
  pending = null;
  useWishlistState.setState({ userId: null, ids: [], loading: false, error: false });
}
