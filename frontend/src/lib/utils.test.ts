import { describe, expect, it } from 'vitest';

import { getOrderStatusSteps } from './utils';

describe('getOrderStatusSteps', () => {
  it('uses pickup-specific fulfillment steps', () => {
    const keys = getOrderStatusSteps('ready', 'pickup').map((step) => step.key);

    expect(keys).toEqual(['pending', 'confirmed', 'processing', 'ready', 'delivered']);
  });

  it('uses delivery-specific fulfillment steps', () => {
    const keys = getOrderStatusSteps('shipped', 'delivery').map((step) => step.key);

    expect(keys).toEqual(['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered']);
  });
});
