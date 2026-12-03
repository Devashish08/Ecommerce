import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { PaymentMethodLabel } from './PaymentMethodLabel';

afterEach(cleanup);

it.each([
  ['cod', 'Cash on Delivery'],
  ['pay_at_store', 'Pay at Store'],
  ['upi', 'Pay by UPI'],
] as const)('names the %s payment method', (method, text) => {
  render(<PaymentMethodLabel method={method} />);
  expect(screen.getByText(text)).toBeTruthy();
});

it('shows a method that this build does not know as it is', () => {
  render(<PaymentMethodLabel method="card_on_file" />);
  expect(screen.getByText('card on file')).toBeTruthy();
});
