import type { AdminShop } from '@/types';

// The shop whose admin area the platform owner has open. It lives in the tab's
// session storage: a reload keeps it, and a new tab starts without one.
const STORAGE_KEY = 'owner-shop-view';
const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const listeners = new Set<() => void>();
// undefined: the storage was not read yet. The value is kept so that every
// reader gets the same object until the shop changes.
let current: AdminShop | null | undefined;

function isAdminShop(value: unknown): value is AdminShop {
  if (!value || typeof value !== 'object') return false;
  const shop = value as Record<string, unknown>;
  return typeof shop.id === 'string' && UUID_RE.test(shop.id)
    && typeof shop.name === 'string' && typeof shop.slug === 'string';
}

function readStorage(): AdminShop | null {
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || 'null');
    return isAdminShop(stored) ? { id: stored.id, name: stored.name, slug: stored.slug } : null;
  } catch {
    // A value that is not JSON, or a browser that blocks the storage: no shop is open.
    return null;
  }
}

function change(shop: AdminShop | null) {
  current = shop;
  try {
    if (shop) window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(shop));
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Without the storage the shop stays open until the page is loaded again.
  }
  listeners.forEach((listener) => listener());
}

export function ownerShopView(): AdminShop | null {
  if (typeof window === 'undefined') return null;
  if (current === undefined) current = readStorage();
  return current;
}

export function openOwnerShopView(shop: AdminShop): void {
  change({ id: shop.id, name: shop.name, slug: shop.slug });
}

export function closeOwnerShopView(): void {
  change(null);
}

export function subscribeOwnerShopView(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
