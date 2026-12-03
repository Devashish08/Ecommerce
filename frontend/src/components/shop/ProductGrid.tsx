'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PaginatedResponse, Pagination, Product } from '@/types';
import { shopApi } from '@/lib/api';
import { PRODUCT_LIST_PAGE_SIZE } from '@/lib/productList';
import { ProductCard } from './ProductCard';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorDisplay } from '@/components/common/ErrorDisplay';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { Button } from '@/components/ui/button';
import { Package } from 'lucide-react';
import { useTranslations } from 'next-intl';

interface ProductGridProps {
  products: Product[];
  emptyMessage?: string;
}

export function ProductGrid({ products, emptyMessage }: ProductGridProps) {
  const t = useTranslations('Common.productGrid');
  if (products.length === 0) {
    return (
      <EmptyState
        icon={<Package className="h-12 w-12" />}
        title={t('emptyTitle')}
        description={emptyMessage ?? t('emptyDefault')}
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
  // Page one of exactly this shop and query, already loaded (on the server). The list then starts with it.
  initial?: PaginatedResponse<Product>;
}

export function PaginatedProductGrid(props: PaginatedProductGridProps) {
  // A new shop/filter/search starts a fresh list; old requests cannot update it.
  return <ProductResults key={`${props.shopSlug}?${props.query}`} {...props} />;
}

function ProductResults({ shopSlug, query, emptyMessage, errorTitle, disabled = false, initial }: PaginatedProductGridProps) {
  const t = useTranslations('Common.productGrid');
  const tc = useTranslations('Common');
  // Only the value at mount counts: this component is remounted for every new shop or query.
  const [seed] = useState(initial);
  const [products, setProducts] = useState<Product[]>(seed?.items ?? []);
  const [pagination, setPagination] = useState<Pagination | null>(seed?.pagination ?? null);
  const [isLoading, setIsLoading] = useState(!seed);
  // An empty string is a failure without a server message; the screen then words it in the customer's language.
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
    params.set('limit', String(PRODUCT_LIST_PAGE_SIZE));
    try {
      const response = await shopApi.getProducts(shopSlug, params);
      if (id !== requestId.current) return;
      if (response.success && response.data) {
        const { items, pagination } = response.data;
        setProducts((previous) => page === 1 ? items : Array.from(new Map([...previous, ...items].map((product) => [product.id, product])).values()));
        setPagination(pagination);
      } else {
        setError(response.error?.message || '');
      }
    } catch {
      if (id === requestId.current) setError('');
    } finally {
      if (id === requestId.current) {
        pending.current = false;
        setIsLoading(false);
      }
    }
  }, [shopSlug, query]);

  useEffect(() => {
    if (!seed) void loadPage(1);
    return () => {
      requestId.current += 1;
      pending.current = false;
    };
  }, [loadPage, seed]);

  if (!pagination) {
    return isLoading ? <PageLoader /> : (
      <ErrorDisplay title={errorTitle ?? t('loadFailedTitle')} message={error || t('loadFailed')} onRetry={() => void loadPage(1)} />
    );
  }

  return (
    <div>
      <p className="text-muted-foreground mb-4">{t('found', { count: pagination.total })}</p>
      <ProductGrid products={products} emptyMessage={emptyMessage} />
      {error !== null && <p role="alert" className="mt-4 text-destructive">{error || t('loadFailed')}</p>}
      {pagination.page < pagination.total_pages && (
        <div className="mt-8 text-center">
          <Button variant="outline" disabled={isLoading || disabled} onClick={() => void loadPage(pagination.page + 1)}>
            {isLoading ? tc('loading') : error !== null ? tc('retry') : tc('loadMore')}
          </Button>
        </div>
      )}
    </div>
  );
}
