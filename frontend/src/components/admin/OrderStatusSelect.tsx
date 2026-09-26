'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { XCircle } from 'lucide-react';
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
import type { DeliveryMethod, OrderStatus } from '@/types';

interface OrderStatusSelectProps {
  orderId: string;
  currentStatus: OrderStatus;
  deliveryMethod?: DeliveryMethod;
  onStatusChange?: (newStatus: OrderStatus) => void;
  disabled?: boolean;
}

const statusOptions: { value: OrderStatus; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'processing', label: 'Processing' },
  { value: 'ready', label: 'Ready' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'out_for_delivery', label: 'Out for Delivery' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

const actionLabels: Partial<Record<OrderStatus, string>> = {
  confirmed: 'Confirm order', processing: 'Start processing', ready: 'Mark ready for pickup',
  shipped: 'Mark shipped', out_for_delivery: 'Out for delivery', delivered: 'Mark delivered',
};

function allowedNextStatuses(
  currentStatus: OrderStatus,
  deliveryMethod?: DeliveryMethod
): OrderStatus[] {
  if (!deliveryMethod) {
    return statusOptions.map((option) => option.value);
  }

  const flow: OrderStatus[] =
    deliveryMethod === 'pickup'
      ? ['pending', 'confirmed', 'processing', 'ready', 'delivered']
      : ['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered'];

  const currentIndex = flow.indexOf(currentStatus);
  const next: OrderStatus[] = [currentStatus];
  if (currentIndex >= 0 && currentIndex < flow.length - 1) {
    next.push(flow[currentIndex + 1]);
  }
  if (['pending', 'confirmed', 'processing'].includes(currentStatus)) {
    next.push('cancelled');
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
  const [isUpdating, setIsUpdating] = useState(false);
  const [status, setStatus] = useState<OrderStatus>(currentStatus);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);
  const visibleStatusOptions = useMemo(() => {
    const allowed = new Set(allowedNextStatuses(status, deliveryMethod));
    return statusOptions.filter((option) => allowed.has(option.value));
  }, [deliveryMethod, status]);
  const nextStatus = deliveryMethod
    ? allowedNextStatuses(status, deliveryMethod).find((value) => value !== status && value !== 'cancelled')
    : undefined;
  const nextLabel = nextStatus === 'delivered' && deliveryMethod === 'pickup'
    ? 'Mark collected' : nextStatus && actionLabels[nextStatus];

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
        setCancelOpen(false);
        onStatusChange?.(newStatus);
        toast.success(`Order status updated to ${statusOptions.find(s => s.value === newStatus)?.label}`);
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
    if (newStatus === 'cancelled') {
      setError(null);
      setCancelOpen(true);
    } else {
      void updateStatus(newStatus);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {nextStatus && (
          <Button type="button" title={nextLabel} disabled={disabled || isUpdating} onClick={() => void updateStatus(nextStatus)}>
            {nextLabel}
          </Button>
        )}
        <Select
          value={status}
          onValueChange={(value) => handleStatusChange(value as OrderStatus)}
          disabled={disabled || isUpdating}
        >
          <SelectTrigger className="w-[180px]" aria-label="Order status">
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
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {['pending', 'confirmed', 'processing'].includes(status) && (
          <Button type="button" variant="outline" size="icon" title="Cancel order" aria-label="Cancel order"
            disabled={disabled || isUpdating} onClick={() => handleStatusChange('cancelled')}>
            <XCircle className="h-4 w-4 text-destructive" />
          </Button>
        )}
      </div>
      {error && !cancelOpen && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Dialog open={cancelOpen} onOpenChange={(open) => { if (!pending.current) setCancelOpen(open); }}>
        <DialogContent showCloseButton={!isUpdating}>
          <DialogHeader>
            <DialogTitle>Cancel this order?</DialogTitle>
            <DialogDescription>This cannot be undone. The reserved stock will be restored.</DialogDescription>
          </DialogHeader>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={isUpdating} onClick={() => setCancelOpen(false)}>Keep order</Button>
            <Button type="button" variant="destructive" disabled={disabled || isUpdating} onClick={() => void updateStatus('cancelled')}>
              {isUpdating ? 'Cancelling…' : 'Cancel order'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
