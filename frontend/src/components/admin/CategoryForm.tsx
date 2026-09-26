'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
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
        setError('Please select a JPG, PNG, or WebP image');
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        setError('Image size must be less than 5MB');
        return;
      }

      setIsUploading(true);
      setError(null);
      const response = await adminApi.uploadImage(file);
      if (response.success && response.data) {
        setImageUrl(response.data.url);
      } else {
        setError(response.error?.message || 'Failed to upload image');
      }
    } catch {
      setError('Failed to upload image');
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
      setError('Name is required');
      return;
    }
    if (!slug.trim()) {
      setError('Slug is required');
      return;
    }

    const parsedSortOrder = Number.parseInt(sortOrder, 10);
    if (!Number.isFinite(parsedSortOrder)) {
      setError('Sort order must be a number');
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
      setError(err instanceof Error ? err.message : 'Failed to save category');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="bg-destructive/10 text-destructive text-sm p-3 rounded-md">
          {error}
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="name">Name *</Label>
        <Input
          id="name"
          value={name}
          onChange={handleNameChange}
          placeholder="Category name"
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="slug">Slug</Label>
        <Input
          id="slug"
          value={slug}
          onChange={handleSlugChange}
          placeholder="category-slug"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="space-y-2">
          <Label htmlFor="sort_order">Sort Order</Label>
          <Input
            id="sort_order"
            type="number"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            min={0}
          />
        </div>
        <div className="flex h-10 items-center gap-3 rounded-md border px-3">
          <Switch
            id="is_active"
            checked={isActive}
            onCheckedChange={setIsActive}
          />
          <Label htmlFor="is_active">Active</Label>
        </div>
      </div>

      <div className="space-y-2">
        <Label>Image</Label>
        {safeImageUrl(imageUrl, '') ? (
          <div className="relative w-32 h-32 rounded-md overflow-hidden border">
            <Image
              src={safeImageUrl(imageUrl, '')}
              alt="Category image"
              fill
              className="object-cover"
            />
            <button
              type="button"
              onClick={handleRemoveImage}
              aria-label="Remove category image"
              className="absolute top-1 right-1 p-1 bg-background/80 rounded-full hover:bg-background"
            >
              <X className="h-4 w-4" />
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
                    <Upload className="h-4 w-4" /> Click to upload
                  </span>
                  <span className="text-xs text-muted-foreground mt-1">
                    JPG, PNG, WebP up to 5MB
                  </span>
                </>
              )}
            </label>
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 pt-4">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting || isUploading}>
          {isSubmitting ? (
            <>
              <LoadingSpinner size="sm" />
              {isEditing ? 'Updating...' : 'Creating...'}
            </>
          ) : (
            isEditing ? 'Update Category' : 'Create Category'
          )}
        </Button>
      </div>
    </form>
  );
}
