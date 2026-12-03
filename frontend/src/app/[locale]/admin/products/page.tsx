'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import Image from 'next/image';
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorDisplay } from '@/components/common/ErrorDisplay';
import { adminApi } from '@/lib/api';
import { formatPrice, safeImageUrl } from '@/lib/utils';
import type { Product, Category, Pagination, ProductStockChange } from '@/types';

export default function AdminProductsPage() {
  const t = useTranslations('AdminProducts.stock');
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
        setError(response.error?.message || 'Failed to fetch products');
      }
    } catch {
      if (id === requestId.current) setError('Failed to fetch products');
    } finally {
      if (id === requestId.current) setIsLoading(false);
    }
  }, [currentPage, searchQuery, selectedCategory, statusFilter, stockFilter]);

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
        setDeleteError(response.error?.message || 'Failed to deactivate product');
      }
    } catch {
      setDeleteError('Failed to deactivate product');
    } finally {
      deleting.current = false;
      setIsDeleting(false);
    }
  }, [productToDelete]);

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
    if (!categoryId) return 'Uncategorized';
    const category = categories.find((c) => c.id === categoryId);
    return category?.name || 'Unknown';
  };

  const getStockStatus = (stock: number, threshold: number) => {
    if (stock === 0) {
      return <Badge variant="destructive">Out of Stock</Badge>;
    }
    if (stock <= threshold) {
      return <Badge variant="secondary">Low Stock</Badge>;
    }
    return <Badge variant="default">{t('inStock')}</Badge>;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Products</h1>
          <p className="text-muted-foreground">
            Manage your product catalog
          </p>
        </div>
        <Button asChild>
          <Link href="/admin/products/new">
            <Plus className="mr-2 h-4 w-4" />
            Add Product
          </Link>
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-4 lg:flex-row">
        <form onSubmit={handleSearch} className="flex flex-1 gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search products..."
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
              className="pl-9"
            />
          </div>
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </form>

        <Select value={selectedCategory || 'all'} onValueChange={handleCategoryChange}>
          <SelectTrigger className="w-full sm:w-[180px]">
            <SelectValue placeholder="All Categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {categories.map((category) => (
              <SelectItem key={category.id} value={category.id}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={statusFilter} onValueChange={handleStatusChange}>
          <SelectTrigger className="w-full sm:w-[150px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
          </SelectContent>
        </Select>

        <Select value={stockFilter} onValueChange={handleStockFilterChange}>
          <SelectTrigger className="w-full sm:w-[150px]">
            <SelectValue placeholder="Stock" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Stock</SelectItem>
            <SelectItem value="low">Low Stock</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      {error ? <ErrorDisplay title="Unable to load products" message={error} onRetry={fetchProducts} /> : <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[80px]">Image</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Price</TableHead>
              <TableHead>Stock</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-[100px]">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              // Loading skeletons
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell>
                    <Skeleton className="h-12 w-12 rounded" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-32" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-24" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-16" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-6 w-20" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-6 w-16" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-8 w-20" />
                  </TableCell>
                </TableRow>
              ))
            ) : products.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center">
                  No products found.
                </TableCell>
              </TableRow>
            ) : (
              products.map((product) => (
                <TableRow key={product.id}>
                  <TableCell>
                    <div className="relative h-12 w-12 overflow-hidden rounded bg-muted">
                      {safeImageUrl(product.images[0], '') ? (
                        <Image
                          src={safeImageUrl(product.images[0], '')}
                          alt={product.name}
                          fill
                          className="object-cover"
                          sizes="48px"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
                          No img
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{product.name}</div>
                    {product.sku && (
                      <div className="text-xs text-muted-foreground">
                        SKU: {product.sku}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>{getCategoryName(product.category_id)}</TableCell>
                  <TableCell>
                    <div>{formatPrice(product.price)}</div>
                    {product.compare_price != null && product.compare_price > 0 && (
                      <div className="text-xs text-muted-foreground line-through">
                        {formatPrice(product.compare_price)}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="space-y-2">
                      {getStockStatus(product.stock, product.low_stock_threshold)}
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label={t('decrease', { name: product.name })}
                          disabled={stockBusy.has(product.id) || product.stock <= 0}
                          onClick={() => void changeStock(product, { delta: -1 })}
                        >
                          <Minus className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <output className="min-w-10 text-center font-medium tabular-nums">
                          {product.stock}
                        </output>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label={t('increase', { name: product.name })}
                          disabled={stockBusy.has(product.id)}
                          onClick={() => void changeStock(product, { delta: 1 })}
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                      {product.stock > 0 && (
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={stockBusy.has(product.id)}
                          onClick={() => void changeStock(product, { stock: 0 })}
                        >
                          {t('soldOut')}
                        </Button>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {product.is_active ? (
                      <Badge variant="default">Active</Badge>
                    ) : (
                      <Badge variant="secondary">Draft</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        asChild
                      >
                        <Link href={`/admin/products/${product.id}/edit`}>
                          <Pencil className="h-4 w-4" />
                          <span className="sr-only">Edit</span>
                        </Link>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleDeleteClick(product)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                        <span className="sr-only">Delete</span>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>}

      {/* Pagination */}
      {!error && pagination && pagination.total_pages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Showing {(pagination.page - 1) * pagination.limit + 1} to{' '}
            {Math.min(pagination.page * pagination.limit, pagination.total)} of{' '}
            {pagination.total} products
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1 || isLoading}
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </Button>
            <span className="text-sm">
              Page {pagination.page} of {pagination.total_pages}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setCurrentPage((p) => Math.min(pagination.total_pages, p + 1))
              }
              disabled={currentPage === pagination.total_pages || isLoading}
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={(open) => { if (!deleting.current) setDeleteDialogOpen(open); }}>
        <DialogContent showCloseButton={!isDeleting}>
          <DialogHeader>
            <DialogTitle>Deactivate Product</DialogTitle>
            <DialogDescription>
              Are you sure you want to deactivate &quot;{productToDelete?.name}&quot;?
              Existing orders keep their product history.
            </DialogDescription>
          </DialogHeader>
          {deleteError && <p role="alert" className="text-sm text-destructive">{deleteError}</p>}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={isDeleting}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              variant="destructive"
              onClick={handleDeleteConfirm}
              disabled={isDeleting}
            >
              {isDeleting ? 'Deactivating...' : 'Deactivate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
