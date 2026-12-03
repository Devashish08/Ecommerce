'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Pagination, Product } from '@/types';
import { shopApi } from '@/lib/api';
import { ProductCard } from './ProductCard';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorDisplay } from '@/components/common/ErrorDisplay';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { Button } from '@/components/ui/button';
import { Package } from 'lucide-react';

interface ProductGridProps {
  products: Product[];
  emptyMessage?: string;
}

export function ProductGrid({ products, emptyMessage = 'No products found' }: ProductGridProps) {
  if (products.length === 0) {
    return (
      <EmptyState
        icon={<Package className="h-12 w-12" />}
        title="No products"
        description={emptyMessage}
      />
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4">
      {products.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}

interface PaginatedProductGridProps {
  shopSlug: string;
  query: string;
  emptyMessage?: string;
  errorTitle?: string;
  disabled?: boolean;
}

export function PaginatedProductGrid(props: PaginatedProductGridProps) {
  // A new shop/filter/search starts a fresh list; old requests cannot update it.
  return <ProductResults key={`${props.shopSlug}?${props.query}`} {...props} />;
}

function ProductResults({ shopSlug, query, emptyMessage, errorTitle = 'Unable to load products', disabled = false }: PaginatedProductGridProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);
  const requestId = useRef(0);

  const loadPage = useCallback(async (page: number) => {
    if (pending.current) return;
    pending.current = true;
    requestId.current += 1;
    const id = requestId.current;
    setIsLoading(true);
    setError(null);
    const params = new URLSearchParams(query);
    params.set('page', String(page));
    params.set('limit', '20');
    try {
      const response = await shopApi.getProducts(shopSlug, params);
      if (id !== requestId.current) return;
      if (response.success && response.data) {
        const { items, pagination } = response.data;
        setProducts((previous) => page === 1 ? items : Array.from(new Map([...previous, ...items].map((product) => [product.id, product])).values()));
        setPagination(pagination);
      } else {
        setError(response.error?.message || 'Failed to load products');
      }
    } catch {
      if (id === requestId.current) setError('Failed to load products');
    } finally {
      if (id === requestId.current) {
        pending.current = false;
        setIsLoading(false);
      }
    }
  }, [shopSlug, query]);

  useEffect(() => {
    void loadPage(1);
    return () => {
      requestId.current += 1;
      pending.current = false;
    };
  }, [loadPage]);

  if (!pagination) {
    return isLoading ? <PageLoader /> : (
      <ErrorDisplay title={errorTitle} message={error || 'Failed to load products'} onRetry={() => void loadPage(1)} />
    );
  }

  return (
    <div>
      <p className="text-muted-foreground mb-4">{pagination.total} products found</p>
      <ProductGrid products={products} emptyMessage={emptyMessage} />
      {error && <p role="alert" className="mt-4 text-destructive">{error}</p>}
      {pagination.page < pagination.total_pages && (
        <div className="mt-8 text-center">
          <Button variant="outline" disabled={isLoading || disabled} onClick={() => void loadPage(pagination.page + 1)}>
            {isLoading ? 'Loading…' : error ? 'Try Again' : 'Load More'}
          </Button>
        </div>
      )}
    </div>
  );
}
