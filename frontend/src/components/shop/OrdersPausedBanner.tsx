'use client';

import { PauseCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePathname } from '@/i18n/navigation';
import { useShop } from '@/components/shop/ShopContext';
import { cn } from '@/lib/utils';

type Variant = 'strip' | 'notice';

function PausedMessage({ variant }: { variant: Variant }) {
  const t = useTranslations('Storefront.paused');
  const { currentShop } = useShop();
  const settings = currentShop?.settings;
  if (!settings?.orders_paused) return null;

  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-2 bg-warning-soft px-4 py-2 text-sm text-warning',
        variant === 'notice' && 'rounded-lg border border-warning/25 py-3',
        variant === 'strip' && 'justify-center',
      )}
    >
      <PauseCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p>
        <strong className="font-semibold">{t('title')}.</strong>{' '}
        <span>{settings.orders_paused_message || t('default')}</span>
      </p>
    </div>
  );
}

// Checkout shows the notice beside the order button, so the strip leaves that page out.
function PausedStrip() {
  const pathname = usePathname();
  if (pathname?.endsWith('/checkout')) return null;
  return <PausedMessage variant="strip" />;
}

interface OrdersPausedBannerProps {
  // The strip sits under the header of every shop page. The notice is the same text as a
  // box, for a page that has its own place for it.
  variant: Variant;
}

export function OrdersPausedBanner({ variant }: OrdersPausedBannerProps) {
  return variant === 'strip' ? <PausedStrip /> : <PausedMessage variant="notice" />;
}
