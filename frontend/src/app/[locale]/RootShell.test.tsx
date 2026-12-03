import { act, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { RootShell } from './RootShell';

vi.mock('next/font/google', () => ({ Noto_Sans: () => ({ variable: 'noto-sans' }), Noto_Sans_Kannada: () => ({ variable: 'noto-sans-kannada' }) }));
vi.mock('@/components/auth/AuthProvider', () => ({ AuthProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/TelemetryProvider', () => ({ TelemetryProvider: ({ children }: { children: React.ReactNode }) => children }));

it('mounts one real toaster and applies the loaded font to the body', async () => {
  const body = RootShell({ locale: 'en', children: <main>Storefront</main> }).props.children;
  render(body.props.children);
  act(() => { toast.error('Could not place order'); });
  expect(await screen.findByText('Could not place order')).toBeTruthy();
  expect(document.querySelectorAll('[data-sonner-toaster]')).toHaveLength(1);
  expect(body.props.className.split(' ')).toContain('font-sans');
  act(() => { toast.dismiss(); });
});
