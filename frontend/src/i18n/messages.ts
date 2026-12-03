import en from '../../messages/en.json';
import type { AppLocale } from './routing';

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

// A text that is not translated yet shows in English instead of as a missing key.
export async function loadMessages(locale: AppLocale): Promise<Messages> {
  if (locale === 'en') return en;
  const translated = (await import(`../../messages/${locale}.json`)).default as MessageTree;
  return withFallback(en, translated) as Messages;
}
