'use client';

import { useEffect, useMemo, ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { usePathname } from '@/i18n/navigation';
import { useShopStore, useCartStore, useAuthStore } from '@/store';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { ErrorDisplay } from '@/components/common/ErrorDisplay';
import { ShopContext } from './ShopContext';
import type { Category, Shop } from '@/types';

interface ShopProviderProps {
  shopSlug: string;
  // Loaded on the server. Without them the browser loads the shop itself.
  initialShop?: Shop;
  initialCategories?: Category[];
  children: ReactNode;
}

export function ShopProvider({ shopSlug, initialShop, initialCategories, children }: ShopProviderProps) {
  const t = useTranslations('ShopChrome.provider');
  const { fetchShop, fetchCategories, currentShop, categories, isLoading, error } = useShopStore();
  const { initCart, shopSlug: cartShop, owner, error: cartError } = useCartStore();
  const { firebaseUser, isLoading: authLoading } = useAuthStore();
  const pathname = usePathname();
  const reviewPath = pathname === `/${shopSlug}/cart` || pathname === `/${shopSlug}/checkout` ? pathname : null;

  useEffect(() => {
    // The store stays the copy that client code refreshes (checkout re-reads
    // the shop before an order), so it also gets the server-loaded data.
    if (initialShop) {
      useShopStore.setState({ currentShop: initialShop, isLoading: false, error: null });
    } else {
      fetchShop(shopSlug);
    }
    if (initialCategories) {
      useShopStore.setState({ categories: initialCategories });
    } else {
      fetchCategories(shopSlug);
    }
  }, [shopSlug, initialShop, initialCategories, fetchShop, fetchCategories]);

  // A refreshed copy in the store wins over the one the page was rendered with.
  const storedShop = currentShop?.slug === shopSlug ? currentShop : null;
  const shop = storedShop ?? initialShop ?? null;
  const shopCategories = storedShop || !initialCategories ? categories : initialCategories;
  const shopData = useMemo(() => ({ currentShop: shop, categories: shopCategories }), [shop, shopCategories]);

  useEffect(() => {
    if (!authLoading) void initCart(shopSlug);
  }, [shopSlug, firebaseUser?.uid, authLoading, reviewPath, initCart]);

  if (!initialShop && isLoading && !currentShop) {
    return <PageLoader />;
  }

  if (!initialShop && error) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <ErrorDisplay
          title={t('shopNotFoundTitle')}
          message={t('shopNotFound')}
        />
      </div>
    );
  }

  if (reviewPath && cartError && owner === undefined) {
    return <ErrorDisplay title={t('cartLoadFailedTitle')} message={cartError} onRetry={() => { void initCart(shopSlug); }} />;
  }
  if (reviewPath && (authLoading || cartShop !== shopSlug || owner !== (firebaseUser?.uid ?? null))) {
    return <PageLoader />;
  }

  return <ShopContext.Provider value={shopData}>{children}</ShopContext.Provider>;
}
