'use client';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { OrderStatus } from '@/types';

interface OrderStatusBadgeProps {
  status: OrderStatus;
  className?: string;
}

const statusConfig: Record<
  OrderStatus,
  { label: string; className: string }
> = {
  pending: {
    label: 'Pending',
    className: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  },
  confirmed: {
    label: 'Confirmed',
    className: 'bg-blue-100 text-blue-800 border-blue-200',
  },
  processing: {
    label: 'Processing',
    className: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  },
  ready: {
    label: 'Ready',
    className: 'bg-purple-100 text-purple-800 border-purple-200',
  },
  shipped: {
    label: 'Shipped',
    className: 'bg-cyan-100 text-cyan-800 border-cyan-200',
  },
  out_for_delivery: {
    label: 'Out for Delivery',
    className: 'bg-orange-100 text-orange-800 border-orange-200',
  },
  delivered: {
    label: 'Delivered',
    className: 'bg-green-100 text-green-800 border-green-200',
  },
  cancelled: {
    label: 'Cancelled',
    className: 'bg-red-100 text-red-800 border-red-200',
  },
};

export function OrderStatusBadge({ status, className }: OrderStatusBadgeProps) {
  const config = statusConfig[status];

  return (
    <Badge
      variant="outline"
      className={cn(config.className, className)}
    >
      {config.label}
    </Badge>
  );
}
