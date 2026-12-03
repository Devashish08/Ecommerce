'use client';

import { CheckCircle, Clock, Package, PackageX, Truck, XCircle, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { isKnownOrderStatus, ORDER_STATUS_TONE, type StatusTone } from '@/lib/orderStatus';
import { cn } from '@/lib/utils';
import type { OrderStatus } from '@/types';

const toneClass: Record<StatusTone, string> = {
  warning: 'border-warning/25 bg-warning-soft text-warning',
  info: 'border-info/25 bg-info-soft text-info',
  success: 'border-success/25 bg-success-soft text-success',
  destructive: 'border-destructive/25 bg-destructive-soft text-destructive',
};

const statusIcon: Record<OrderStatus, LucideIcon> = {
  pending: Clock,
  confirmed: CheckCircle,
  processing: Package,
  ready: Package,
  shipped: Truck,
  out_for_delivery: Truck,
  delivered: CheckCircle,
  cancelled: XCircle,
  not_collected: PackageX,
};

interface OrderStatusBadgeProps {
  status: string;
  showIcon?: boolean;
  className?: string;
}

export function OrderStatusBadge({ status, showIcon = false, className }: OrderStatusBadgeProps) {
  const t = useTranslations('OrderStatus');

  // A status that a newer server sends and this build does not know is shown as it is.
  if (!isKnownOrderStatus(status)) {
    return (
      <Badge variant="outline" className={className}>
        {status.replace(/_/g, ' ')}
      </Badge>
    );
  }

  const Icon = statusIcon[status];
  return (
    <Badge variant="outline" className={cn('gap-1 font-semibold', toneClass[ORDER_STATUS_TONE[status]], className)}>
      {showIcon && <Icon className="h-3 w-3" aria-hidden="true" />}
      {t(`label.${status}`)}
    </Badge>
  );
}
