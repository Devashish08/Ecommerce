import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import TermsPage from './page';
import PrivacyPage from '../privacy/page';
import ShopPolicyPage from '../[shop]/policies/[policy]/page';
import { PolicyDocument } from '@/components/policies/PolicyDocument';
import { policyContent } from '@/lib/policies';

vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('Not found'); } }));
afterEach(cleanup);

it.each(Object.values(policyContent))('renders $title without internal jargon or unapproved promises', (content) => {
  const { container } = render(<PolicyDocument content={content} />);
  expect(screen.getByRole('heading', { name: content.title })).toBeTruthy();
  expect(container.textContent).not.toMatch(/MVP|Firebase|PostgreSQL|will be added|7.day|original packaging|not sold|production retention policy/i);
});

it('uses neutral global policy headings', () => {
  const { container } = render(<><TermsPage /><PrivacyPage /></>);
  expect(container.textContent).not.toContain('ShopEase');
});

it('renders shop policy without exposing a route as the shop name', async () => {
  render(await ShopPolicyPage({ params: Promise.resolve({ shop: 'main', policy: 'terms' }) }));
  expect(screen.getByRole('heading', { name: 'Terms of Service' })).toBeTruthy();
  expect(screen.queryByText('/main')).toBeNull();
  await expect(ShopPolicyPage({ params: Promise.resolve({ shop: 'main', policy: 'unknown' }) })).rejects.toThrow('Not found');
});
