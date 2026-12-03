'use client';

import { useEffect, useId, useMemo, useState, use } from 'react';
import { useTranslations } from 'next-intl';
import { useShop } from '@/components/shop/ShopContext';
import { DEFAULT_PRODUCT_SORT } from '@/lib/productList';
import { rupeesToPaise } from '@/lib/utils';
import { PaginatedProductGrid } from '@/components/shop/ProductGrid';
import { Breadcrumb } from '@/components/common/Breadcrumb';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { SlidersHorizontal } from 'lucide-react';
import type { Category, PaginatedResponse, Product } from '@/types';

interface CategoryViewProps {
  params: Promise<{ shop: string; slug: string }>;
  // The first page in the default order, loaded on the server. Without it the browser loads the list.
  initialProducts?: PaginatedResponse<Product>;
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
  priceError: string | null;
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
  priceError,
}: FilterControlsProps) {
  const t = useTranslations('Category');
  const stockId = useId();
  return (
    <div className="space-y-6">
      {/* Sort */}
      <div>
        <Label className="mb-2 block">{t('sortBy')}</Label>
        <Select value={sortBy} onValueChange={(v) => onSortByChange(v as SortOption)}>
          <SelectTrigger aria-label={t('sortByLabel')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">{t('sortNewest')}</SelectItem>
            <SelectItem value="price_asc">{t('sortPriceAsc')}</SelectItem>
            <SelectItem value="price_desc">{t('sortPriceDesc')}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Price Range */}
      <div>
        <Label className="mb-2 block">{t('priceRange')}</Label>
        <div className="flex gap-2">
          <Input
            type="number"
            aria-label={t('minPriceLabel')}
            aria-invalid={Boolean(priceError)}
            min="0"
            step="0.01"
            placeholder={t('min')}
            value={minPrice}
            onChange={(e) => onMinPriceChange(e.target.value)}
            className="w-full"
          />
          <Input
            type="number"
            aria-label={t('maxPriceLabel')}
            aria-invalid={Boolean(priceError)}
            min="0"
            step="0.01"
            placeholder={t('max')}
            value={maxPrice}
            onChange={(e) => onMaxPriceChange(e.target.value)}
            className="w-full"
          />
        </div>
        {priceError && <p role="alert" className="mt-2 text-sm text-destructive">{priceError}</p>}
      </div>

      {/* In Stock Only */}
      <div className="flex items-center space-x-2">
        <Checkbox
          id={stockId}
          checked={inStockOnly}
          onCheckedChange={(checked) => onInStockOnlyChange(checked === true)}
        />
        <Label htmlFor={stockId}>{t('inStockOnly')}</Label>
      </div>

      {/* Reset */}
      <Button
        variant="outline"
        className="w-full"
        onClick={onReset}
      >
        {t('resetFilters')}
      </Button>
    </div>
  );
}

export function CategoryView({ params, initialProducts }: CategoryViewProps) {
  const t = useTranslations('Category');
  const { shop: shopSlug, slug: categorySlug } = use(params);

  const { currentShop, categories } = useShop();

  // Filters
  const [sortBy, setSortBy] = useState<SortOption>(DEFAULT_PRODUCT_SORT);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [prices, setPrices] = useState<{ min?: number; max?: number }>({});

  const min = minPrice === '' ? undefined : rupeesToPaise(Number(minPrice));
  const max = maxPrice === '' ? undefined : rupeesToPaise(Number(maxPrice));
  const priceError = Number(minPrice) < 0 || Number(maxPrice) < 0 || [min, max].some((value) => value !== undefined && (!Number.isSafeInteger(value) || value < 0))
    ? t('priceInvalid')
    : min !== undefined && max !== undefined && min > max
      ? t('priceOrder') : null;

  useEffect(() => {
    if (priceError || (min === prices.min && max === prices.max)) return;
    const timer = setTimeout(() => setPrices({ min, max }), 400);
    return () => clearTimeout(timer);
  }, [min, max, priceError, prices.min, prices.max]);

  const resetFilters = () => {
    setSortBy(DEFAULT_PRODUCT_SORT);
    setMinPrice('');
    setMaxPrice('');
    setPrices({});
    setInStockOnly(false);
  };
  const query = new URLSearchParams({ sort: sortBy });
  if (categorySlug !== 'all') query.set('category', categorySlug);
  if (prices.min !== undefined) query.set('min_price', String(prices.min));
  if (prices.max !== undefined) query.set('max_price', String(prices.max));
  if (inStockOnly) query.set('in_stock', 'true');
  const isDefaultList = sortBy === DEFAULT_PRODUCT_SORT && prices.min === undefined && prices.max === undefined && !inStockOnly;

  const category: Category | null = useMemo(() => {
    if (categorySlug === 'all') {
      return {
        id: 'all',
        name: t('allProducts'),
        slug: 'all',
        sort_order: 0,
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    }

    return categories.find((c) => c.slug === categorySlug) || null;
  }, [categorySlug, categories, t]);

  if (!currentShop) {
    return <PageLoader />;
  }

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Breadcrumb */}
      <Breadcrumb
        items={[
          { label: currentShop.name, href: `/${shopSlug}` },
          { label: category?.name || t('categoryFallback') },
        ]}
        className="mb-6"
      />

      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold">{category?.name || t('productsFallback')}</h1>
        </div>

        {/* Mobile Filter Button */}
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline" className="md:hidden">
              <SlidersHorizontal className="h-4 w-4 mr-2" />
              {t('filters')}
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[300px]">
            <SheetTitle>{t('filters')}</SheetTitle>
            <SheetDescription>{t('filtersDescription')}</SheetDescription>
            <FilterControls
              sortBy={sortBy}
              onSortByChange={setSortBy}
              minPrice={minPrice}
              onMinPriceChange={setMinPrice}
              maxPrice={maxPrice}
              onMaxPriceChange={setMaxPrice}
              inStockOnly={inStockOnly}
              onInStockOnlyChange={setInStockOnly}
              onReset={resetFilters}
              priceError={priceError}
            />
          </SheetContent>
        </Sheet>
      </div>

      <div className="flex gap-8">
        {/* Desktop Filters Sidebar */}
        <aside className="hidden md:block w-64 shrink-0">
          <div className="sticky top-24 p-4 border rounded-lg">
            <h2 className="font-semibold mb-4">{t('filters')}</h2>
            <FilterControls
              sortBy={sortBy}
              onSortByChange={setSortBy}
              minPrice={minPrice}
              onMinPriceChange={setMinPrice}
              maxPrice={maxPrice}
              onMaxPriceChange={setMaxPrice}
              inStockOnly={inStockOnly}
              onInStockOnlyChange={setInStockOnly}
              onReset={resetFilters}
              priceError={priceError}
            />
          </div>
        </aside>

        {/* Products Grid */}
        <div className="flex-1">
          <PaginatedProductGrid
            shopSlug={shopSlug}
            query={query.toString()}
            initial={isDefaultList ? initialProducts : undefined}
            disabled={Boolean(priceError) || min !== prices.min || max !== prices.max}
            emptyMessage={category ? t('emptyInCategory', { name: category.name }) : t('empty')}
          />
        </div>
      </div>
    </div>
  );
}
