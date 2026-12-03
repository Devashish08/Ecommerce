'use client';

import { useState, useEffect, useCallback } from 'react';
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
        setError(response.error?.message || 'Failed to load addresses');
      }
    } catch (err) {
      console.error('Error fetching addresses:', err);
      setError('Failed to load addresses');
    } finally {
      setIsLoading(false);
    }
  }, []);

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
        toast.success('Address deleted successfully');
      } else {
        toast.error(response.error?.message || 'Failed to delete address');
      }
    } catch (err) {
      console.error('Error deleting address:', err);
      toast.error('Failed to delete address');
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
        toast.success('Default address updated');
      } else {
        toast.error(response.error?.message || 'Failed to update address');
      }
    } catch (err) {
      console.error('Error setting default address:', err);
      toast.error('Failed to update address');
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
          toast.success('Address updated successfully');
          setIsDialogOpen(false);
        } else {
          toast.error(response.error?.message || 'Failed to update address');
        }
      } else {
        // Add new address
        const response = await userApi.addAddress(data);
        if (response.success && response.data) {
          toast.success('Address added successfully');
          setIsDialogOpen(false);
          // Creation returns only an ID; load normalized fields and the server's default choice.
          await fetchAddresses();
        } else {
          toast.error(response.error?.message || 'Failed to add address');
        }
      }
    } catch (err) {
      console.error('Error saving address:', err);
      toast.error('Failed to save address');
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
          title="Sign in to manage addresses"
          description="Please sign in to your account to view and manage your saved addresses."
          action={{
            label: 'Sign In',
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
          title="Failed to load addresses"
          description={error}
          action={{
            label: 'Try Again',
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
            My Addresses
          </h1>
          <p className="text-muted-foreground mt-1">
            Manage your saved delivery addresses
          </p>
        </div>
        <Button onClick={handleAddNew}>
          <Plus className="h-4 w-4" />
          Add New Address
        </Button>
      </div>

      {/* Addresses List */}
      {addresses.length === 0 ? (
        <EmptyState
          icon={<MapPin className="h-12 w-12" />}
          title="No addresses saved"
          description="Add your first address to make checkout faster."
          action={{
            label: 'Add Address',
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
              {editingAddress ? 'Edit Address' : 'Add New Address'}
            </DialogTitle>
            <DialogDescription>
              {editingAddress
                ? 'Update the address details below.'
                : 'Enter your delivery address details.'}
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
            <DialogTitle>Delete Address</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete the address for &quot;{deleteConfirmAddress?.name}&quot;?
              This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-4">
            <Button
              variant="outline"
              onClick={() => setDeleteConfirmAddress(null)}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              className="w-full sm:w-auto"
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
