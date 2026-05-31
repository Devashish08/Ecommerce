'use client';

import { useEffect, useState } from 'react';
import { useShopStore } from '@/store';
import { shopApi } from '@/lib/api';
import { ProductGrid } from '@/components/shop/ProductGrid';
import { CategoryCard } from '@/components/shop/CategoryCard';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { Product } from '@/types';

export default function ShopHomePage() {
  const { currentShop, categories } = useShopStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadProducts() {
      if (!currentShop) return;

      setIsLoading(true);
      const params = new URLSearchParams();
      params.set('limit', '12');
      params.set('sort', 'newest');

      const response = await shopApi.getProducts(currentShop.slug, params);
      if (response.success && response.data) {
        setProducts(response.data.items || []);
      }
      setIsLoading(false);
    }

    loadProducts();
  }, [currentShop]);

  if (!currentShop) {
    return <PageLoader />;
  }

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Hero Section */}
      <section className="mb-12">
        <div className="relative rounded-xl overflow-hidden bg-gradient-to-r from-primary/10 via-primary/5 to-background p-8 md:p-12">
          <div className="max-w-2xl">
            <h1 className="text-3xl md:text-4xl font-bold mb-4">
              Welcome to {currentShop.name}
            </h1>
            <p className="text-lg text-muted-foreground mb-6">
              Discover our amazing products at great prices
            </p>
            {currentShop.settings?.delivery_enabled && (
              <div className="flex items-center gap-2 text-sm">
                <span className="bg-green-100 text-green-800 px-2 py-1 rounded">
                  Delivery Available
                </span>
                {currentShop.settings?.pickup_enabled && (
                  <span className="bg-blue-100 text-blue-800 px-2 py-1 rounded">
                    Store Pickup
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Categories Section */}
      {categories.length > 0 && (
        <section className="mb-12">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-semibold">Shop by Category</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {categories.slice(0, 6).map((category) => (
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
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-semibold">Featured Products</h2>
          <Button variant="outline" asChild>
            <a href={`/${currentShop.slug}/category/all`}>View All</a>
          </Button>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="space-y-3">
                <Skeleton className="aspect-square w-full" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ))}
          </div>
        ) : (
          <ProductGrid
            products={products}
            emptyMessage="No products available yet. Check back soon!"
          />
        )}
      </section>

      {/* Shop Info Section */}
      <section className="mt-12 border-t pt-12">
        <div className="grid md:grid-cols-3 gap-8">
          {/* Delivery Info */}
          {currentShop.settings?.delivery_enabled && (
            <div className="text-center p-6 rounded-lg bg-muted/50">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <svg className="w-6 h-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="font-semibold mb-2">Local Delivery</h3>
              <p className="text-sm text-muted-foreground">
                We deliver to select areas. Enter your pincode at checkout.
              </p>
            </div>
          )}

          {/* Pickup Info */}
          {currentShop.settings?.pickup_enabled && (
            <div className="text-center p-6 rounded-lg bg-muted/50">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <svg className="w-6 h-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
              </div>
              <h3 className="font-semibold mb-2">Store Pickup</h3>
              <p className="text-sm text-muted-foreground">
                {currentShop.settings?.pickup_hours || 'Visit our store to pickup your order'}
              </p>
            </div>
          )}

          {/* Contact Info */}
          <div className="text-center p-6 rounded-lg bg-muted/50">
            <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
              <svg className="w-6 h-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
              </svg>
            </div>
            <h3 className="font-semibold mb-2">Need Help?</h3>
            <p className="text-sm text-muted-foreground">
              Contact us on WhatsApp for any questions
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
