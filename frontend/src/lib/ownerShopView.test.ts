import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeOwnerShopView, openOwnerShopView, ownerShopView, subscribeOwnerShopView } from './ownerShopView';

const STORAGE_KEY = 'owner-shop-view';
const shop = { id: '10000000-0000-0000-0000-0000000000bb', name: 'Main Shop', slug: 'main' };

afterEach(() => {
  closeOwnerShopView();
  sessionStorage.clear();
});

describe('the shop that the platform owner has open', () => {
  it('is empty until a shop is opened, and empty again after it is closed', () => {
    expect(ownerShopView()).toBeNull();

    openOwnerShopView(shop);
    expect(ownerShopView()).toEqual(shop);
    expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null')).toEqual(shop);

    closeOwnerShopView();
    expect(ownerShopView()).toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('gives every reader the same object, so a component does not render again without a change', () => {
    openOwnerShopView(shop);
    expect(ownerShopView()).toBe(ownerShopView());
  });

  it('keeps only the id, the name and the slug of the shop', () => {
    openOwnerShopView({ ...shop, whatsapp_number: '9876543210' } as typeof shop);
    expect(ownerShopView()).toEqual(shop);
    expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null')).toEqual(shop);
  });

  it('tells a subscriber of each change until it unsubscribes', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeOwnerShopView(listener);

    openOwnerShopView(shop);
    closeOwnerShopView();
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    openOwnerShopView(shop);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('is still open after the page is loaded again in the same tab', async () => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(shop));
    vi.resetModules();
    const reloaded = await import('./ownerShopView');
    expect(reloaded.ownerShopView()).toEqual(shop);
  });

  it.each([
    ['text that is not JSON', '{not json'],
    ['an id that is not a shop id', JSON.stringify({ ...shop, id: 'shop-1' })],
    ['a shop without a name', JSON.stringify({ id: shop.id, slug: shop.slug })],
    ['a shop without a slug', JSON.stringify({ id: shop.id, name: shop.name })],
    ['a list', JSON.stringify([shop])],
  ])('opens no shop from a stored value that is %s', async (_name, stored) => {
    sessionStorage.setItem(STORAGE_KEY, stored);
    vi.resetModules();
    const reloaded = await import('./ownerShopView');
    expect(reloaded.ownerShopView()).toBeNull();
  });
});
