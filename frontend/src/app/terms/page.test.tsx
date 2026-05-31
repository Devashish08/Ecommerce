import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import TermsPage from './page';

describe('terms page', () => {
  it('renders the global terms page linked from auth', () => {
    render(<TermsPage />);

    expect(screen.getByRole('heading', { name: 'Terms of Service' })).toBeTruthy();
    expect(screen.getByText('ShopEase')).toBeTruthy();
    expect(screen.getByText('Cancellations')).toBeTruthy();
  });
});
