'use client';

import { useState, useEffect, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { userApi } from '@/lib/api';
import { useAuthStore } from '@/store';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { EmptyState } from '@/components/common/EmptyState';
import { AddressCard } from '@/components/account/AddressCard';
import { AddressForm } from '@/components/account/AddressForm';
import { MapPin, Plus, LogIn, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { Address, AddressInput } from '@/types';

export default function AddressesPage() {
  const t = useTranslations('AccountAddresses');
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuthStore();

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dialog state
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);
  const [deleteConfirmAddress, setDeleteConfirmAddress] = useState<Address | null>(null);

  // Fetch addresses
  const fetchAddresses = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await userApi.getAddresses();
      if (response.success && response.data) {
        setAddresses(response.data);
      } else {
        setError(response.error?.message || t('loadFailed'));
      }
    } catch (err) {
      console.error('Error fetching addresses:', err);
      setError(t('loadFailed'));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      fetchAddresses();
    } else if (!authLoading && !isAuthenticated) {
      setIsLoading(false);
    }
  }, [isAuthenticated, authLoading, fetchAddresses]);

  // Handle add new address
  const handleAddNew = () => {
    setEditingAddress(null);
    setIsDialogOpen(true);
  };

  // Handle edit address
  const handleEdit = (address: Address) => {
    setEditingAddress(address);
    setIsDialogOpen(true);
  };

  // Handle delete address
  const handleDelete = async (address: Address) => {
    setDeleteConfirmAddress(address);
  };

  const confirmDelete = async () => {
    if (!deleteConfirmAddress) return;

    try {
      const response = await userApi.deleteAddress(deleteConfirmAddress.id);
      if (response.success) {
        setAddresses((prev) =>
          prev.filter((a) => a.id !== deleteConfirmAddress.id)
        );
        toast.success(t('toast.deleted'));
      } else {
        toast.error(response.error?.message || t('toast.deleteFailed'));
      }
    } catch (err) {
      console.error('Error deleting address:', err);
      toast.error(t('toast.deleteFailed'));
    } finally {
      setDeleteConfirmAddress(null);
    }
  };

  // Handle set as default
  const handleSetDefault = async (address: Address) => {
    try {
      const response = await userApi.updateAddress(address.id, {
        name: address.name, phone: address.phone, address_line1: address.address_line1,
        address_line2: address.address_line2, city: address.city, state: address.state,
        pincode: address.pincode, is_default: true,
      });
      if (response.success && response.data) {
        // Update local state - set this address as default, unset others
        setAddresses((prev) =>
          prev.map((a) => ({
            ...a,
            is_default: a.id === address.id,
          }))
        );
        toast.success(t('toast.defaultUpdated'));
      } else {
        toast.error(response.error?.message || t('toast.updateFailed'));
      }
    } catch (err) {
      console.error('Error setting default address:', err);
      toast.error(t('toast.updateFailed'));
    }
  };

  // Handle form submit (add/edit)
  const handleFormSubmit = async (data: AddressInput) => {
    try {
      if (editingAddress) {
        // Update existing address
        const response = await userApi.updateAddress(editingAddress.id, data);
        if (response.success && response.data) {
          setAddresses((prev) =>
            prev.map((a) => {
              if (a.id === editingAddress.id) {
                return response.data!;
              }
              // If new address is default, unset default on others
              if (data.is_default && a.id !== editingAddress.id) {
                return { ...a, is_default: false };
              }
              return a;
            })
          );
          toast.success(t('toast.updated'));
          setIsDialogOpen(false);
        } else {
          toast.error(response.error?.message || t('toast.updateFailed'));
        }
      } else {
        // Add new address
        const response = await userApi.addAddress(data);
        if (response.success && response.data) {
          toast.success(t('toast.added'));
          setIsDialogOpen(false);
          // Creation returns only an ID; load normalized fields and the server's default choice.
          await fetchAddresses();
        } else {
          toast.error(response.error?.message || t('toast.addFailed'));
        }
      }
    } catch (err) {
      console.error('Error saving address:', err);
      toast.error(t('toast.saveFailed'));
    }
  };

  // Loading state
  if (authLoading || isLoading) {
    return <PageLoader />;
  }

  // Not authenticated
  if (!isAuthenticated) {
    return (
      <div className="container mx-auto px-4 py-8">
        <EmptyState
          icon={<LogIn className="h-12 w-12" />}
          title={t('signInTitle')}
          description={t('signInDescription')}
          action={{
            label: t('signIn'),
            onClick: () => router.push('/auth/login?redirect=/account/addresses'),
          }}
        />
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="container mx-auto px-4 py-8">
        <EmptyState
          icon={<XCircle className="h-12 w-12" />}
          title={t('loadFailed')}
          description={error}
          action={{
            label: t('tryAgain'),
            onClick: fetchAddresses,
          }}
        />
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-3">
            <MapPin className="h-7 w-7" />
            {t('title')}
          </h1>
          <p className="text-muted-foreground mt-1">
            {t('subtitle')}
          </p>
        </div>
        <Button onClick={handleAddNew}>
          <Plus className="h-4 w-4" />
          {t('addNew')}
        </Button>
      </div>

      {/* Addresses List */}
      {addresses.length === 0 ? (
        <EmptyState
          icon={<MapPin className="h-12 w-12" />}
          title={t('emptyTitle')}
          description={t('emptyDescription')}
          action={{
            label: t('addAddress'),
            onClick: handleAddNew,
          }}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {addresses.map((address) => (
            <AddressCard
              key={address.id}
              address={address}
              onEdit={handleEdit}
              onDelete={handleDelete}
              onSetDefault={handleSetDefault}
            />
          ))}
        </div>
      )}

      {/* Add/Edit Address Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingAddress ? t('dialog.editTitle') : t('addNew')}
            </DialogTitle>
            <DialogDescription>
              {editingAddress
                ? t('dialog.editDescription')
                : t('dialog.addDescription')}
            </DialogDescription>
          </DialogHeader>
          <AddressForm
            initialData={editingAddress || undefined}
            onSubmit={handleFormSubmit}
            onCancel={() => setIsDialogOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={!!deleteConfirmAddress}
        onOpenChange={(open) => !open && setDeleteConfirmAddress(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('delete.title')}</DialogTitle>
            <DialogDescription>
              {t('delete.confirm', { name: deleteConfirmAddress?.name ?? '' })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-4">
            <Button
              variant="outline"
              onClick={() => setDeleteConfirmAddress(null)}
              className="w-full sm:w-auto"
            >
              {t('delete.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              className="w-full sm:w-auto"
            >
              {t('delete.action')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
