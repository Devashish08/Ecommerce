import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { SafeImage } from './SafeImage';

afterEach(cleanup);

it('shows a named placeholder when the picture does not load', () => {
  const { container } = render(<SafeImage src="https://cdn.example/tomato.png" alt="Tomatoes" />);
  fireEvent.error(container.querySelector('img')!);

  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByRole('img', { name: 'Tomatoes' })).toBeTruthy();
});

it('shows the placeholder when there is no picture and loads later pictures lazily', () => {
  const { container, rerender } = render(<SafeImage alt="Rice" />);
  expect(screen.getByRole('img', { name: 'Rice' })).toBeTruthy();

  rerender(<SafeImage src="https://cdn.example/rice.png" alt="Rice" />);
  expect(container.querySelector('img')?.getAttribute('loading')).toBe('lazy');
});
