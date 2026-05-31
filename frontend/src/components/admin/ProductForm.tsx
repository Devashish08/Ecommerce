'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ImageUpload } from './ImageUpload';
import { adminApi } from '@/lib/api';
import { paiseToRupees, rupeesToPaise } from '@/lib/utils';
import type { Product, Category, CreateProductInput, UpdateProductInput } from '@/types';
import { Loader2 } from 'lucide-react';

interface ProductFormProps {
  initialData?: Product;
  onSubmit: (data: CreateProductInput | UpdateProductInput) => Promise<void>;
  isLoading?: boolean;
}

export interface ProductFormData {
  name: string;
  slug: string;
  description: string;
  attributes: string;
  price: string;
  compare_price: string;
  stock: string;
  category_id: string;
  images: string[];
  is_active: boolean;
  low_stock_threshold: string;
  sku: string;
  hide_when_out_of_stock: boolean;
}

export interface ProductFormErrors {
  name?: string;
  slug?: string;
  price?: string;
  stock?: string;
  category_id?: string;
  images?: string;
  attributes?: string;
}

function formatAttributes(attributes?: Record<string, unknown>): string {
  if (!attributes || Object.keys(attributes).length === 0) {
    return '';
  }
  return JSON.stringify(attributes, null, 2);
}

function parseAttributes(value: string): Record<string, unknown> | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return {};
  }

  const parsed = JSON.parse(trimmed) as unknown;
  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
    throw new Error('Attributes must be a JSON object');
  }

  return parsed as Record<string, unknown>;
}

export function validateProductFormData(formData: ProductFormData): ProductFormErrors {
  const errors: ProductFormErrors = {};

  if (!formData.name.trim()) {
    errors.name = 'Name is required';
  }

  if (!formData.slug.trim()) {
    errors.slug = 'Slug is required';
  } else if (!/^[a-z0-9-]+$/.test(formData.slug)) {
    errors.slug = 'Slug can only contain lowercase letters, numbers, and hyphens';
  }

  const price = parseFloat(formData.price);
  if (!formData.price || isNaN(price) || price < 0) {
    errors.price = 'Valid price is required';
  }

  const stock = parseInt(formData.stock, 10);
  if (formData.stock === '' || isNaN(stock) || stock < 0) {
    errors.stock = 'Valid stock quantity is required';
  }

  if (!formData.category_id) {
    errors.category_id = 'Category is required';
  }

  try {
    parseAttributes(formData.attributes);
  } catch {
    errors.attributes = 'Attributes must be a valid JSON object';
  }

  return errors;
}

