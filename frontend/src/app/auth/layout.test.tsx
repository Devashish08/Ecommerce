import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import AuthLayout from './layout';

it('offers a shop-directory link without an invented brand', () => {
  render(<AuthLayout>Sign-in form</AuthLayout>);
  expect(screen.getByRole('link', { name: 'Browse shops' }).getAttribute('href')).toBe('/');
  expect(screen.queryByText('ShopEase')).toBeNull();
  expect(screen.getByRole('link', { name: 'Privacy Policy' }).getAttribute('href')).toBe('/privacy');
});
