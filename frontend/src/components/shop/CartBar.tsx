'use client';

import { ArrowRight, ShoppingBag } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { formatPrice } from '@/lib/utils';
import { useCartItemCount, useCartSubtotal } from '@/store';

// On a phone the cart stays one tap away while the customer keeps browsing.
// Pages that end in their own action (the product page has its fixed "Add to Cart" row).
const SECTIONS_WITHOUT_CART_BAR = ['cart', 'checkout', 'orders', 'product'];

const sectionOf = (pathname: string | null) => (pathname || '').split('/')[2];

function useCartBarVisible(): boolean {
  const section = sectionOf(usePathname());
  const count = useCartItemCount();
  return count > 0 && !SECTIONS_WITHOUT_CART_BAR.includes(section);
}

// True while a fixed bar holds the bottom edge of a phone screen, so other
// fixed controls can move out of its way.
export function useBottomBarVisible(): boolean {
  const section = sectionOf(usePathname());
  const cartBarVisible = useCartBarVisible();
  // These pages each have a fixed action row of their own.
  return cartBarVisible || section === 'product' || section === 'cart' || section === 'checkout';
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
