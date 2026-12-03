import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PriceDisplay } from './PriceDisplay';

describe('PriceDisplay', () => {
  it('shows only the price when the compare price is zero', () => {
    const { container } = render(<PriceDisplay price={6500} comparePrice={0} />);

    expect(container.textContent).toBe('₹65');
  });

  it('shows the compare price and discount when it is higher than the price', () => {
    render(<PriceDisplay price={6000} comparePrice={7000} />);

    expect(screen.getByText('₹60')).toBeTruthy();
    expect(screen.getByText('₹70')).toBeTruthy();
    expect(screen.getByText('14% off')).toBeTruthy();
  });
});
