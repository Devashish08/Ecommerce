'use client';

import { ArrowRight, ShoppingBag } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { formatPrice } from '@/lib/utils';
import { useCartItemCount, useCartSubtotal } from '@/store';

// On a phone the cart stays one tap away while the customer keeps browsing.
// True while the bar is on the screen of a phone, so other fixed controls can move out of its way.
export function useCartBarVisible(): boolean {
  const pathname = usePathname() || '';
  const count = useCartItemCount();
  const section = pathname.split('/')[2];
  return count > 0 && section !== 'cart' && section !== 'checkout' && section !== 'orders';
}

export function CartBar({ shopSlug }: { shopSlug: string }) {
  const t = useTranslations('Storefront');
  const count = useCartItemCount();
  const subtotal = useCartSubtotal();
  const visible = useCartBarVisible();
  if (!visible) return null;

  return (
    <>
      {/* Keeps the end of the page clear of the fixed bar. */}
      <div className="h-20 md:hidden" aria-hidden="true" />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 px-4 pt-3 pb-safe backdrop-blur md:hidden">
        <Link
          href={`/${shopSlug}/cart`}
          className="flex h-12 items-center justify-between gap-3 rounded-xl bg-primary px-4 font-semibold text-primary-foreground shadow-raised active:scale-[0.99]"
        >
          <span className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            {t('cartBar.summary', { count, total: formatPrice(subtotal) })}
          </span>
          <span className="flex items-center gap-1">
            {t('cartBar.view')}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </span>
        </Link>
      </div>
    </>
  );
}