function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function ProductForm({
  initialData,
  onSubmit,
  isLoading = false,
}: ProductFormProps) {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [errors, setErrors] = useState<ProductFormErrors>({});
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);

  const [formData, setFormData] = useState<ProductFormData>({
    name: initialData?.name || '',
    slug: initialData?.slug || '',
    description: initialData?.description || '',
    attributes: formatAttributes(initialData?.attributes),
    price: initialData?.price !== undefined ? paiseToRupees(initialData.price) : '',
    compare_price: initialData?.compare_price !== undefined ? paiseToRupees(initialData.compare_price) : '',
    stock: initialData?.stock?.toString() || '',
    category_id: initialData?.category_id || '',
    images: initialData?.images || [],
    is_active: initialData?.is_active ?? true,
    low_stock_threshold: initialData?.low_stock_threshold?.toString() || '5',
    sku: initialData?.sku || '',
    hide_when_out_of_stock: initialData?.hide_when_out_of_stock ?? false,
  });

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
      } finally {
        setLoadingCategories(false);
      }
    };
    fetchCategories();
  }, []);

  // Auto-generate slug from name if not manually edited
  useEffect(() => {
    if (!slugManuallyEdited && formData.name) {
      setFormData((prev) => ({
        ...prev,
        slug: generateSlug(formData.name),
      }));
    }
  }, [formData.name, slugManuallyEdited]);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { name, value, type } = e.target;
      const checked = (e.target as HTMLInputElement).checked;

      setFormData((prev) => ({
        ...prev,
        [name]: type === 'checkbox' ? checked : value,
      }));

      // Clear error when field is modified
      if (errors[name as keyof ProductFormErrors]) {
        setErrors((prev) => ({ ...prev, [name]: undefined }));
      }
    },
    [errors]
  );

  const handleSlugChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setSlugManuallyEdited(true);
      setFormData((prev) => ({
        ...prev,
        slug: e.target.value,
      }));
      if (errors.slug) {
        setErrors((prev) => ({ ...prev, slug: undefined }));
      }
    },
    [errors.slug]
  );

  const handleSelectChange = useCallback(
    (name: string, value: string) => {
      setFormData((prev) => ({
        ...prev,
        [name]: value,
      }));
      if (errors[name as keyof ProductFormErrors]) {
        setErrors((prev) => ({ ...prev, [name]: undefined }));
      }
    },
    [errors]
  );

  const handleImagesChange = useCallback((urls: string[]) => {
    setFormData((prev) => ({
      ...prev,
      images: urls,
    }));
    setErrors((prev) => ({ ...prev, images: undefined }));
  }, []);

  const validateForm = useCallback((): boolean => {
    const newErrors = validateProductFormData(formData);
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [formData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    const submitData: CreateProductInput | UpdateProductInput = {
      name: formData.name.trim(),
      description: formData.description.trim() || undefined,
      category_id: formData.category_id,
      price: rupeesToPaise(parseFloat(formData.price)),
      compare_price: formData.compare_price
        ? rupeesToPaise(parseFloat(formData.compare_price))
        : undefined,
      images: formData.images,
      stock: parseInt(formData.stock, 10),
      low_stock_threshold: parseInt(formData.low_stock_threshold, 10) || 5,
      sku: formData.sku.trim() || undefined,
      is_active: formData.is_active,
      hide_when_out_of_stock: formData.hide_when_out_of_stock,
      attributes: parseAttributes(formData.attributes),
    };

    await onSubmit(submitData);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      {/* Basic Information */}
      <div className="space-y-4">
        <h3 className="text-lg font-medium">Basic Information</h3>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="name">
              Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="name"
              name="name"
              value={formData.name}
              onChange={handleInputChange}
              placeholder="Product name"
              disabled={isLoading}
              aria-invalid={!!errors.name}
            />
            {errors.name && (
              <p className="text-sm text-destructive">{errors.name}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="slug">
              Slug <span className="text-destructive">*</span>
            </Label>
            <Input
              id="slug"
              name="slug"
              value={formData.slug}
              onChange={handleSlugChange}
              placeholder="product-slug"
              disabled={isLoading}
              aria-invalid={!!errors.slug}
            />
            {errors.slug && (
              <p className="text-sm text-destructive">{errors.slug}</p>
            )}
            <p className="text-xs text-muted-foreground">
              Auto-generated from name. Edit to customize.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="description">Description</Label>
          <Textarea
            id="description"
            name="description"
            value={formData.description}
            onChange={handleInputChange}
            placeholder="Product description"
            rows={4}
            disabled={isLoading}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="category_id">
            Category <span className="text-destructive">*</span>
          </Label>
          <Select
            value={formData.category_id}
            onValueChange={(value) => handleSelectChange('category_id', value)}
            disabled={isLoading || loadingCategories}
          >
            <SelectTrigger
              id="category_id"
              className="w-full"
              aria-invalid={!!errors.category_id}
            >
              <SelectValue placeholder="Select a category" />
            </SelectTrigger>
            <SelectContent>
              {loadingCategories ? (
                <div className="px-2 py-1.5 text-sm text-muted-foreground">
                  Loading categories...
                </div>
              ) : categories.length === 0 ? (
                <div className="px-2 py-1.5 text-sm text-muted-foreground">
                  No categories available
                </div>
              ) : (
                categories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name}
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
          {errors.category_id && (
            <p className="text-sm text-destructive">{errors.category_id}</p>
          )}
        </div>
      </div>

      {/* Pricing */}
      <div className="space-y-4">
        <h3 className="text-lg font-medium">Pricing</h3>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="price">
              Price <span className="text-destructive">*</span>
            </Label>
            <Input
              id="price"
              name="price"
              type="number"
              step="0.01"
              min="0"
              value={formData.price}
              onChange={handleInputChange}
              placeholder="0.00"
              disabled={isLoading}
              aria-invalid={!!errors.price}
            />
            {errors.price && (
              <p className="text-sm text-destructive">{errors.price}</p>
            )}
            <p className="text-xs text-muted-foreground">
              Enter rupees. The backend stores this as paise.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="compare_price">Compare Price (Original)</Label>
            <Input
              id="compare_price"
              name="compare_price"
              type="number"
              step="0.01"
              min="0"
              value={formData.compare_price}
              onChange={handleInputChange}
              placeholder="0.00"
              disabled={isLoading}
            />
            <p className="text-xs text-muted-foreground">
              Original rupee price to show discount
            </p>
          </div>
        </div>
      </div>

      {/* Inventory */}
      <div className="space-y-4">
        <h3 className="text-lg font-medium">Inventory</h3>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="stock">
              Stock <span className="text-destructive">*</span>
            </Label>
            <Input
              id="stock"
              name="stock"
              type="number"
              min="0"
              value={formData.stock}
              onChange={handleInputChange}
              placeholder="0"
              disabled={isLoading}
              aria-invalid={!!errors.stock}
            />
            {errors.stock && (
              <p className="text-sm text-destructive">{errors.stock}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="low_stock_threshold">Low Stock Alert</Label>
            <Input
              id="low_stock_threshold"
              name="low_stock_threshold"
              type="number"
              min="0"
              value={formData.low_stock_threshold}
              onChange={handleInputChange}
              placeholder="5"
              disabled={isLoading}
            />
            <p className="text-xs text-muted-foreground">
              Alert when stock falls below this
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="sku">SKU</Label>
            <Input
              id="sku"
              name="sku"
              value={formData.sku}
              onChange={handleInputChange}
              placeholder="SKU-001"
              disabled={isLoading}
            />
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <input
            type="checkbox"
            id="hide_when_out_of_stock"
            name="hide_when_out_of_stock"
            checked={formData.hide_when_out_of_stock}
            onChange={handleInputChange}
            className="h-4 w-4 rounded border-input"
            disabled={isLoading}
          />
          <Label htmlFor="hide_when_out_of_stock" className="font-normal">
            Hide product when out of stock
          </Label>
        </div>
      </div>

      {/* Attributes */}
      <div className="space-y-4">
        <h3 className="text-lg font-medium">Product Details</h3>

        <div className="space-y-2">
          <Label htmlFor="attributes">Attributes</Label>
          <Textarea
            id="attributes"
            name="attributes"
            value={formData.attributes}
            onChange={handleInputChange}
            placeholder={'{\n  "warranty": "1 year",\n  "material": "Cotton"\n}'}
            rows={5}
            disabled={isLoading}
            aria-invalid={!!errors.attributes}
          />
          {errors.attributes && (
            <p className="text-sm text-destructive">{errors.attributes}</p>
          )}
          <p className="text-xs text-muted-foreground">
            Add warranty, material, size, or other customer-visible details as a JSON object.
          </p>
        </div>
      </div>

      {/* Images */}
      <div className="space-y-4">
        <h3 className="text-lg font-medium">Images</h3>
        <ImageUpload
          value={formData.images}
          onChange={handleImagesChange}
          max={5}
          disabled={isLoading}
        />
        {errors.images && (
          <p className="text-sm text-destructive">{errors.images}</p>
        )}
      </div>

      {/* Status */}
      <div className="space-y-4">
        <h3 className="text-lg font-medium">Status</h3>

        <div className="space-y-2">
          <Label htmlFor="status">Product Status</Label>
          <Select
            value={formData.is_active ? 'active' : 'draft'}
            onValueChange={(value) =>
              setFormData((prev) => ({
                ...prev,
                is_active: value === 'active',
              }))
            }
            disabled={isLoading}
          >
            <SelectTrigger id="status" className="w-full sm:w-[200px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Draft products are not visible to customers
          </p>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={() => router.back()}
          disabled={isLoading}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading}>
          {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {initialData ? 'Update Product' : 'Create Product'}
        </Button>
      </div>
    </form>
  );
}
