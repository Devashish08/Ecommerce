import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['en', 'hi', 'kn'],
  defaultLocale: 'en',
  // English keeps the links that shops have already shared: /green-grocery, not /en/green-grocery.
  localePrefix: 'as-needed',
  // The language a customer picked must survive closing the browser.
  localeCookie: { maxAge: 60 * 60 * 24 * 365 },
});

export type AppLocale = (typeof routing.locales)[number];
