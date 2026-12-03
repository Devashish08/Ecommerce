// Sign-in without Firebase, for browser tests against a local API that runs
// with DEV_AUTH_ENABLED. The token comes from the browser's local storage; no
// page offers it. A hosted build refuses the value that turns this on
// (next.config.ts), and an API in production refuses the tokens.
import type { User as FirebaseUser } from 'firebase/auth';

export const DEV_AUTH_STORAGE_KEY = 'dev-auth-token';
const TOKEN_PREFIX = 'dev:';

type Listener = (user: FirebaseUser | null) => void;

const listeners = new Set<Listener>();
let current: { token: string; user: FirebaseUser } | null = null;

export function devAuthEnabled(): boolean {
  return process.env.NEXT_PUBLIC_DEV_AUTH === 'true';
}

export function devIdToken(): string | null {
  const token = window.localStorage.getItem(DEV_AUTH_STORAGE_KEY);
  if (!token || !token.startsWith(TOKEN_PREFIX)) return null;
  const uid = token.slice(TOKEN_PREFIX.length).split('?')[0].trim();
  return uid ? token : null;
}

export function devUser(): FirebaseUser | null {
  const token = devIdToken();
  if (!token) {
    current = null;
    return null;
  }
  // The auth store compares users by identity, so one token gives one object.
  if (current?.token !== token) {
    const uid = token.slice(TOKEN_PREFIX.length).split('?')[0].trim();
    current = { token, user: { uid } as FirebaseUser };
  }
  return current.user;
}

export function onDevAuthChange(callback: Listener): () => void {
  listeners.add(callback);
  // Like Firebase, answer after the caller has its unsubscribe function.
  queueMicrotask(() => {
    if (listeners.has(callback)) callback(devUser());
  });
  return () => {
    listeners.delete(callback);
  };
}

export function devSignOut(): void {
  window.localStorage.removeItem(DEV_AUTH_STORAGE_KEY);
  current = null;
  listeners.forEach((listener) => listener(null));
}
