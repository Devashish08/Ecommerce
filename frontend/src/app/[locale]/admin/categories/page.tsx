'use client';

import { useState, useEffect, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { SafeImage } from '@/components/common/SafeImage';
import { CategoryForm } from '@/components/admin/CategoryForm';
import { adminApi } from '@/lib/api';
import { safeImageUrl } from '@/lib/utils';
import type { Category, CreateCategoryInput, UpdateCategoryInput } from '@/types';
import { Plus, Pencil, Trash2, FolderOpen } from 'lucide-react';

const pill = 'inline-flex rounded-full border px-2 py-0.5 text-xs font-medium';

export default function CategoriesPage() {
  const t = useTranslations('AdminCategories');
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchCategories = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await adminApi.getCategories();
      if (response.success && response.data) {
        setCategories(response.data);
      } else {
        setError(response.error?.message || t('loadFailed'));
      }
    } catch {
      setError(t('loadFailed'));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  const handleAddCategory = () => {
    setEditingCategory(null);
    setDialogOpen(true);
  };

  const handleEditCategory = (category: Category) => {
    setEditingCategory(category);
    setDialogOpen(true);
  };

  const handleDeleteClick = (category: Category) => {
    setDeletingCategory(category);
    setDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!deletingCategory) return;

    setIsDeleting(true);
    try {
      const response = await adminApi.deleteCategory(deletingCategory.id);
      if (response.success) {
        setCategories(categories.filter(c => c.id !== deletingCategory.id));
        setDeleteDialogOpen(false);
        setDeletingCategory(null);
      } else {
        setError(response.error?.message || t('deleteFailed'));
      }
    } catch {
      setError(t('deleteFailed'));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleFormSubmit = async (data: CreateCategoryInput | UpdateCategoryInput) => {
    if (editingCategory) {
      // Update existing category
      const response = await adminApi.updateCategory(editingCategory.id, data as UpdateCategoryInput);
      if (response.success && response.data) {
        setCategories(categories.map(c =>
          c.id === editingCategory.id ? response.data! : c
        ));
        setDialogOpen(false);
        setEditingCategory(null);
      } else {
        throw new Error(response.error?.message || t('updateFailed'));
      }
    } else {
      // Create new category
      const response = await adminApi.createCategory(data as CreateCategoryInput);
      if (response.success && response.data) {
        setCategories([...categories, response.data]);
        setDialogOpen(false);
      } else {
        throw new Error(response.error?.message || t('createFailed'));
      }
    }
  };

  const handleDialogClose = () => {
    setDialogOpen(false);
    setEditingCategory(null);
  };

  if (isLoading) {
    return <PageLoader />;
  }

  // One table for every screen: on a phone each row is laid out as a card.
  const rowClass =
    'grid grid-cols-[3.5rem_minmax(0,1fr)_auto] gap-x-3 gap-y-1 rounded-lg border bg-card p-3 shadow-card md:table-row md:rounded-none md:border-0 md:border-b md:shadow-none';
  const cellClass = 'block md:table-cell md:p-3 md:align-middle';
  const headClass = 'p-3 text-left font-medium text-muted-foreground';

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">{t('title')}</h1>
          <p className="hidden text-muted-foreground sm:block">{t('subtitle')}</p>
        </div>
        <Button onClick={handleAddCategory} className="shrink-0">
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('add')}
        </Button>
      </div>

      {error && (
        <div role="alert" className="rounded-md bg-destructive-soft p-4 text-sm text-destructive">
          {error}
        </div>
      )}

      <h2 className="flex items-center gap-2 text-base font-semibold">
        <FolderOpen className="h-5 w-5" aria-hidden="true" />
        {t('listTitle', { count: categories.length })}
      </h2>

      {categories.length === 0 ? (
        <div className="rounded-lg border bg-card px-4 py-12 text-center shadow-card">
          <FolderOpen className="mx-auto mb-4 h-12 w-12 text-muted-foreground" aria-hidden="true" />
          <h3 className="mb-1 text-lg font-medium">{t('emptyTitle')}</h3>
          <p className="mb-4 text-muted-foreground">{t('emptyText')}</p>
          <Button onClick={handleAddCategory}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('add')}
          </Button>
        </div>
      ) : (
        <div className="md:rounded-lg md:border md:bg-card">
          <table className="block w-full text-sm md:table">
            <thead className="hidden border-b md:table-header-group">
              <tr>
                <th className={`${headClass} w-16`}>{t('colImage')}</th>
                <th className={headClass}>{t('colName')}</th>
                <th className={headClass}>{t('colSlug')}</th>
                <th className={`${headClass} text-center`}>{t('colSort')}</th>
                <th className={`${headClass} text-center`}>{t('colStatus')}</th>
                <th className={`${headClass} text-right`}>{t('colActions')}</th>
              </tr>
            </thead>
            <tbody className="block space-y-3 md:table-row-group md:space-y-0">
              {categories.map((category) => (
                <tr key={category.id} className={rowClass}>
                  <td className={`${cellClass} col-start-1 row-span-2 row-start-1`}>
                    <div className="size-14 overflow-hidden rounded-md bg-muted md:size-10">
                      <SafeImage src={safeImageUrl(category.image_url, '')} alt="" className="object-cover" />
                    </div>
                  </td>
                  <td className={`${cellClass} col-start-2 row-start-1 min-w-0 break-words font-medium`}>
                    {category.name}
                  </td>
                  <td className={`${cellClass} col-start-2 row-start-2 min-w-0 break-all text-xs text-muted-foreground md:text-sm`}>
                    {category.slug}
                  </td>
                  <td className={`${cellClass} col-start-3 row-start-2 text-right text-xs text-muted-foreground md:text-center md:text-sm md:text-foreground`}>
                    <span className="md:hidden">{t('colSort')}: </span>
                    {category.sort_order}
                  </td>
                  <td className={`${cellClass} col-start-3 row-start-1 text-right md:text-center`}>
                    <span className={`${pill} ${category.is_active ? 'border-transparent bg-brand-soft text-primary' : 'border-transparent bg-muted text-muted-foreground'}`}>
                      {category.is_active ? t('active') : t('inactive')}
                    </span>
                  </td>
                  <td className={`${cellClass} col-span-3 row-start-3 mt-2 border-t pt-2 md:mt-0 md:border-t-0 md:pt-3 md:text-right`}>
                    <div className="flex items-center gap-2 md:justify-end">
                      <Button
                        variant="outline"
                        className="h-11 flex-1 md:flex-none"
                        aria-label={t('edit', { name: category.name })}
                        onClick={() => handleEditCategory(category)}
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button
                        variant="outline"
                        className="h-11 flex-1 md:flex-none"
                        aria-label={t('deactivateAction', { name: category.name })}
                        onClick={() => handleDeleteClick(category)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add/Edit Category Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingCategory ? t('editTitle') : t('add')}
            </DialogTitle>
            <DialogDescription>
              {editingCategory ? t('editDescription') : t('addDescription')}
            </DialogDescription>
          </DialogHeader>
          <CategoryForm
            initialData={editingCategory}
            onSubmit={handleFormSubmit}
            onCancel={handleDialogClose}
          />
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('deactivateTitle')}</DialogTitle>
            <DialogDescription>
              {t('deactivateText', { name: deletingCategory?.name ?? '' })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col-reverse gap-2 pt-4 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              onClick={() => setDeleteDialogOpen(false)}
              disabled={isDeleting}
            >
              {t('cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteConfirm}
              disabled={isDeleting}
            >
              {isDeleting ? t('deactivating') : t('deactivate')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
