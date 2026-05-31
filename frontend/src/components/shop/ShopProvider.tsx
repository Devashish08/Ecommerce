'use client';

import { useEffect, ReactNode } from 'react';
import { useShopStore, useCartStore } from '@/store';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { ErrorDisplay } from '@/components/common/ErrorDisplay';

interface ShopProviderProps {
  shopSlug: string;
  children: ReactNode;
}

export function ShopProvider({ shopSlug, children }: ShopProviderProps) {
  const { fetchShop, fetchCategories, currentShop, isLoading, error } = useShopStore();
  const { setShopSlug } = useCartStore();

  useEffect(() => {
    fetchShop(shopSlug);
    fetchCategories(shopSlug);
    setShopSlug(shopSlug);
  }, [shopSlug, fetchShop, fetchCategories, setShopSlug]);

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

  return <>{children}</>;
}
