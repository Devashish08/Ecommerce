'use client';

import { useEffect, ReactNode } from 'react';
import { usePathname } from '@/i18n/navigation';
import { useShopStore, useCartStore, useAuthStore } from '@/store';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { ErrorDisplay } from '@/components/common/ErrorDisplay';

interface ShopProviderProps {
  shopSlug: string;
  children: ReactNode;
}

export function ShopProvider({ shopSlug, children }: ShopProviderProps) {
  const { fetchShop, fetchCategories, currentShop, isLoading, error } = useShopStore();
  const { initCart, shopSlug: cartShop, owner, error: cartError } = useCartStore();
  const { firebaseUser, isLoading: authLoading } = useAuthStore();
  const pathname = usePathname();
  const reviewPath = pathname === `/${shopSlug}/cart` || pathname === `/${shopSlug}/checkout` ? pathname : null;

  useEffect(() => {
    fetchShop(shopSlug);
    fetchCategories(shopSlug);
  }, [shopSlug, fetchShop, fetchCategories]);

  useEffect(() => {
    if (!authLoading) void initCart(shopSlug);
  }, [shopSlug, firebaseUser?.uid, authLoading, reviewPath, initCart]);

  if (isLoading && !currentShop) {
    return <PageLoader />;
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <ErrorDisplay
          title="Shop not found"
          message="The shop you're looking for doesn't exist or is unavailable."
        />
      </div>
    );
  }

  if (reviewPath && cartError && owner === undefined) {
    return <ErrorDisplay title="Could not load cart" message={cartError} onRetry={() => { void initCart(shopSlug); }} />;
  }
  if (reviewPath && (authLoading || cartShop !== shopSlug || owner !== (firebaseUser?.uid ?? null))) {
    return <PageLoader />;
  }

  return <>{children}</>;
}
