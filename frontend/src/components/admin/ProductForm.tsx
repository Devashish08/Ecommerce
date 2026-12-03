'use client';

import { useState, useEffect, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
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
import adminMessages from '../../../messages/en/admin.json';
import { paiseToRupees, rupeesToPaise } from '@/lib/utils';
import type { Product, Category, CreateProductInput, UpdateProductInput } from '@/types';
import { Loader2, Plus, Trash2 } from 'lucide-react';

interface ProductFormProps {
  initialData?: Product;
  onSubmit: (data: ProductFormSubmitData) => Promise<void>;
  isLoading?: boolean;
  submitError?: string | null;
}

export type ProductFormSubmitData = CreateProductInput &
  Pick<UpdateProductInput, 'expected_stock'>;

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
  compare_price?: string;
  stock?: string;
  low_stock_threshold?: string;
  category_id?: string;
  images?: string;
  attributes?: string;
}

interface AttributeRow {
  id: string;
  key: string;
  value: string;
  originalValue?: unknown;
  originalDisplay?: string;
}

function displayAttributeValue(value: unknown): string {
  if (typeof value === 'string') return value;
  return JSON.stringify(value) ?? '';
}

function makeAttributeRows(attributes?: Record<string, unknown>): AttributeRow[] {
  return Object.entries(attributes || {}).map(([key, value], index) => ({
    id: `${key}-${index}`,
    key,
    value: displayAttributeValue(value),
    originalValue: value,
    originalDisplay: displayAttributeValue(value),
  }));
}

function attributesFromRows(rows: AttributeRow[]): Record<string, unknown> {
  return Object.fromEntries(rows
    .filter((row) => row.key.trim())
    .map((row) => [
      row.key.trim(),
      row.value === row.originalDisplay ? row.originalValue : row.value,
    ]));
}

// The texts of the form's validation messages are looked up by these keys.
export type ProductFormErrorKey = keyof typeof adminMessages.AdminProducts.form.errors;
export type ProductFormErrorText = (key: ProductFormErrorKey) => string;

// Callers without a translator, such as unit tests of the rules, get the English texts.
const englishErrorText: ProductFormErrorText = (key) => adminMessages.AdminProducts.form.errors[key];

