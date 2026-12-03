import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/messages';
import {
  canMarkNotCollected,
  getOrderStatusSteps,
  isCancellableOrderStatus,
  isEndedOrderStatus,
  nextOrderStatus,
  ORDER_FLOW,
  ORDER_STATUS_TONE,
  ORDER_STATUSES,
} from './orderStatus';

describe('getOrderStatusSteps', () => {
  it('uses pickup-specific fulfillment steps', () => {
    const keys = getOrderStatusSteps('ready', 'pickup').map((step) => step.key);

    expect(keys).toEqual(['pending', 'confirmed', 'processing', 'ready', 'delivered']);
  });

  it('uses delivery-specific fulfillment steps', () => {
    const keys = getOrderStatusSteps('shipped', 'delivery').map((step) => step.key);

    expect(keys).toEqual(['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered']);
  });

  it('marks the steps before, at and after the current status', () => {
    const steps = getOrderStatusSteps('processing', 'pickup');

    expect(steps.filter((step) => step.completed).map((step) => step.key)).toEqual(['pending', 'confirmed']);
    expect(steps.find((step) => step.current)?.key).toBe('processing');
    expect(steps.filter((step) => step.upcoming).map((step) => step.key)).toEqual(['ready', 'delivered']);
  });
});

describe('order status rules', () => {
  it('gives the next step of each delivery method and none at the end', () => {
    expect(nextOrderStatus('processing', 'pickup')).toBe('ready');
    expect(nextOrderStatus('processing', 'delivery')).toBe('shipped');
    expect(nextOrderStatus('delivered', 'pickup')).toBeNull();
    expect(nextOrderStatus('cancelled', 'delivery')).toBeNull();
  });

  it('allows a cancel only before the goods are ready', () => {
    expect(ORDER_STATUSES.filter(isCancellableOrderStatus)).toEqual(['pending', 'confirmed', 'processing']);
  });

  it('has a tone and every text for each status', () => {
    for (const status of ORDER_STATUSES) {
      expect(ORDER_STATUS_TONE[status]).toBeTruthy();
      expect(en.OrderStatus.label[status]).toBeTruthy();
      expect(en.OrderStatus.heading[status]).toBeTruthy();
    }
    for (const status of new Set([...ORDER_FLOW.pickup, ...ORDER_FLOW.delivery])) {
      expect(en.OrderStatus.step[status]).toBeTruthy();
    }
  });
});

describe('not collected', () => {
  it('is a destructive status on no path, like cancelled', () => {
    expect(ORDER_STATUSES).toContain('not_collected');
    expect(ORDER_STATUS_TONE.not_collected).toBe('destructive');
    expect(ORDER_FLOW.pickup).not.toContain('not_collected');
    expect(ORDER_FLOW.delivery).not.toContain('not_collected');
    expect(nextOrderStatus('not_collected', 'pickup')).toBeNull();
    expect(isCancellableOrderStatus('not_collected')).toBe(false);
  });

  it('is allowed from ready for pickup and from out for delivery only', () => {
    expect(ORDER_STATUSES.filter((status) => canMarkNotCollected(status, 'pickup'))).toEqual(['ready']);
    expect(ORDER_STATUSES.filter((status) => canMarkNotCollected(status, 'delivery'))).toEqual(['out_for_delivery']);
  });

  it('has a label, a heading and an action text', () => {
    expect(en.OrderStatus.label.not_collected).toBe('Not collected');
    expect(en.OrderStatus.heading.not_collected).toBe('Order not collected');
    expect(en.OrderStatus.action.not_collected).toBeTruthy();
  });
});

describe('isEndedOrderStatus', () => {
  it('is true only for the statuses that no step follows', () => {
    const ended = ORDER_STATUSES.filter((status) => isEndedOrderStatus(status));
    expect([...ended].sort()).toEqual(['cancelled', 'delivered', 'not_collected']);
    expect(isEndedOrderStatus('a_status_of_a_newer_server')).toBe(false);
  });
});
