'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { useSearchParams } from 'next/navigation';
import { Plus, Minus, Pencil, Trash2, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorDisplay } from '@/components/common/ErrorDisplay';
import { SafeImage } from '@/components/common/SafeImage';
import { adminApi } from '@/lib/api';
import { formatPrice, safeImageUrl } from '@/lib/utils';
import type { Product, Category, Pagination, ProductStockChange } from '@/types';

export default function AdminProductsPage() {
  const t = useTranslations('AdminProducts.stock');
  const tp = useTranslations('AdminProducts');
  const router = useRouter();
  const searchParams = useSearchParams();

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const requestId = useRef(0);
  const deleting = useRef(false);
  // The products whose stock change is on its way. A row takes one change at a time, so
  // the number shown is always the answer to the last request.
  const [stockBusy, setStockBusy] = useState<ReadonlySet<string>>(new Set());
  const stockBusyIds = useRef(new Set<string>());

  // Filter states
  const [searchQuery, setSearchQuery] = useState(searchParams.get('search') || '');
  const [selectedCategory, setSelectedCategory] = useState(
    searchParams.get('category') || ''
  );
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || 'all');
  const [stockFilter, setStockFilter] = useState(searchParams.get('stock') || 'all');
  const [currentPage, setCurrentPage] = useState(
    parseInt(searchParams.get('page') || '1', 10)
  );

  // Fetch categories on mount
  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const response = await adminApi.getCategories();
        if (response.success && response.data) {
          setCategories(response.data);
        }
      } catch (error) {
        console.error('Failed to fetch categories:', error);
      }
    };
    fetchCategories();
  }, []);

  // Fetch products
  const fetchProducts = useCallback(async () => {
    requestId.current += 1;
    const id = requestId.current;
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', currentPage.toString());
      params.set('limit', '10');

      if (searchQuery.trim()) {
        params.set('search', searchQuery.trim());
      }
      if (selectedCategory) {
        params.set('category_id', selectedCategory);
      }
      if (statusFilter !== 'all') {
        params.set('status', statusFilter);
      }
      if (stockFilter === 'low') {
        params.set('low_stock', 'true');
      }

      const response = await adminApi.getProducts(params);
      if (id !== requestId.current) return;
      if (response.success && response.data) {
        setProducts(response.data.items);
        setPagination(response.data.pagination);
      } else {
        setError(response.error?.message || tp('loadFailed'));
      }
    } catch {
      if (id === requestId.current) setError(tp('loadFailed'));
    } finally {
      if (id === requestId.current) setIsLoading(false);
    }
  }, [currentPage, searchQuery, selectedCategory, statusFilter, stockFilter, tp]);

  useEffect(() => {
    fetchProducts();
    return () => { requestId.current += 1; };
  }, [fetchProducts]);

  // Update URL params
  useEffect(() => {
    const params = new URLSearchParams();
    if (searchQuery) params.set('search', searchQuery);
    if (selectedCategory) params.set('category', selectedCategory);
    if (statusFilter !== 'all') params.set('status', statusFilter);
    if (stockFilter !== 'all') params.set('stock', stockFilter);
    if (currentPage > 1) params.set('page', currentPage.toString());

    const queryString = params.toString();
    router.replace(`/admin/products${queryString ? `?${queryString}` : ''}`, {
      scroll: false,
    });
  }, [searchQuery, selectedCategory, statusFilter, stockFilter, currentPage, router]);

  const handleSearch = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    setCurrentPage(1);
  }, []);

  const handleCategoryChange = useCallback((value: string) => {
    setSelectedCategory(value === 'all' ? '' : value);
    setCurrentPage(1);
  }, []);

  const handleStatusChange = useCallback((value: string) => {
    setStatusFilter(value);
    setCurrentPage(1);
  }, []);

  const handleStockFilterChange = useCallback((value: string) => {
    setStockFilter(value);
    setCurrentPage(1);
  }, []);

  const handleDeleteClick = useCallback((product: Product) => {
    setDeleteError(null);
    setProductToDelete(product);
    setDeleteDialogOpen(true);
  }, []);

  const handleDeleteConfirm = useCallback(async () => {
    if (!productToDelete || deleting.current) return;

    deleting.current = true;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const response = await adminApi.deleteProduct(productToDelete.id);
      if (response.success) {
        setProducts((prev) => prev.filter((p) => p.id !== productToDelete.id));
        setDeleteDialogOpen(false);
        setProductToDelete(null);
      } else {
        setDeleteError(response.error?.message || tp('deactivateFailed'));
      }
    } catch {
      setDeleteError(tp('deactivateFailed'));
    } finally {
      deleting.current = false;
      setIsDeleting(false);
    }
  }, [productToDelete, tp]);

  const changeStock = useCallback(async (product: Product, change: ProductStockChange) => {
    if (stockBusyIds.current.has(product.id)) return;
    stockBusyIds.current.add(product.id);
    setStockBusy(new Set(stockBusyIds.current));
    try {
      const response = await adminApi.changeProductStock(product.id, change);
      if (response.success && response.data) {
        const { stock } = response.data;
        setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, stock } : p)));
      } else {
        toast.error(response.error?.message || t('failed'));
      }
    } catch {
      toast.error(t('failed'));
    } finally {
      stockBusyIds.current.delete(product.id);
      setStockBusy(new Set(stockBusyIds.current));
    }
  }, [t]);

  const getCategoryName = (categoryId: string | undefined) => {
    if (!categoryId) return tp('uncategorized');
    const category = categories.find((c) => c.id === categoryId);
    return category?.name || tp('unknownCategory');
  };

  const pill = 'inline-flex rounded-full border px-2 py-0.5 text-xs font-medium';
  const getStockStatus = (stock: number, threshold: number) => {
    if (stock === 0) {
      return <span className={`${pill} border-destructive/25 bg-destructive-soft text-destructive`}>{tp('outOfStock')}</span>;
    }
    if (stock <= threshold) {
      return <span className={`${pill} border-warning/25 bg-warning-soft text-warning`}>{tp('lowStock')}</span>;
    }
    return <span className={`${pill} border-success/25 bg-success-soft text-success`}>{t('inStock')}</span>;
  };

  // One table for every screen: on a phone each row is laid out as a card, so the
  // stock buttons are in reach without a sideways scroll.
  const rowClass =
    'grid grid-cols-[4rem_minmax(0,1fr)_auto] gap-x-3 gap-y-2 rounded-lg border bg-card p-3 shadow-card md:table-row md:rounded-none md:border-0 md:border-b md:shadow-none';
  const cellClass = 'block md:table-cell md:p-3 md:align-middle';
  const headClass = 'p-3 text-left font-medium text-muted-foreground';

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">{tp('title')}</h1>
          <p className="hidden text-muted-foreground sm:block">{tp('subtitle')}</p>
        </div>
        <Button asChild className="h-11 shrink-0">
          <Link href="/admin/products/new">
            <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
            {tp('add')}
          </Link>
        </Button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-2 gap-2 lg:flex">
        <form onSubmit={handleSearch} className="col-span-2 flex flex-1 gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              placeholder={tp('searchPlaceholder')}
              aria-label={tp('searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
              className="h-11 pl-9"
            />
          </div>
          <Button type="submit" variant="secondary" className="hidden h-11 sm:inline-flex">
            {tp('search')}
          </Button>
        </form>

        <Select value={selectedCategory || 'all'} onValueChange={handleCategoryChange}>
          <SelectTrigger aria-label={tp('categoryFilter')} className="col-span-2 h-11! w-full lg:w-[180px]">
            <SelectValue placeholder={tp('allCategories')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tp('allCategories')}</SelectItem>
            {categories.map((category) => (
              <SelectItem key={category.id} value={category.id}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={statusFilter} onValueChange={handleStatusChange}>
          <SelectTrigger aria-label={tp('statusFilter')} className="h-11! w-full lg:w-[150px]">
            <SelectValue placeholder={tp('colStatus')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tp('allStatuses')}</SelectItem>
            <SelectItem value="active">{tp('active')}</SelectItem>
            <SelectItem value="inactive">{tp('inactive')}</SelectItem>
          </SelectContent>
        </Select>

        <Select value={stockFilter} onValueChange={handleStockFilterChange}>
          <SelectTrigger aria-label={tp('stockFilter')} className="h-11! w-full lg:w-[150px]">
            <SelectValue placeholder={tp('colStock')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tp('allStock')}</SelectItem>
            <SelectItem value="low">{tp('lowStockOnly')}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Products */}
      {error ? <ErrorDisplay title={tp('loadFailedTitle')} message={error} onRetry={fetchProducts} /> : (
        <div className="md:rounded-lg md:border md:bg-card">
          <table className="block w-full text-sm md:table">
            <thead className="hidden border-b md:table-header-group">
              <tr>
                <th className={`${headClass} w-[80px]`}>{tp('colImage')}</th>
                <th className={headClass}>{tp('colName')}</th>
                <th className={headClass}>{tp('colCategory')}</th>
                <th className={headClass}>{tp('colPrice')}</th>
                <th className={headClass}>{tp('colStock')}</th>
                <th className={headClass}>{tp('colStatus')}</th>
                <th className={`${headClass} w-[100px]`}>{tp('colActions')}</th>
              </tr>
            </thead>
            <tbody className="block space-y-3 md:table-row-group md:space-y-0">
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className={rowClass}>
                    <td className={cellClass}><Skeleton className="h-16 w-16 rounded md:h-12 md:w-12" /></td>
                    <td className={cellClass}><Skeleton className="h-4 w-32" /></td>
                    <td className={`${cellClass} hidden`}><Skeleton className="h-4 w-24" /></td>
                    <td className={cellClass}><Skeleton className="h-4 w-12" /></td>
                    <td className={`${cellClass} col-span-3`}><Skeleton className="h-11 w-40" /></td>
                    <td className={`${cellClass} hidden`}><Skeleton className="h-6 w-16" /></td>
                    <td className={`${cellClass} hidden`}><Skeleton className="h-8 w-20" /></td>
                  </tr>
                ))
              ) : products.length === 0 ? (
                <tr className="block md:table-row">
                  <td colSpan={7} className="block px-3 py-10 text-center text-muted-foreground md:table-cell">
                    {tp('empty')}
                  </td>
                </tr>
              ) : (
                products.map((product) => (
                  <tr key={product.id} className={rowClass}>
                    <td className={`${cellClass} col-start-1 row-span-2 row-start-1`}>
                      <SafeImage
                        src={safeImageUrl(product.images[0], '')}
                        alt=""
                        width={96}
                        className="h-16 w-16 rounded bg-muted object-cover md:h-12 md:w-12"
                      />
                    </td>
                    <td className={`${cellClass} col-start-2 row-start-1 min-w-0`}>
                      <div className="font-medium">{product.name}</div>
                      {product.sku && (
                        <div className="text-xs text-muted-foreground">{tp('sku', { sku: product.sku })}</div>
                      )}
                    </td>
                    <td className={`${cellClass} col-start-2 row-start-2 text-xs text-muted-foreground md:text-sm md:text-foreground`}>
                      {getCategoryName(product.category_id)}
                    </td>
                    <td className={`${cellClass} col-start-3 row-start-1 text-right font-semibold md:text-left md:font-normal`}>
                      <div>{formatPrice(product.price)}</div>
                      {product.compare_price != null && product.compare_price > 0 && (
                        <div className="text-xs font-normal text-muted-foreground line-through">
                          {formatPrice(product.compare_price)}
                        </div>
                      )}
                    </td>
                    <td className={`${cellClass} col-span-3 row-start-3 border-t pt-2 md:border-t-0`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="size-11"
                            aria-label={t('decrease', { name: product.name })}
                            disabled={stockBusy.has(product.id) || product.stock <= 0}
                            onClick={() => void changeStock(product, { delta: -1 })}
                          >
                            <Minus className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          <output className="min-w-10 text-center text-base font-semibold tabular-nums">
                            {product.stock}
                          </output>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="size-11"
                            aria-label={t('increase', { name: product.name })}
                            disabled={stockBusy.has(product.id)}
                            onClick={() => void changeStock(product, { delta: 1 })}
                          >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                        {getStockStatus(product.stock, product.low_stock_threshold)}
                        {product.stock > 0 && (
                          <Button
                            type="button"
                            variant="ghost"
                            className="ml-auto h-11 md:ml-0"
                            disabled={stockBusy.has(product.id)}
                            onClick={() => void changeStock(product, { stock: 0 })}
                          >
                            {t('soldOut')}
                          </Button>
                        )}
                      </div>
                    </td>
                    <td className={`${cellClass} col-start-3 row-start-2 text-right md:text-left`}>
                      <span className={`${pill} ${product.is_active ? 'border-transparent bg-brand-soft text-primary' : 'border-transparent bg-muted text-muted-foreground'}`}>
                        {product.is_active ? tp('active') : tp('draft')}
                      </span>
                    </td>
                    <td className={`${cellClass} col-span-3 row-start-4`}>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" asChild className="h-11 flex-1 md:size-9 md:flex-none md:border-0 md:p-0">
                          <Link href={`/admin/products/${product.id}/edit`}>
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                            <span className="md:sr-only">{tp('edit')}</span>
                          </Link>
                        </Button>
                        <Button
                          variant="outline"
                          className="size-11 p-0 md:size-9 md:border-0"
                          onClick={() => handleDeleteClick(product)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                          <span className="sr-only">{tp('delete')}</span>
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {!error && pagination && pagination.total_pages > 1 && (
        <div className="flex flex-col items-center gap-2 md:flex-row md:justify-between">
          <p className="text-sm text-muted-foreground">
            {tp('showing', {
              from: (pagination.page - 1) * pagination.limit + 1,
              to: Math.min(pagination.page * pagination.limit, pagination.total),
              total: pagination.total,
            })}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              className="h-11"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1 || isLoading}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              {tp('previous')}
            </Button>
            <span className="text-sm">{tp('page', { page: pagination.page, pages: pagination.total_pages })}</span>
            <Button
              variant="outline"
              className="h-11"
              onClick={() => setCurrentPage((p) => Math.min(pagination.total_pages, p + 1))}
              disabled={currentPage === pagination.total_pages || isLoading}
            >
              {tp('next')}
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={(open) => { if (!deleting.current) setDeleteDialogOpen(open); }}>
        <DialogContent showCloseButton={!isDeleting}>
          <DialogHeader>
            <DialogTitle>{tp('deactivateTitle')}</DialogTitle>
            <DialogDescription>{tp('deactivateText', { name: productToDelete?.name ?? '' })}</DialogDescription>
          </DialogHeader>
          {deleteError && <p role="alert" className="text-sm text-destructive">{deleteError}</p>}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" className="h-11" disabled={isDeleting}>
                {tp('cancel')}
              </Button>
            </DialogClose>
            <Button variant="destructive" className="h-11" onClick={handleDeleteConfirm} disabled={isDeleting}>
              {isDeleting ? tp('deactivating') : tp('deactivate')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
