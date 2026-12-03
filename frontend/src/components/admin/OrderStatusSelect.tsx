'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { PackageX, XCircle } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { adminApi } from '@/lib/api';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { canMarkNotCollected, isCancellableOrderStatus, nextOrderStatus, ORDER_STATUSES } from '@/lib/orderStatus';
import type { DeliveryMethod, OrderStatus } from '@/types';

type ConfirmedStatus = Extract<OrderStatus, 'cancelled' | 'not_collected'>;

interface OrderStatusSelectProps {
  orderId: string;
  currentStatus: OrderStatus;
  deliveryMethod?: DeliveryMethod;
  onStatusChange?: (newStatus: OrderStatus) => void;
  disabled?: boolean;
}

// The statuses an admin may choose from the current one: stay, the next step, cancel, or not collected.
function allowedNextStatuses(
  currentStatus: OrderStatus,
  deliveryMethod?: DeliveryMethod
): OrderStatus[] {
  if (!deliveryMethod) {
    return [...ORDER_STATUSES];
  }

  const next: OrderStatus[] = [currentStatus];
  const step = nextOrderStatus(currentStatus, deliveryMethod);
  if (step) {
    next.push(step);
  }
  if (isCancellableOrderStatus(currentStatus)) {
    next.push('cancelled');
  }
  if (canMarkNotCollected(currentStatus, deliveryMethod)) {
    next.push('not_collected');
  }
  return next;
}

export function OrderStatusSelect({
  orderId,
  currentStatus,
  deliveryMethod,
  onStatusChange,
  disabled = false,
}: OrderStatusSelectProps) {
  const t = useTranslations('OrderStatus');
  const [isUpdating, setIsUpdating] = useState(false);
  const [status, setStatus] = useState<OrderStatus>(currentStatus);
  // The two ends of an order that ask first. The status stays set while the dialog closes,
  // so its text does not change during the fade.
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState<ConfirmedStatus>('cancelled');
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);
  const visibleStatusOptions = useMemo(() => {
    const allowed = new Set(allowedNextStatuses(status, deliveryMethod));
    return ORDER_STATUSES.filter((option) => allowed.has(option));
  }, [deliveryMethod, status]);
  const nextStatus = deliveryMethod
    ? allowedNextStatuses(status, deliveryMethod).find(
      (value) => value !== status && value !== 'cancelled' && value !== 'not_collected')
    : undefined;
  const nextLabel = nextStatus === 'delivered' && deliveryMethod === 'pickup'
    ? t('action.collected') : nextStatus && nextStatus !== 'cancelled' && nextStatus !== 'pending' ? t(`action.${nextStatus}`) : undefined;

  useEffect(() => {
    setStatus(currentStatus);
  }, [currentStatus]);

  const updateStatus = async (newStatus: OrderStatus) => {
    if (disabled || pending.current || newStatus === status) return;

    pending.current = true;
    setIsUpdating(true);
    setError(null);
    try {
      const response = await adminApi.updateOrderStatus(orderId, newStatus);

      if (response.success) {
        setStatus(newStatus);
        setConfirmOpen(false);
        onStatusChange?.(newStatus);
        toast.success(t('updated', { status: t(`label.${newStatus}`) }));
      } else {
        setError(response.error?.message || 'Failed to update order status');
      }
    } catch {
      setError('An error occurred while updating status');
    } finally {
      pending.current = false;
      setIsUpdating(false);
    }
  };

  const handleStatusChange = (newStatus: OrderStatus) => {
    if (disabled || pending.current) return;
    if (newStatus === 'cancelled' || newStatus === 'not_collected') {
      setError(null);
      setConfirmStatus(newStatus);
      setConfirmOpen(true);
    } else {
      void updateStatus(newStatus);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {nextStatus && (
          <Button type="button" title={nextLabel} className="h-11 flex-1 sm:flex-none" disabled={disabled || isUpdating} onClick={() => void updateStatus(nextStatus)}>
            {nextLabel}
          </Button>
        )}
        <Select
          value={status}
          onValueChange={(value) => handleStatusChange(value as OrderStatus)}
          disabled={disabled || isUpdating}
        >
          <SelectTrigger className="h-11! min-w-0 flex-1 sm:w-[180px] sm:flex-none" aria-label="Order status">
            {isUpdating ? (
              <div className="flex items-center gap-2">
                <LoadingSpinner size="sm" />
                <span>Updating...</span>
              </div>
            ) : (
              <SelectValue placeholder="Select status" />
            )}
          </SelectTrigger>
          <SelectContent>
            {visibleStatusOptions.map((option) => (
              <SelectItem key={option} value={option}>
                {t(`label.${option}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {deliveryMethod && canMarkNotCollected(status, deliveryMethod) && (
          <Button type="button" variant="outline" className="h-11" disabled={disabled || isUpdating}
            onClick={() => handleStatusChange('not_collected')}>
            <PackageX className="h-4 w-4" aria-hidden="true" />
            {t('action.not_collected')}
          </Button>
        )}
        {['pending', 'confirmed', 'processing'].includes(status) && (
          <Button type="button" variant="outline" size="icon" className="size-11" title="Cancel order" aria-label="Cancel order"
            disabled={disabled || isUpdating} onClick={() => handleStatusChange('cancelled')}>
            <XCircle className="h-4 w-4 text-destructive" />
          </Button>
        )}
      </div>
      {error && !confirmOpen && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Dialog open={confirmOpen} onOpenChange={(open) => { if (!pending.current) setConfirmOpen(open); }}>
        <DialogContent showCloseButton={!isUpdating}>
          <DialogHeader>
            <DialogTitle>{confirmStatus === 'cancelled' ? 'Cancel this order?' : t('notCollected.title')}</DialogTitle>
            <DialogDescription>
              {confirmStatus === 'cancelled'
                ? 'This cannot be undone. The reserved stock will be restored.'
                : t('notCollected.description')}
            </DialogDescription>
          </DialogHeader>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={isUpdating} onClick={() => setConfirmOpen(false)}>Keep order</Button>
            <Button type="button" variant="destructive" disabled={disabled || isUpdating} onClick={() => void updateStatus(confirmStatus)}>
              {confirmStatus === 'cancelled'
                ? (isUpdating ? 'Cancelling…' : 'Cancel order')
                : (isUpdating ? t('notCollected.updating') : t('notCollected.confirm'))}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
