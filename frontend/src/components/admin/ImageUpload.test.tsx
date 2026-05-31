/* eslint-disable @next/next/no-img-element */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ImageUpload } from './ImageUpload';
import { adminApi } from '@/lib/api';

vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

vi.mock('@/lib/api', () => ({
  adminApi: {
    uploadImage: vi.fn(),
  },
}));

describe('ImageUpload', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('uploads an image and returns the provider URL', async () => {
    const onChange = vi.fn();
    vi.mocked(adminApi.uploadImage).mockResolvedValue({
      success: true,
      data: {
        url: 'https://res.cloudinary.com/demo/image/upload/product.png',
        public_id: 'shop/product',
      },
      error: null,
    });

    const { container } = render(<ImageUpload value={[]} onChange={onChange} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['image'], 'product.png', { type: 'image/png' });

    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(['https://res.cloudinary.com/demo/image/upload/product.png']);
    });
    expect(adminApi.uploadImage).toHaveBeenCalledWith(file);
  });

  it('renders existing uploaded image previews and remove controls', () => {
    const onChange = vi.fn();

    render(
      <ImageUpload
        value={['https://res.cloudinary.com/demo/image/upload/product.png']}
        onChange={onChange}
      />
    );

    expect(screen.getByAltText('Product image 1')).toBeTruthy();
    expect(screen.getByText('Main')).toBeTruthy();

    fireEvent.click(screen.getByRole('button'));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('rejects unsupported file types before calling the API', async () => {
    const onChange = vi.fn();

    const { container } = render(<ImageUpload value={[]} onChange={onChange} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['gif'], 'product.gif', { type: 'image/gif' });

    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByText('Only JPEG, PNG, and WebP images are allowed')).toBeTruthy();
    expect(adminApi.uploadImage).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows provider errors without changing images', async () => {
    const onChange = vi.fn();
    vi.mocked(adminApi.uploadImage).mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'UPLOAD_FAILED', message: 'Provider unavailable' },
    });

    const { container } = render(<ImageUpload value={[]} onChange={onChange} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['image'], 'product.jpg', { type: 'image/jpeg' });

    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByText('Provider unavailable')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });
});
