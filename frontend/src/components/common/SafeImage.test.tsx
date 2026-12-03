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

const uploaded = 'https://res.cloudinary.com/demo/image/upload/v17/shops/a/tea.jpg';

it('loads a resizable picture at the width it is shown, with a copy for sharp screens', () => {
  const { container } = render(<SafeImage src={uploaded} alt="Tea" width={320} />);
  const image = container.querySelector('img')!;

  expect(image.getAttribute('src')).toBe(uploaded);
  expect(image.getAttribute('srcset')).toContain('/upload/f_auto,q_auto,c_limit,w_320/v17/shops/a/tea.jpg 1x');
  expect(image.getAttribute('srcset')).toContain('w_640/v17/shops/a/tea.jpg 2x');
});

it('tries the uploaded picture when the resized copy does not load, and only then the placeholder', () => {
  const { container } = render(<SafeImage src={uploaded} alt="Tea" width={320} />);

  fireEvent.error(container.querySelector('img')!);
  const second = container.querySelector('img')!;
  expect(second.getAttribute('src')).toBe(uploaded);
  expect(second.hasAttribute('srcset')).toBe(false);

  fireEvent.error(second);
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByRole('img', { name: 'Tea' })).toBeTruthy();
});

it('leaves a picture from another host and a picture without a width as they are', () => {
  const { container, rerender } = render(<SafeImage src="https://cdn.example/rice.png" alt="Rice" width={320} />);
  expect(container.querySelector('img')?.getAttribute('src')).toBe('https://cdn.example/rice.png');
  expect(container.querySelector('img')?.hasAttribute('srcset')).toBe(false);

  rerender(<SafeImage src={uploaded} alt="Tea" />);
  expect(container.querySelector('img')?.getAttribute('src')).toBe(uploaded);
});

