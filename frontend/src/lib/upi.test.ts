import { describe, expect, it } from 'vitest';
import { buildUpiPayLink, normalizeUpiId, UPI_ID_PATTERN } from './upi';

describe('buildUpiPayLink', () => {
  it('writes the amount in rupees with two decimals', () => {
    const link = (amountPaise: number) => new URL(buildUpiPayLink({
      upiId: 'shop@okbank', payeeName: 'Shop', amountPaise, note: 'Order 1',
    })).searchParams.get('am');
    expect(link(6500)).toBe('65.00');
    expect(link(6505)).toBe('65.05');
    expect(link(5)).toBe('0.05');
    expect(link(123456)).toBe('1234.56');
  });

  it('builds the pay link with the currency and the order note', () => {
    expect(buildUpiPayLink({ upiId: 'green.shop@okbank', payeeName: 'Green', amountPaise: 6500, note: 'Order 000042' }))
      .toBe('upi://pay?pa=green.shop%40okbank&pn=Green&am=65.00&cu=INR&tn=Order%20000042');
  });

  it('encodes a payee name with spaces and an ampersand, so it cannot add a parameter', () => {
    const link = buildUpiPayLink({ upiId: 'a@b', payeeName: 'Ram & Sons Store', amountPaise: 100, note: 'Order 1&am=1' });
    expect(link).toContain('pn=Ram%20%26%20Sons%20Store');
    const params = new URL(link).searchParams;
    expect(params.get('pn')).toBe('Ram & Sons Store');
    expect(params.get('tn')).toBe('Order 1&am=1');
    expect(params.getAll('am')).toEqual(['1.00']);
  });
});

describe('UPI ID rules', () => {
  it('accepts the pattern of the server and rejects others', () => {
    for (const ok of ['name@bank', 'a.b-c_d@okhdfcbank', '98765.43210@ybl']) {
      expect(UPI_ID_PATTERN.test(ok)).toBe(true);
    }
    for (const bad of ['', 'a@b1', 'x@bank', 'no-at-sign', 'Name@bank', 'a b@bank', '@bank', 'name@']) {
      expect(UPI_ID_PATTERN.test(bad)).toBe(false);
    }
  });

  it('trims and lower-cases before the check, as the server does', () => {
    expect(normalizeUpiId('  Shop@OkBank ')).toBe('shop@okbank');
  });
});
