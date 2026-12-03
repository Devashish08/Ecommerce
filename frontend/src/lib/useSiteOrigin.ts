import { useSyncExternalStore } from 'react';

const noSubscription = () => () => {};

// The address of the site ("https://host"), which only the browser knows.
// It is an empty string on the server and during the first render.
export function useSiteOrigin(): string {
  return useSyncExternalStore(noSubscription, () => window.location.origin, () => '');
}
