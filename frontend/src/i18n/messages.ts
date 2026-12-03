import account from '../../messages/en/account.json';
import admin from '../../messages/en/admin.json';
import common from '../../messages/en/common.json';
import storefront from '../../messages/en/storefront.json';
import type { AppLocale } from './routing';

// The texts live in one file per area of the app, so that work on one area does
// not touch the files of another. A namespace (top-level key) belongs to one file.
export const en = { ...common, ...storefront, ...account, ...admin };

export type Messages = typeof en;

type MessageTree = { [key: string]: string | MessageTree };

function withFallback(base: MessageTree, override: MessageTree): MessageTree {
  const merged: MessageTree = { ...base };
  for (const [key, value] of Object.entries(override)) {
    const fallback = base[key];
    merged[key] =
      typeof value === 'object' && typeof fallback === 'object' ? withFallback(fallback, value) : value;
  }
  return merged;
}

async function loadTranslated(locale: Exclude<AppLocale, 'en'>): Promise<MessageTree> {
  const [translatedCommon, translatedStorefront, translatedAccount, translatedAdmin] = await Promise.all([
    import(`../../messages/${locale}/common.json`),
    import(`../../messages/${locale}/storefront.json`),
    import(`../../messages/${locale}/account.json`),
    import(`../../messages/${locale}/admin.json`),
  ]);
  return {
    ...translatedCommon.default,
    ...translatedStorefront.default,
    ...translatedAccount.default,
    ...translatedAdmin.default,
  };
}

// A text that is not translated yet shows in English instead of as a missing key.
export async function loadMessages(locale: AppLocale): Promise<Messages> {
  if (locale === 'en') return en;
  return withFallback(en, await loadTranslated(locale)) as Messages;
}
