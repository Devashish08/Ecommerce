import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LanguageSwitcher } from './LanguageSwitcher';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/green-grocery/search',
  useRouter: () => ({ replace }),
}));

afterEach(() => {
  cleanup();
  replace.mockClear();
  window.history.replaceState(null, '', '/');
});

it('names each language in its own script', () => {
  render(<LanguageSwitcher />);
  const options = screen.getAllByRole('option').map((option) => option.textContent);
  expect(options).toEqual(['English', 'हिन्दी', 'ಕನ್ನಡ']);
  expect((screen.getByLabelText('Language') as HTMLSelectElement).value).toBe('en');
});

it('opens the same page and query in the chosen language', () => {
  window.history.replaceState(null, '', '/green-grocery/search?q=milk');
  render(<LanguageSwitcher />);
  fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'kn' } });
  expect(replace).toHaveBeenCalledWith('/green-grocery/search?q=milk', { locale: 'kn' });
});
