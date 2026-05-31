'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { adminApi } from '@/lib/api';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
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
  const visibleStatusOptions = useMemo(() => {
    const allowed = new Set(allowedNextStatuses(status, deliveryMethod));
    return statusOptions.filter((option) => allowed.has(option.value));
  }, [deliveryMethod, status]);

  useEffect(() => {
    setStatus(currentStatus);
  }, [currentStatus]);

  const handleStatusChange = async (newStatus: OrderStatus) => {
    if (newStatus === status) return;

    setIsUpdating(true);
    try {
      const response = await adminApi.updateOrderStatus(orderId, newStatus);

      if (response.success) {
        setStatus(newStatus);
        onStatusChange?.(newStatus);
        toast.success(`Order status updated to ${statusOptions.find(s => s.value === newStatus)?.label}`);
      } else {
        toast.error(response.error?.message || 'Failed to update order status');
      }
    } catch (error) {
      toast.error('An error occurred while updating status');
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="relative">
      <Select
        value={status}
        onValueChange={(value) => handleStatusChange(value as OrderStatus)}
        disabled={disabled || isUpdating}
      >
        <SelectTrigger className="w-[180px]">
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
    </div>
  );
}