function validateAttributeRows(rows: AttributeRow[], text: ProductFormErrorText): string | undefined {
  if (rows.some((row) => !row.key.trim() && row.value.trim())) {
    return text('attributeNameMissing');
  }
  const keys = rows.map((row) => row.key.trim()).filter(Boolean);
  if (new Set(keys).size !== keys.length) {
    return text('attributeNameDuplicate');
  }
  return undefined;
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

export function validateProductFormData(
  formData: ProductFormData,
  text: ProductFormErrorText = englishErrorText,
): ProductFormErrors {
  const errors: ProductFormErrors = {};

  if (!formData.name.trim()) {
    errors.name = text('nameRequired');
  }

  if (formData.slug.trim() && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(formData.slug)) {
    errors.slug = text('slugInvalid');
  }

  const price = Number.parseFloat(formData.price);
  if (!formData.price || !Number.isFinite(price) || price <= 0) {
    errors.price = price === 0 ? text('priceZero') : text('priceInvalid');
  }

  if (formData.compare_price) {
    const comparePrice = Number.parseFloat(formData.compare_price);
    if (!Number.isFinite(comparePrice) || comparePrice < 0) {
      errors.compare_price = text('comparePriceInvalid');
    } else if (comparePrice !== 0 && Number.isFinite(price) && comparePrice < price) {
      errors.compare_price = text('comparePriceLow');
    }
  }

  const stock = parseInt(formData.stock, 10);
  if (formData.stock === '' || isNaN(stock) || stock < 0) {
    errors.stock = text('stockInvalid');
  }

  const lowStockThreshold = Number(formData.low_stock_threshold);
  if (!formData.low_stock_threshold || !Number.isInteger(lowStockThreshold) || lowStockThreshold < 1) {
    errors.low_stock_threshold = text('lowStockInvalid');
  }

  try {
    parseAttributes(formData.attributes);
  } catch {
    errors.attributes = text('attributesInvalid');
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
  submitError,
}: ProductFormProps) {
  const t = useTranslations('AdminProducts.form');
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [errors, setErrors] = useState<ProductFormErrors>({});
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(Boolean(initialData));
  const [isUploading, setIsUploading] = useState(false);
  const [attributeRows, setAttributeRows] = useState<AttributeRow[]>(
    () => makeAttributeRows(initialData?.attributes)
  );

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

  const fetchCategories = useCallback(async () => {
    setLoadingCategories(true);
    setCategoryError(null);
    try {
      const response = await adminApi.getCategories();
      if (response.success && response.data) {
        setCategories(response.data);
      } else {
        setCategoryError(response.error?.message || t('loadCategoriesFailed'));
      }
    } catch (error) {
      setCategoryError(error instanceof Error ? error.message : t('loadCategoriesFailed'));
    } finally {
      setLoadingCategories(false);
    }
  }, [t]);

  useEffect(() => {
    void fetchCategories();
  }, [fetchCategories]);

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
    const errorText: ProductFormErrorText = (key) => t(`errors.${key}`);
    const newErrors = validateProductFormData(formData, errorText);
    const attributesError = validateAttributeRows(attributeRows, errorText);
    if (attributesError) newErrors.attributes = attributesError;
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [attributeRows, formData, t]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isUploading || !validateForm()) {
      return;
    }

    const submitData: ProductFormSubmitData = {
      name: formData.name.trim(),
      slug: formData.slug.trim() || undefined,
      description: formData.description.trim() || undefined,
      category_id: formData.category_id || undefined,
      price: rupeesToPaise(parseFloat(formData.price)),
      compare_price: formData.compare_price
        ? rupeesToPaise(parseFloat(formData.compare_price))
        : undefined,
      images: formData.images,
      stock: parseInt(formData.stock, 10),
      low_stock_threshold: Number(formData.low_stock_threshold),
      sku: formData.sku.trim() || undefined,
      is_active: formData.is_active,
      hide_when_out_of_stock: formData.hide_when_out_of_stock,
      attributes: attributesFromRows(attributeRows),
      ...(initialData ? { expected_stock: initialData.stock } : {}),
    };

    await onSubmit(submitData);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      {/* Basic Information */}
      <div className="space-y-4">
        <h3 className="text-lg font-medium">{t('basic')}</h3>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="name">
              {t('name')} <span className="text-destructive">*</span>
            </Label>
            <Input
              id="name"
              name="name"
              value={formData.name}
              onChange={handleInputChange}
              placeholder={t('namePlaceholder')}
              disabled={isLoading}
              aria-invalid={!!errors.name}
            />
            {errors.name && (
              <p className="text-sm text-destructive">{errors.name}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="slug">{t('slug')}</Label>
            <Input
              id="slug"
              name="slug"
              value={formData.slug}
              onChange={handleSlugChange}
              placeholder={t('slugPlaceholder')}
              disabled={isLoading}
              aria-invalid={!!errors.slug}
            />
            {errors.slug && (
              <p className="text-sm text-destructive">{errors.slug}</p>
            )}
            <p className="text-xs text-muted-foreground">
              {initialData ? t('slugHintEdit') : t('slugHintNew')}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="description">{t('description')}</Label>
          <Textarea
            id="description"
            name="description"
            value={formData.description}
            onChange={handleInputChange}
            placeholder={t('descriptionPlaceholder')}
            rows={4}
            disabled={isLoading}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="category_id">{t('category')}</Label>
          <Select
            value={formData.category_id || 'no-category'}
            onValueChange={(value) => handleSelectChange(
              'category_id',
              value === 'no-category' ? '' : value
            )}
            disabled={isLoading || loadingCategories}
          >
            <SelectTrigger
              id="category_id"
              className="h-11! w-full"
              aria-invalid={!!errors.category_id}
            >
              <SelectValue placeholder={t('categoryPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="no-category">{t('noCategory')}</SelectItem>
              {loadingCategories ? (
                <div className="px-2 py-1.5 text-sm text-muted-foreground">
                  {t('loadingCategories')}
                </div>
              ) : categories.length === 0 ? (
                <div className="px-2 py-1.5 text-sm text-muted-foreground">
                  {t('noCategories')}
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
          {categoryError && (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
              <span>{categoryError}</span>
              <Button type="button" variant="outline" onClick={() => void fetchCategories()}>
                {t('retryCategories')}
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Pricing */}
      <div className="space-y-4">
        <h3 className="text-lg font-medium">{t('pricing')}</h3>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="price">
              {t('price')} <span className="text-destructive">*</span>
            </Label>
            <Input
              id="price"
              name="price"
              type="number"
              step="0.01"
              min="0.01"
              value={formData.price}
              onChange={handleInputChange}
              placeholder={t('moneyPlaceholder')}
              disabled={isLoading}
              aria-invalid={!!errors.price}
            />
            {errors.price && (
              <p className="text-sm text-destructive">{errors.price}</p>
            )}
            <p className="text-xs text-muted-foreground">
              {t('priceHint')}
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="compare_price">{t('comparePrice')}</Label>
            <Input
              id="compare_price"
              name="compare_price"
              type="number"
              step="0.01"
              min="0"
              value={formData.compare_price}
              onChange={handleInputChange}
              placeholder={t('moneyPlaceholder')}
              disabled={isLoading}
              aria-invalid={!!errors.compare_price}
            />
            {errors.compare_price && (
              <p className="text-sm text-destructive">{errors.compare_price}</p>
            )}
            <p className="text-xs text-muted-foreground">
              {t('comparePriceHint')}
            </p>
          </div>
        </div>
      </div>

      {/* Inventory */}
      <div className="space-y-4">
        <h3 className="text-lg font-medium">{t('inventory')}</h3>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="stock">
              {t('stock')} <span className="text-destructive">*</span>
            </Label>
            <Input
              id="stock"
              name="stock"
              type="number"
              min="0"
              value={formData.stock}
              onChange={handleInputChange}
              placeholder={t('stockPlaceholder')}
              disabled={isLoading}
              aria-invalid={!!errors.stock}
            />
            {errors.stock && (
              <p className="text-sm text-destructive">{errors.stock}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="low_stock_threshold">{t('lowStock')}</Label>
            <Input
              id="low_stock_threshold"
              name="low_stock_threshold"
              type="number"
              min="1"
              value={formData.low_stock_threshold}
              onChange={handleInputChange}
              placeholder={t('lowStockPlaceholder')}
              disabled={isLoading}
              aria-invalid={!!errors.low_stock_threshold}
            />
            {errors.low_stock_threshold && (
              <p className="text-sm text-destructive">{errors.low_stock_threshold}</p>
            )}
            <p className="text-xs text-muted-foreground">
              {t('lowStockHint')}
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="sku">{t('sku')}</Label>
            <Input
              id="sku"
              name="sku"
              value={formData.sku}
              onChange={handleInputChange}
              placeholder={t('skuPlaceholder')}
              disabled={isLoading}
            />
          </div>
        </div>

        <div className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            id="hide_when_out_of_stock"
            name="hide_when_out_of_stock"
            checked={formData.hide_when_out_of_stock}
            onChange={handleInputChange}
            className="size-5 rounded border-input"
            disabled={isLoading}
          />
          <Label htmlFor="hide_when_out_of_stock" className="min-h-11 flex-1 font-normal">
            {t('hideOutOfStock')}
          </Label>
        </div>
      </div>

      {/* Attributes */}
      <div className="space-y-4">
        <h3 className="text-lg font-medium">{t('details')}</h3>

        <div className="space-y-3">
          <Label>{t('attributes')}</Label>
          {attributeRows.map((attribute, index) => (
            <div key={attribute.id} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <div>
                <Label htmlFor={`attribute-key-${attribute.id}`} className="sr-only">
                  {t('attributeName', { number: index + 1 })}
                </Label>
                <Input
                  id={`attribute-key-${attribute.id}`}
                  value={attribute.key}
                  onChange={(event) => {
                    const key = event.target.value;
                    setAttributeRows((rows) => rows.map((row) => (
                      row.id === attribute.id ? { ...row, key } : row
                    )));
                    setErrors((current) => ({ ...current, attributes: undefined }));
                  }}
                  placeholder={t('attributeNamePlaceholder')}
                  disabled={isLoading}
                />
              </div>
              <div>
                <Label htmlFor={`attribute-value-${attribute.id}`} className="sr-only">
                  {t('attributeValue', { number: index + 1 })}
                </Label>
                <Input
                  id={`attribute-value-${attribute.id}`}
                  value={attribute.value}
                  onChange={(event) => {
                    const value = event.target.value;
                    setAttributeRows((rows) => rows.map((row) => (
                      row.id === attribute.id ? { ...row, value } : row
                    )));
                    setErrors((current) => ({ ...current, attributes: undefined }));
                  }}
                  placeholder={t('attributeValuePlaceholder')}
                  disabled={isLoading}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={t('removeAttribute', { number: index + 1 })}
                onClick={() => setAttributeRows((rows) => rows.filter((row) => row.id !== attribute.id))}
                disabled={isLoading}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            onClick={() => setAttributeRows((rows) => [
              ...rows,
              { id: `new-${Date.now()}-${rows.length}`, key: '', value: '' },
            ])}
            disabled={isLoading}
          >
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            {t('addAttribute')}
          </Button>
          {errors.attributes && (
            <p className="text-sm text-destructive">{errors.attributes}</p>
          )}
          <p className="text-xs text-muted-foreground">
            {t('attributesHint')}
          </p>
        </div>
      </div>

      {/* Images */}
      <div className="space-y-4">
        <h3 className="text-lg font-medium">{t('images')}</h3>
        <ImageUpload
          value={formData.images}
          onChange={handleImagesChange}
          onUploadingChange={setIsUploading}
          max={5}
          disabled={isLoading}
        />
        {errors.images && (
          <p className="text-sm text-destructive">{errors.images}</p>
        )}
      </div>

      {/* Status */}
      <div className="space-y-4">
        <h3 className="text-lg font-medium">{t('status')}</h3>

        <div className="space-y-2">
          <Label htmlFor="status">{t('productStatus')}</Label>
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
            <SelectTrigger id="status" className="h-11! w-full sm:w-[200px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">{t('statusActive')}</SelectItem>
              <SelectItem value="draft">{t('statusDraft')}</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {t('statusHint')}
          </p>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {submitError && (
          <p role="alert" className="self-center text-sm text-destructive sm:mr-auto">
            {submitError}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={() => router.back()}
          disabled={isLoading}
        >
          {t('cancel')}
        </Button>
        <Button type="submit" disabled={isLoading || isUploading}>
          {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
          {isUploading ? t('waitingPhotos') : initialData ? t('update') : t('create')}
        </Button>
      </div>
    </form>
  );
}
