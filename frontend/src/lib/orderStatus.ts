import type { DeliveryMethod, OrderStatus } from '@/types';

// The same statuses, steps and cancel rule as backend/internal/api/order_lifecycle.go.
// Their texts are in the message files under "OrderStatus".
export const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'processing',
  'ready',
  'shipped',
  'out_for_delivery',
  'delivered',
  'cancelled',
] as const satisfies readonly OrderStatus[];

// A cancelled order is on no path: cancelling leaves the flow.
export type OrderFlowStatus = Exclude<OrderStatus, 'cancelled'>;

export const ORDER_FLOW: Record<DeliveryMethod, readonly OrderFlowStatus[]> = {
  pickup: ['pending', 'confirmed', 'processing', 'ready', 'delivered'],
  delivery: ['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered'],
};

export type StatusTone = 'warning' | 'info' | 'success' | 'destructive';

export const ORDER_STATUS_TONE: Record<OrderStatus, StatusTone> = {
  pending: 'warning',
  confirmed: 'info',
  processing: 'info',
  ready: 'success',
  shipped: 'info',
  out_for_delivery: 'info',
  delivered: 'success',
  cancelled: 'destructive',
};

export function isKnownOrderStatus(status: string): status is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(status);
}

export function isCancellableOrderStatus(status: OrderStatus): boolean {
  return status === 'pending' || status === 'confirmed' || status === 'processing';
}

export function nextOrderStatus(status: OrderStatus, deliveryMethod: DeliveryMethod): OrderStatus | null {
  const flow: readonly OrderStatus[] = ORDER_FLOW[deliveryMethod];
  const index = flow.indexOf(status);
  return index >= 0 && index < flow.length - 1 ? flow[index + 1] : null;
}

// The steps of an order's progress, for a timeline. Without a delivery method the delivery steps are used.
export function getOrderStatusSteps(currentStatus: string, deliveryMethod?: DeliveryMethod) {
  const steps = ORDER_FLOW[deliveryMethod === 'pickup' ? 'pickup' : 'delivery'];
  const currentIndex = steps.findIndex((status) => status === currentStatus);

  return steps.map((key, index) => ({
    key,
    completed: index < currentIndex,
    current: index === currentIndex,
    upcoming: index > currentIndex,
  }));
}
