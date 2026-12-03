import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEV_AUTH_STORAGE_KEY, devAuthEnabled, devIdToken, devSignOut, devUser, onDevAuthChange } from './devAuth';
import { getIdToken, logOut, onAuthChange } from './firebase';

const token = 'dev:dev-shop-admin?email=admin%40example.test&name=Admin';

describe('development sign-in', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is off unless the build value is exactly true', () => {
    vi.stubEnv('NEXT_PUBLIC_DEV_AUTH', '');
    expect(devAuthEnabled()).toBe(false);
    vi.stubEnv('NEXT_PUBLIC_DEV_AUTH', '1');
    expect(devAuthEnabled()).toBe(false);
    vi.stubEnv('NEXT_PUBLIC_DEV_AUTH', 'true');
    expect(devAuthEnabled()).toBe(true);
  });

  it('reads the user id from the stored token and keeps one object per token', () => {
    window.localStorage.setItem(DEV_AUTH_STORAGE_KEY, token);
    expect(devIdToken()).toBe(token);
    expect(devUser()?.uid).toBe('dev-shop-admin');
    expect(devUser()).toBe(devUser());
  });

  it.each(['', 'dev:', 'dev:?email=a%40b.test', 'eyJhbGciOi.real.token'])('gives no user for the stored value "%s"', (value) => {
    window.localStorage.setItem(DEV_AUTH_STORAGE_KEY, value);
    expect(devIdToken()).toBeNull();
    expect(devUser()).toBeNull();
  });

  it('tells a subscriber the user, and null after sign-out', async () => {
    window.localStorage.setItem(DEV_AUTH_STORAGE_KEY, token);
    const seen: (string | null)[] = [];
    const unsubscribe = onDevAuthChange((user) => seen.push(user?.uid ?? null));
    expect(seen).toEqual([]);
    await Promise.resolve();
    expect(seen).toEqual(['dev-shop-admin']);

    devSignOut();
    expect(seen).toEqual(['dev-shop-admin', null]);
    expect(window.localStorage.getItem(DEV_AUTH_STORAGE_KEY)).toBeNull();

    unsubscribe();
    devSignOut();
    expect(seen).toHaveLength(2);
  });

  it('does not answer a subscriber that left before the first answer', async () => {
    const callback = vi.fn();
    onDevAuthChange(callback)();
    await Promise.resolve();
    expect(callback).not.toHaveBeenCalled();
  });

  it('serves the sign-in module when it is turned on', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEV_AUTH', 'true');
    window.localStorage.setItem(DEV_AUTH_STORAGE_KEY, token);

    expect(await getIdToken()).toBe(token);
    const callback = vi.fn();
    const unsubscribe = onAuthChange(callback);
    await Promise.resolve();
    expect(callback).toHaveBeenCalledWith(expect.objectContaining({ uid: 'dev-shop-admin' }));

    await logOut();
    expect(callback).toHaveBeenLastCalledWith(null);
    expect(await getIdToken()).toBeNull();
    unsubscribe();
  });

  it('leaves the stored token unused when it is turned off', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEV_AUTH', '');
    // No Firebase values in a test run, so the module reports "nobody".
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_API_KEY', '');
    window.localStorage.setItem(DEV_AUTH_STORAGE_KEY, token);

    expect(await getIdToken()).toBeNull();
    const callback = vi.fn();
    onAuthChange(callback)();
    expect(callback).toHaveBeenCalledWith(null);
  });
});
