'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProductForm, type ProductFormSubmitData } from '@/components/admin/ProductForm';
import { adminApi } from '@/lib/api';
import type { Product } from '@/types';

export default function EditProductPage() {
  const t = useTranslations('AdminProducts');
  const router = useRouter();
  const params = useParams();
  const productId = params.id as string;

  const [product, setProduct] = useState<Product | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch product data
  useEffect(() => {
    const fetchProduct = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await adminApi.getProduct(productId);

        if (response.success && response.data) {
          setProduct(response.data);
        } else {
          setError(response.error?.message || t('fetchFailed'));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : t('genericError'));
      } finally {
        setIsLoading(false);
      }
    };

    if (productId) {
      fetchProduct();
    }
  }, [productId, t]);

  const handleSubmit = async (data: ProductFormSubmitData) => {
    setIsSaving(true);
    setError(null);

    try {
      const response = await adminApi.updateProduct(productId, data);

      if (response.success && response.data) {
        router.push('/admin/products');
      } else {
        setError(response.error?.message || t('updateFailed'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('genericError'));
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-[50vh] items-center justify-center">
        <div className="flex flex-col items-center gap-2">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{t('loading')}</p>
        </div>
      </div>
    );
  }

  if (error && !product) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-2 md:gap-4">
          <Button variant="ghost" size="icon" asChild>
            <Link href="/admin/products">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">{t('backToProducts')}</span>
            </Link>
          </Button>
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">{t('editTitle')}</h1>
        </div>

        <div className="rounded-md bg-destructive-soft p-4 text-destructive">
          {error}
        </div>

        <Button asChild>
          <Link href="/admin/products">{t('backToProductsButton')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-2 md:gap-4">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/admin/products">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">{t('backToProducts')}</span>
          </Link>
        </Button>
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">{t('editTitle')}</h1>
          <p className="truncate text-muted-foreground">{t('editSubtitle', { name: product?.name ?? '' })}</p>
        </div>
      </div>

      {/* Form */}
      {product && (
        <div className="rounded-lg border bg-card p-4 shadow-card md:p-6">
          <ProductForm
            initialData={product}
            onSubmit={handleSubmit}
            isLoading={isSaving}
            submitError={error}
          />
        </div>
      )}
    </div>
  );
}
