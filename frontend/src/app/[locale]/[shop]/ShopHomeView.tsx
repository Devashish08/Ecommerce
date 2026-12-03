'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useShop } from '@/components/shop/ShopContext';
import { shopApi } from '@/lib/api';
import { ProductGrid } from '@/components/shop/ProductGrid';
import { CategoryCard } from '@/components/shop/CategoryCard';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { ErrorDisplay } from '@/components/common/ErrorDisplay';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Store, Truck } from 'lucide-react';
import { safeImageUrl } from '@/lib/utils';
import type { Product } from '@/types';

interface ShopHomeViewProps {
  // Loaded on the server. Without them, or after a retry, the browser loads the products.
  initialProducts?: Product[] | null;
}

export function ShopHomeView({ initialProducts }: ShopHomeViewProps) {
  const t = useTranslations('ShopHome');
  const { currentShop, categories } = useShop();
  const [products, setProducts] = useState<Product[]>(initialProducts ?? []);
  const [isLoading, setIsLoading] = useState(initialProducts == null);
  // An empty string is a failure without a server message; the screen then words it in the customer's language.
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const shopSlug = currentShop?.slug;

  useEffect(() => {
    async function loadProducts() {
      if (!shopSlug) return;
      if (initialProducts != null && retryKey === 0) return;

      setIsLoading(true);
      setError(null);
      const params = new URLSearchParams();
      params.set('limit', '12');
      params.set('sort', 'newest');

      try {
        const response = await shopApi.getProducts(shopSlug, params);
        if (response.success && response.data) {
          setProducts(response.data.items || []);
        } else {
          setProducts([]);
          setError(response.error?.message || '');
        }
      } catch {
        setProducts([]);
        setError('');
      } finally {
        setIsLoading(false);
      }
    }

    loadProducts();
  }, [shopSlug, initialProducts, retryKey]);

  if (!currentShop) {
    return <PageLoader />;
  }

  const bannerUrl = currentShop.settings?.banner_url ? safeImageUrl(currentShop.settings.banner_url, '') : '';
  const logoUrl = currentShop.settings?.logo_url ? safeImageUrl(currentShop.settings.logo_url, '') : '';
  const shortDescription = currentShop.settings?.short_description || t('defaultDescription');

  return (
    <div className="container mx-auto px-4 py-4 md:py-8">
      {/* Hero Section */}
      <section className="mb-8">
        <div className="relative overflow-hidden rounded-2xl bg-brand-soft p-5 md:p-10">
          {bannerUrl && (
            <>
              <Image
                src={bannerUrl}
                alt=""
                fill
                priority
                className="object-cover"
                sizes="100vw"
              />
              <div className="absolute inset-0 bg-background/85" />
            </>
          )}
          <div className="relative flex max-w-2xl items-start gap-4">
            {logoUrl && (
              <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-background ring-1 ring-border md:h-16 md:w-16">
                <Image
                  src={logoUrl}
                  alt={t('logoAlt', { name: currentShop.name })}
                  fill
                  className="object-cover"
                  sizes="64px"
                />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-2xl font-bold md:text-4xl">
                {currentShop.name}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground md:mt-3 md:text-lg">
                {shortDescription}
              </p>
              {(currentShop.settings?.delivery_enabled || currentShop.settings?.pickup_enabled) && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-medium md:text-sm">
                  {currentShop.settings?.delivery_enabled && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-success">
                      <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('deliveryAvailable')}
                    </span>
                  )}
                  {currentShop.settings?.pickup_enabled && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-info-soft px-2.5 py-1 text-info">
                      <Store className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('storePickup')}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Categories Section: one row that scrolls sideways on a phone */}
      {categories.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-4 text-lg font-semibold md:text-2xl">{t('shopByCategory')}</h2>
          <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:flex-wrap md:gap-6 md:overflow-visible md:px-0">
            {categories.map((category) => (
              <CategoryCard
                key={category.id}
                category={category}
                shopSlug={currentShop.slug}
              />
            ))}
          </div>
        </section>
      )}

      {/* Featured Products Section */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold md:text-2xl">{t('featuredProducts')}</h2>
          <Button variant="ghost" asChild className="text-primary">
            <Link href={`/${currentShop.slug}/category/all`}>{t('viewAll')}</Link>
          </Button>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="space-y-3">
                <Skeleton className="aspect-square w-full" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ))}
          </div>
        ) : error !== null ? (
          <ErrorDisplay
            title={t('loadFailedTitle')}
            message={error || t('loadFailed')}
            onRetry={() => setRetryKey((value) => value + 1)}
          />
        ) : (
          <ProductGrid
            products={products}
            emptyMessage={t('empty')}
          />
        )}
      </section>

      {/* Shop Info Section */}
      <section className="mt-10 border-t pt-8">
        <div className="grid gap-3 md:grid-cols-3 md:gap-8">
          {/* Delivery Info */}
          {currentShop.settings?.delivery_enabled && (
            <div className="rounded-xl bg-muted/50 p-4 md:p-6 md:text-center">
              <div className="float-left mr-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 md:float-none md:mx-auto md:mb-4 md:mr-0 md:h-12 md:w-12">
                <svg className="w-6 h-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="font-semibold md:mb-2">{t('localDelivery')}</h3>
              <p className="text-sm text-muted-foreground">
                {t('localDeliveryHint')}
              </p>
            </div>
          )}

          {/* Pickup Info */}
          {currentShop.settings?.pickup_enabled && (
            <div className="rounded-xl bg-muted/50 p-4 md:p-6 md:text-center">
              <div className="float-left mr-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 md:float-none md:mx-auto md:mb-4 md:mr-0 md:h-12 md:w-12">
                <svg className="w-6 h-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
              </div>
              <h3 className="font-semibold md:mb-2">{t('storePickup')}</h3>
              <p className="text-sm text-muted-foreground">
                {currentShop.settings?.pickup_hours || t('pickupHint')}
              </p>
            </div>
          )}

          {/* Contact Info */}
          <div className="rounded-xl bg-muted/50 p-4 md:p-6 md:text-center">
            <div className="float-left mr-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 md:float-none md:mx-auto md:mb-4 md:mr-0 md:h-12 md:w-12">
              <svg className="w-6 h-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
              </svg>
            </div>
            <h3 className="font-semibold md:mb-2">{t('needHelp')}</h3>
            <p className="text-sm text-muted-foreground">
              {t('needHelpHint')}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
