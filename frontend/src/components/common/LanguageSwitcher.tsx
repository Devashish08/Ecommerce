'use client';

import { useTransition } from 'react';
import { Languages } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname, useRouter } from '@/i18n/navigation';
import { routing, type AppLocale } from '@/i18n/routing';
import { cn } from '@/lib/utils';

export function LanguageSwitcher({ className }: { className?: string }) {
  const t = useTranslations('Language');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  const change = (next: AppLocale) => {
    // The query string holds page state (search text, filters) that the pathname does not.
    const target = `${pathname || '/'}${window.location.search}`;
    startTransition(() => {
      router.replace(target, { locale: next });
    });
  };

  return (
    <label className={cn('inline-flex h-11 items-center gap-2 rounded-md border border-input bg-card pl-3 text-sm', className)}>
      <Languages className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      <span className="sr-only">{t('label')}</span>
      <select
        value={locale}
        disabled={isPending}
        onChange={(event) => change(event.target.value as AppLocale)}
        className="h-full cursor-pointer rounded-md bg-transparent pr-2 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {routing.locales.map((code) => (
          // Each language is named in its own script so that its readers can find it.
          <option key={code} value={code} lang={code}>
            {t(code)}
          </option>
        ))}
      </select>
    </label>
  );
}
