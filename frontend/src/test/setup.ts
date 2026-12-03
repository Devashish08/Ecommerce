import { vi } from 'vitest';

const storage = new Map<string, string>();

const localStorageMock: Storage = {
  get length() {
    return storage.size;
  },
  clear: vi.fn(() => {
    storage.clear();
  }),
  getItem: vi.fn((key: string) => storage.get(key) ?? null),
  key: vi.fn((index: number) => Array.from(storage.keys())[index] ?? null),
  removeItem: vi.fn((key: string) => {
    storage.delete(key);
  }),
  setItem: vi.fn((key: string, value: string) => {
    storage.set(key, String(value));
  }),
};

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: localStorageMock,
});

Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: localStorageMock,
});

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

Object.defineProperty(globalThis, 'ResizeObserver', {
  configurable: true,
  value: ResizeObserverMock,
});

// Components import navigation through the language-aware wrappers. In tests
// those wrappers hand over to next/navigation and next/link, so a test file
// that mocks next/navigation still controls the router it asserts on.
vi.mock('@/i18n/navigation', async () => {
  const navigation = await import('next/navigation');
  const link = await import('next/link');
  return {
    Link: link.default,
    useRouter: () => navigation.useRouter(),
    usePathname: () => navigation.usePathname(),
    redirect: ({ href }: { href: string }) => navigation.redirect(href),
    getPathname: ({ href }: { href: string }) => href,
  };
});

// Components read their texts from the real English message file without a
// provider around every render, so tests keep asserting the shipped wording.
vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  const messages = (await import('../../messages/en.json')).default;
  const timeZone = 'Asia/Kolkata';
  const translators = new Map<string, unknown>();
  const formatter = actual.createFormatter({ locale: 'en', timeZone });
  return {
    ...actual,
    useLocale: () => 'en',
    useTimeZone: () => timeZone,
    // One translator per namespace, as the real hook gives a stable function.
    useTranslations: (namespace = '') => {
      if (!translators.has(namespace)) {
        translators.set(
          namespace,
          actual.createTranslator({ locale: 'en', messages, namespace: (namespace || undefined) as never, timeZone }),
        );
      }
      return translators.get(namespace);
    },
    useFormatter: () => formatter,
  };
});
