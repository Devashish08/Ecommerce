import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PrivacyPage from './page';

describe('privacy page', () => {
  it('renders the global privacy page linked from auth', () => {
    render(<PrivacyPage />);

    expect(screen.getByRole('heading', { name: 'Privacy Policy' })).toBeTruthy();
    expect(screen.getByText('ShopEase')).toBeTruthy();
    expect(screen.getByText('Retention and Deletion')).toBeTruthy();
  });
});
