'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProductForm, type ProductFormSubmitData } from '@/components/admin/ProductForm';
import { adminApi } from '@/lib/api';

export default function NewProductPage() {
  const t = useTranslations('AdminProducts');
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (data: ProductFormSubmitData) => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await adminApi.createProduct(data);

      if (response.success && response.data) {
        router.push('/admin/products');
      } else {
        setError(response.error?.message || t('createFailed'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('genericError'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Header */}
      <div className="flex items-center gap-2 md:gap-4">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/admin/products">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">{t('backToProducts')}</span>
          </Link>
        </Button>
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">{t('newTitle')}</h1>
          <p className="text-muted-foreground">{t('newSubtitle')}</p>
        </div>
      </div>

      {/* Form */}
      <div className="rounded-lg border bg-card p-4 shadow-card md:p-6">
        <ProductForm onSubmit={handleSubmit} isLoading={isLoading} submitError={error} />
      </div>
    </div>
  );
}
