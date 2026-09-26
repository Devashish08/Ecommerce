/* eslint-disable @next/next/no-img-element */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CategoryForm } from './CategoryForm';
import { adminApi } from '@/lib/api';

vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

vi.mock('@/lib/api', () => ({
  adminApi: {
    uploadImage: vi.fn(),
  },
}));

describe('CategoryForm', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('uploads a category image and includes the provider URL on submit', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    vi.mocked(adminApi.uploadImage).mockResolvedValue({
      success: true,
      data: {
        url: 'https://res.cloudinary.com/demo/image/upload/category.png',
        public_id: 'shop/category',
      },
      error: null,
    });

    const { container } = render(
      <CategoryForm
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/name/i), {
      target: { value: 'Fresh Vegetables' },
    });

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    let inputValue = 'C:\\fakepath\\category.png';
    Object.defineProperty(input, 'value', {
      configurable: true,
      get: () => inputValue,
      set: (value: string) => { inputValue = value; },
    });
    const file = new File(['image'], 'category.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByAltText('Category image')).toBeTruthy();
    expect(inputValue).toBe('');
    fireEvent.click(screen.getByRole('button', { name: /create category/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
        name: 'Fresh Vegetables',
        slug: 'fresh-vegetables',
        image_url: 'https://res.cloudinary.com/demo/image/upload/category.png',
      }));
    });
  });

  it('rejects unsupported category image types before calling the API', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    const { container } = render(
      <CategoryForm
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />
    );

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    let inputValue = 'C:\\fakepath\\category.gif';
    Object.defineProperty(input, 'value', {
      configurable: true,
      get: () => inputValue,
      set: (value: string) => { inputValue = value; },
    });
    const file = new File(['image'], 'category.gif', { type: 'image/gif' });
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByText('Please select a JPG, PNG, or WebP image')).toBeTruthy();
    expect(adminApi.uploadImage).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(inputValue).toBe('');
  });

  it('clears the file selection after an upload error so the same photo can be retried', async () => {
    vi.mocked(adminApi.uploadImage).mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'UPLOAD_FAILED', message: 'Provider unavailable' },
    });
    const { container } = render(
      <CategoryForm onSubmit={vi.fn()} onCancel={vi.fn()} />
    );
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    let inputValue = 'C:\\fakepath\\category.jpg';
    Object.defineProperty(input, 'value', {
      configurable: true,
      get: () => inputValue,
      set: (value: string) => { inputValue = value; },
    });

    fireEvent.change(input, {
      target: { files: [new File(['image'], 'category.jpg', { type: 'image/jpeg' })] },
    });

    expect(await screen.findByText('Provider unavailable')).toBeTruthy();
    expect(inputValue).toBe('');
  });
});
