import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { CancelReason } from './CancelReason';

afterEach(cleanup);

it.each([
  ['customer', 'You cancelled this order.'],
  ['shop', 'The shop cancelled this order.'],
  ['expired', 'This order was cancelled automatically because the shop did not confirm it within 24 hours.'],
] as const)('tells the customer who cancelled for reason %s', (reason, text) => {
  render(<CancelReason reason={reason} audience="customer" />);
  expect(screen.getByText(text)).toBeTruthy();
});

it.each([
  ['customer', 'Cancelled by the customer.'],
  ['shop', 'Cancelled by the shop.'],
  ['expired', 'Cancelled automatically: the shop did not confirm it within 24 hours.'],
] as const)('tells the shop who cancelled for reason %s', (reason, text) => {
  render(<CancelReason reason={reason} audience="admin" />);
  expect(screen.getByText(text)).toBeTruthy();
});

it('shows nothing when there is no reason or the server sends one this build does not know', () => {
  const { container, rerender } = render(<CancelReason reason={null} audience="customer" />);
  expect(container.textContent).toBe('');
  rerender(<CancelReason reason={undefined} audience="customer" />);
  expect(container.textContent).toBe('');
  rerender(<CancelReason reason={'robot' as never} audience="customer" />);
  expect(container.textContent).toBe('');
});
