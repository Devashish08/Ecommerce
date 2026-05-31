'use client';

import { useEffect, useMemo, useState, use } from 'react';
import { useShopStore } from '@/store';
import { shopApi } from '@/lib/api';
import { ProductGrid } from '@/components/shop/ProductGrid';
import { Breadcrumb } from '@/components/common/Breadcrumb';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { ErrorDisplay } from '@/components/common/ErrorDisplay';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { SlidersHorizontal } from 'lucide-react';
import type { Product, Category, Pagination } from '@/types';

interface CategoryPageProps {
  params: Promise<{ shop: string; slug: string }>;
}

type SortOption = 'newest' | 'price_asc' | 'price_desc';

type FilterControlsProps = {
  sortBy: SortOption;
  onSortByChange: (value: SortOption) => void;
  minPrice: string;
  onMinPriceChange: (value: string) => void;
  maxPrice: string;
  onMaxPriceChange: (value: string) => void;
  inStockOnly: boolean;
  onInStockOnlyChange: (value: boolean) => void;
  onReset: () => void;
};

function FilterControls({
  sortBy,
  onSortByChange,
  minPrice,
  onMinPriceChange,
  maxPrice,
  onMaxPriceChange,
  inStockOnly,
  onInStockOnlyChange,
  onReset,
}: FilterControlsProps) {
  return (
    <div className="space-y-6">
      {/* Sort */}
      <div>
        <Label className="mb-2 block">Sort By</Label>
        <Select value={sortBy} onValueChange={(v) => onSortByChange(v as SortOption)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">Newest First</SelectItem>
            <SelectItem value="price_asc">Price: Low to High</SelectItem>
            <SelectItem value="price_desc">Price: High to Low</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Price Range */}
      <div>
        <Label className="mb-2 block">Price Range</Label>
        <div className="flex gap-2">
          <Input
            type="number"
            placeholder="Min"
            value={minPrice}
            onChange={(e) => onMinPriceChange(e.target.value)}
            className="w-full"
          />
          <Input
            type="number"
            placeholder="Max"
            value={maxPrice}
            onChange={(e) => onMaxPriceChange(e.target.value)}
            className="w-full"
          />
        </div>
      </div>

      {/* In Stock Only */}
      <div className="flex items-center space-x-2">
        <Checkbox
          id="in-stock"
          checked={inStockOnly}
          onCheckedChange={(checked) => onInStockOnlyChange(checked === true)}
        />
        <Label htmlFor="in-stock">In Stock Only</Label>
      </div>

      {/* Reset */}
      <Button
        variant="outline"
        className="w-full"
        onClick={onReset}
      >
        Reset Filters
      </Button>
    </div>
  );
}

export default function CategoryPage({ params }: CategoryPageProps) {
  const { shop: shopSlug, slug: categorySlug } = use(params);

  const { currentShop, categories } = useShopStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [pagination, setPagination] = useState<Pagination | null>(null);

  // Filters
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);

  const category: Category | null = useMemo(() => {
    if (categorySlug === 'all') {
      return {
        id: 'all',
        name: 'All Products',
        slug: 'all',
        sort_order: 0,
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    }

    return categories.find((c) => c.slug === categorySlug) || null;
  }, [categorySlug, categories]);

  // Load products
  useEffect(() => {
    async function loadProducts() {
      if (!currentShop) return;

      setIsLoading(true);
      setError(null);
      const params = new URLSearchParams();

      if (categorySlug !== 'all') {
        params.set('category', categorySlug);
      }
      params.set('sort', sortBy);
      if (minPrice) params.set('min_price', minPrice);
      if (maxPrice) params.set('max_price', maxPrice);
      if (inStockOnly) params.set('in_stock', 'true');
      params.set('limit', '20');

      try {
        const response = await shopApi.getProducts(currentShop.slug, params);
        if (response.success && response.data) {
          setProducts(response.data.items || []);
          setPagination(response.data.pagination);
        } else {
          setProducts([]);
          setPagination(null);
          setError(response.error?.message || 'Failed to load category products');
        }
      } catch {
        setProducts([]);
        setPagination(null);
        setError('Failed to load category products');
      } finally {
        setIsLoading(false);
      }
    }

    loadProducts();
  }, [currentShop, categorySlug, sortBy, minPrice, maxPrice, inStockOnly, retryKey]);

  if (!currentShop) {
    return <PageLoader />;
  }

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Breadcrumb */}
      <Breadcrumb
        items={[
          { label: currentShop.name, href: `/${shopSlug}` },
          { label: category?.name || 'Category' },
        ]}
        className="mb-6"
      />

      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold">{category?.name || 'Products'}</h1>
          {pagination && (
            <p className="text-muted-foreground mt-1">
              {pagination.total} products found
            </p>
          )}
        </div>

        {/* Mobile Filter Button */}
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline" className="md:hidden">
              <SlidersHorizontal className="h-4 w-4 mr-2" />
              Filters
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[300px]">
            <h2 className="font-semibold mb-4">Filters</h2>
            <FilterControls
              sortBy={sortBy}
              onSortByChange={setSortBy}
              minPrice={minPrice}
              onMinPriceChange={setMinPrice}
              maxPrice={maxPrice}
              onMaxPriceChange={setMaxPrice}
              inStockOnly={inStockOnly}
              onInStockOnlyChange={setInStockOnly}
              onReset={() => {
                setSortBy('newest');
                setMinPrice('');
                setMaxPrice('');
                setInStockOnly(false);
              }}
            />
          </SheetContent>
        </Sheet>
      </div>

      <div className="flex gap-8">
        {/* Desktop Filters Sidebar */}
        <aside className="hidden md:block w-64 shrink-0">
          <div className="sticky top-24 p-4 border rounded-lg">
            <h2 className="font-semibold mb-4">Filters</h2>
            <FilterControls
              sortBy={sortBy}
              onSortByChange={setSortBy}
              minPrice={minPrice}
              onMinPriceChange={setMinPrice}
              maxPrice={maxPrice}
              onMaxPriceChange={setMaxPrice}
              inStockOnly={inStockOnly}
              onInStockOnlyChange={setInStockOnly}
              onReset={() => {
                setSortBy('newest');
                setMinPrice('');
                setMaxPrice('');
                setInStockOnly(false);
              }}
            />
          </div>
        </aside>

        {/* Products Grid */}
        <div className="flex-1">
          {isLoading ? (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {Array.from({ length: 9 }).map((_, i) => (
                <div key={i} className="space-y-3">
                  <Skeleton className="aspect-square w-full" />
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              ))}
            </div>
          ) : error ? (
            <ErrorDisplay
              title="Unable to load products"
              message={error}
              onRetry={() => setRetryKey((value) => value + 1)}
            />
          ) : (
            <ProductGrid
              products={products}
              emptyMessage={`No products found${category ? ` in ${category.name}` : ''}`}
            />
          )}

          {/* Load More */}
          {pagination && pagination.page < pagination.total_pages && (
            <div className="mt-8 text-center">
              <Button variant="outline">Load More</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
