'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { SafeImage } from '@/components/common/SafeImage';
import { adminApi } from '@/lib/api';
import { safeImageUrl } from '@/lib/utils';
import type { Category, CreateCategoryInput, UpdateCategoryInput } from '@/types';
import { ImageIcon, Upload, X } from 'lucide-react';

interface CategoryFormProps {
  initialData?: Category | null;
  onSubmit: (data: CreateCategoryInput | UpdateCategoryInput) => Promise<void>;
  onCancel: () => void;
}

function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function CategoryForm({ initialData, onSubmit, onCancel }: CategoryFormProps) {
  const t = useTranslations('AdminCategories.form');
  const [name, setName] = useState(initialData?.name || '');
  const [slug, setSlug] = useState(initialData?.slug || '');
  const [imageUrl, setImageUrl] = useState(initialData?.image_url || '');
  const [sortOrder, setSortOrder] = useState(String(initialData?.sort_order ?? 0));
  const [isActive, setIsActive] = useState(initialData?.is_active ?? true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);

  const isEditing = !!initialData;

  useEffect(() => {
    setName(initialData?.name || '');
    setSlug(initialData?.slug || '');
    setImageUrl(initialData?.image_url || '');
    setSortOrder(String(initialData?.sort_order ?? 0));
    setIsActive(initialData?.is_active ?? true);
    setSlugManuallyEdited(false);
    setError(null);
  }, [initialData]);

  // Auto-generate slug from name when creating new category
  useEffect(() => {
    if (!isEditing && !slugManuallyEdited && name) {
      setSlug(generateSlug(name));
    }
  }, [name, isEditing, slugManuallyEdited]);

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setName(e.target.value);
  };

  const handleSlugChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSlugManuallyEdited(true);
    setSlug(generateSlug(e.target.value));
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setError(t('selectImageType'));
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        setError(t('imageTooLarge'));
        return;
      }

      setIsUploading(true);
      setError(null);
      const response = await adminApi.uploadImage(file);
      if (response.success && response.data) {
        setImageUrl(response.data.url);
      } else {
        setError(response.error?.message || t('uploadFailed'));
      }
    } catch {
      setError(t('uploadFailed'));
    } finally {
      setIsUploading(false);
      input.value = '';
    }
  };

  const handleRemoveImage = () => {
    setImageUrl('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      setError(t('nameRequired'));
      return;
    }
    if (!slug.trim()) {
      setError(t('slugRequired'));
      return;
    }

    const parsedSortOrder = Number.parseInt(sortOrder, 10);
    if (!Number.isFinite(parsedSortOrder)) {
      setError(t('sortInvalid'));
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const data: CreateCategoryInput | UpdateCategoryInput = {
        name: name.trim(),
        slug: slug.trim(),
        image_url: imageUrl || undefined,
        sort_order: parsedSortOrder,
        is_active: isActive,
      };

      await onSubmit(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div role="alert" className="rounded-md bg-destructive-soft p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="name">{t('name')}</Label>
        <Input
          id="name"
          value={name}
          onChange={handleNameChange}
          placeholder={t('namePlaceholder')}
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="slug">{t('slug')}</Label>
        <Input
          id="slug"
          value={slug}
          onChange={handleSlugChange}
          placeholder={t('slugPlaceholder')}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="space-y-2">
          <Label htmlFor="sort_order">{t('sortOrder')}</Label>
          <Input
            id="sort_order"
            type="number"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            min={0}
          />
        </div>
        <div className="flex min-h-11 items-center gap-3 rounded-md border px-3">
          <Switch
            id="is_active"
            checked={isActive}
            onCheckedChange={setIsActive}
          />
          <Label htmlFor="is_active" className="min-h-11 flex-1">{t('active')}</Label>
        </div>
      </div>

      <div className="space-y-2">
        <Label>{t('image')}</Label>
        {safeImageUrl(imageUrl, '') ? (
          <div className="relative size-40 overflow-hidden rounded-md border">
            <SafeImage src={safeImageUrl(imageUrl, '')} alt={t('imageAlt')} />
            <button
              type="button"
              onClick={handleRemoveImage}
              aria-label={t('removeImage')}
              className="absolute right-1 top-1 flex size-11 items-center justify-center rounded-full bg-background/80 hover:bg-background"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="border-2 border-dashed rounded-md p-6">
            <label className="flex flex-col items-center justify-center cursor-pointer">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleImageUpload}
                className="hidden"
                disabled={isUploading}
              />
              {isUploading ? (
                <LoadingSpinner size="md" />
              ) : (
                <>
                  <div className="p-3 bg-muted rounded-full mb-2">
                    <ImageIcon className="h-6 w-6 text-muted-foreground" />
                  </div>
                  <span className="text-sm text-muted-foreground flex items-center gap-1">
                    <Upload className="h-4 w-4" aria-hidden="true" /> {t('clickToUpload')}
                  </span>
                  <span className="text-xs text-muted-foreground mt-1">
                    {t('formatsHint')}
                  </span>
                </>
              )}
            </label>
          </div>
        )}
      </div>

      <div className="flex flex-col-reverse gap-2 pt-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('cancel')}
        </Button>
        <Button type="submit" disabled={isSubmitting || isUploading}>
          {isSubmitting ? (
            <>
              <LoadingSpinner size="sm" />
              {isEditing ? t('updating') : t('creating')}
            </>
          ) : (
            isEditing ? t('update') : t('create')
          )}
        </Button>
      </div>
    </form>
  );
}
