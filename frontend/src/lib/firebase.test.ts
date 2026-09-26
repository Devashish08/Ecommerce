import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

it('waits for restored authentication before choosing guest access', async () => {
  for (const key of ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'APP_ID']) {
    vi.stubEnv(`NEXT_PUBLIC_FIREBASE_${key}`, 'test-config');
  }
  let ready!: () => void;
  const firebaseAuth = { currentUser: null as null | { getIdToken: () => Promise<string> },
    authStateReady: () => new Promise<void>(resolve => { ready = resolve; }) };
  vi.doMock('firebase/app', () => ({ initializeApp: vi.fn(), getApps: () => [{}] }));
  vi.doMock('firebase/auth', () => ({ getAuth: () => firebaseAuth }));
  const { getIdToken } = await import('./firebase');
  const pending = getIdToken();
  await vi.waitFor(() => expect(ready).toBeTypeOf('function'));
  firebaseAuth.currentUser = { getIdToken: async () => 'restored-token' };
  ready();
  expect(await pending).toBe('restored-token');
});
