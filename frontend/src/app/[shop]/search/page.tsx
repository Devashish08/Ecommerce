'use client';

import { use, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Search } from 'lucide-react';
import { Breadcrumb } from '@/components/common/Breadcrumb';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { ProductGrid } from '@/components/shop/ProductGrid';
import { Input } from '@/components/ui/input';
import { shopApi } from '@/lib/api';
import { useShopStore } from '@/store';
import type { Product } from '@/types';

interface SearchPageProps {
  params: Promise<{ shop: string }>;
}

export default function SearchPage({ params }: SearchPageProps) {
  const { shop } = use(params);
  const searchParams = useSearchParams();
  const query = searchParams.get('q')?.trim() || '';
  const { currentShop } = useShopStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    async function loadResults() {
      if (!currentShop || !query) {
        setProducts([]);
        return;
      }

      setIsLoading(true);
      const response = await shopApi.searchProducts(currentShop.slug, query);
      if (response.success && response.data) {
        setProducts(response.data);
      } else {
        setProducts([]);
      }
      setIsLoading(false);
    }

    loadResults();
  }, [currentShop, query]);

  if (!currentShop) {
    return <PageLoader />;
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <Breadcrumb
        items={[
          { label: currentShop.name, href: `/${shop}` },
          { label: 'Search' },
        ]}
        className="mb-6"
      />

      <div className="mb-8 space-y-4">
        <div>
          <h1 className="text-2xl font-bold">Search Results</h1>
          <p className="text-muted-foreground">
            {query ? `Results for "${query}"` : 'Enter a search term to find products'}
          </p>
        </div>

        <form action={`/${shop}/search`} className="relative max-w-xl">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            name="q"
            defaultValue={query}
            placeholder="Search products..."
            className="pl-10"
          />
        </form>
      </div>

      {isLoading ? (
        <PageLoader />
      ) : (
        <ProductGrid
          products={products}
          emptyMessage={query ? 'No products matched your search.' : 'Search for a product to begin.'}
        />
      )}
    </div>
  );
}
