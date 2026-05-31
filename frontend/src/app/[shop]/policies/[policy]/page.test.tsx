import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PolicyPage from './page';

describe('policy route', () => {
  it('renders the privacy policy for a shop route', async () => {
    const element = await PolicyPage({
      params: Promise.resolve({ shop: 'main', policy: 'privacy' }),
    });

    render(element);

    expect(screen.getByRole('heading', { name: 'Privacy Policy' })).toBeTruthy();
    expect(screen.getByText('/main')).toBeTruthy();
    expect(screen.getByText('Retention and Deletion')).toBeTruthy();
  });
});
