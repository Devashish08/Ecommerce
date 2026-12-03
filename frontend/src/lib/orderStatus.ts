import type { DeliveryMethod, OrderStatus } from '@/types';

// The same statuses, steps, cancel rule and not collected rule as backend/internal/api/order_lifecycle.go.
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
  'not_collected',
] as const satisfies readonly OrderStatus[];

// A cancelled or not collected order is on no path: both leave the flow.
export type OrderFlowStatus = Exclude<OrderStatus, 'cancelled' | 'not_collected'>;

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
  not_collected: 'destructive',
};

export function isKnownOrderStatus(status: string): status is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(status);
}

// An ended order does not change any more. A status this build does not know counts as not ended.
export function isEndedOrderStatus(status: string): boolean {
  return status === 'delivered' || status === 'cancelled' || status === 'not_collected';
}

export function isCancellableOrderStatus(status: OrderStatus): boolean {
  return status === 'pending' || status === 'confirmed' || status === 'processing';
}

// The shop marks an order not collected when the customer did not come or could not be
// reached: from ready for pickup, or from out for delivery. Never for a paid order; that
// part is checked by the server, which knows the payment.
export function canMarkNotCollected(status: OrderStatus, deliveryMethod: DeliveryMethod): boolean {
  return status === (deliveryMethod === 'pickup' ? 'ready' : 'out_for_delivery');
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
