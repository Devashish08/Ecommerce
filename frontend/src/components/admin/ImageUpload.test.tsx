/* eslint-disable @next/next/no-img-element */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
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
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function mockImageResize(width = 3200, height = 2400) {
    const drawImage = vi.fn();
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width, height, close }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type, quality) => {
      expect(type).toBe('image/jpeg');
      expect(quality).toBe(0.8);
      callback(new Blob(['compressed'], { type: 'image/jpeg' }));
    });
    return { drawImage, close };
  }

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

    const remove = screen.getByRole('button', { name: 'Remove product image 1' });
    expect(remove.className).not.toContain('opacity-0');
    fireEvent.click(remove);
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

  it('downscales an oversized phone photo before upload', async () => {
    const onChange = vi.fn();
    const { drawImage, close } = mockImageResize();
    vi.mocked(adminApi.uploadImage).mockResolvedValue({
      success: true,
      data: { url: 'https://example.com/phone.jpg', public_id: 'phone' },
      error: null,
    });

    const { container } = render(<ImageUpload value={[]} onChange={onChange} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([new Uint8Array(6 * 1024 * 1024)], 'phone.png', { type: 'image/png' });

    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(adminApi.uploadImage).toHaveBeenCalledTimes(1));
    const uploaded = vi.mocked(adminApi.uploadImage).mock.calls[0][0];
    expect(uploaded).not.toBe(file);
    expect(uploaded.name).toBe('phone.jpg');
    expect(uploaded.type).toBe('image/jpeg');
    expect(drawImage).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1600, 1200);
  });

  it('explains when a HEIC photo cannot be decoded', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('decode failed')));
    const onChange = vi.fn();
    const { container } = render(<ImageUpload value={[]} onChange={onChange} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, {
      target: { files: [new File(['heic'], 'phone.heic', { type: 'image/heic' })] },
    });

    expect(await screen.findByText('This HEIC photo could not be read. Convert it to JPEG or choose another photo.')).toBeTruthy();
    expect(screen.getByText('phone.heic')).toBeTruthy();
    expect(adminApi.uploadImage).not.toHaveBeenCalled();
  });

  it('keeps successful files when a later file fails', async () => {
    const onChange = vi.fn();
    vi.mocked(adminApi.uploadImage)
      .mockResolvedValueOnce({
        success: true,
        data: { url: 'https://example.com/good.jpg', public_id: 'good' },
        error: null,
      })
      .mockResolvedValueOnce({
        success: false,
        data: null,
        error: { code: 'UPLOAD_FAILED', message: 'Provider unavailable' },
      });
    const { container } = render(<ImageUpload value={[]} onChange={onChange} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, {
      target: {
        files: [
          new File(['good'], 'good.jpg', { type: 'image/jpeg' }),
          new File(['bad'], 'bad.jpg', { type: 'image/jpeg' }),
        ],
      },
    });

    await waitFor(() => expect(onChange).toHaveBeenCalledWith(['https://example.com/good.jpg']));
    expect(await screen.findByText('Provider unavailable')).toBeTruthy();
    expect(screen.getByText('bad.jpg')).toBeTruthy();
  });

  it('uploads valid files when another selected file is unsupported', async () => {
    const onChange = vi.fn();
    vi.mocked(adminApi.uploadImage).mockResolvedValue({
      success: true,
      data: { url: 'https://example.com/good.jpg', public_id: 'good' },
      error: null,
    });
    const { container } = render(<ImageUpload value={[]} onChange={onChange} max={1} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, {
      target: {
        files: [
          new File(['gif'], 'bad.gif', { type: 'image/gif' }),
          new File(['good'], 'good.jpg', { type: 'image/jpeg' }),
        ],
      },
    });

    await waitFor(() => expect(onChange).toHaveBeenCalledWith(['https://example.com/good.jpg']));
    expect(screen.getByText('bad.gif')).toBeTruthy();
    expect(screen.getByText('Only JPEG, PNG, and WebP images are allowed')).toBeTruthy();
  });

  it('reports files beyond the remaining image slots', async () => {
    const onChange = vi.fn();
    vi.mocked(adminApi.uploadImage).mockResolvedValue({
      success: true,
      data: { url: 'https://example.com/first.jpg', public_id: 'first' },
      error: null,
    });
    const { container } = render(<ImageUpload value={[]} onChange={onChange} max={1} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, {
      target: {
        files: [
          new File(['first'], 'first.jpg', { type: 'image/jpeg' }),
          new File(['second'], 'second.jpg', { type: 'image/jpeg' }),
        ],
      },
    });

    await waitFor(() => expect(onChange).toHaveBeenCalledWith(['https://example.com/first.jpg']));
    expect(screen.getByText('second.jpg')).toBeTruthy();
    expect(screen.getByText('Maximum 1 images allowed')).toBeTruthy();
  });

  it('ignores a second selection while an upload batch is active', async () => {
    let finishUpload!: (value: Awaited<ReturnType<typeof adminApi.uploadImage>>) => void;
    vi.mocked(adminApi.uploadImage).mockReturnValue(new Promise((resolve) => {
      finishUpload = resolve;
    }));
    const onChange = vi.fn();
    const { container } = render(<ImageUpload value={[]} onChange={onChange} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, {
      target: { files: [new File(['first'], 'first.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => expect(adminApi.uploadImage).toHaveBeenCalledTimes(1));
    fireEvent.change(input, {
      target: { files: [new File(['second'], 'second.jpg', { type: 'image/jpeg' })] },
    });
    expect(adminApi.uploadImage).toHaveBeenCalledTimes(1);

    finishUpload({
      success: true,
      data: { url: 'https://example.com/first.jpg', public_id: 'first' },
      error: null,
    });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(['https://example.com/first.jpg']));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('does not restore an image removed during an upload', async () => {
    let finishUpload!: (value: Awaited<ReturnType<typeof adminApi.uploadImage>>) => void;
    vi.mocked(adminApi.uploadImage).mockReturnValue(new Promise((resolve) => {
      finishUpload = resolve;
    }));
    function Harness() {
      const [images, setImages] = useState(['https://example.com/old.jpg']);
      return <ImageUpload value={images} onChange={setImages} />;
    }
    const { container } = render(<Harness />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, {
      target: { files: [new File(['new'], 'new.jpg', { type: 'image/jpeg' })] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Remove product image 1' }));
    expect(screen.queryByAltText('Product image 1')).toBeNull();

    finishUpload({
      success: true,
      data: { url: 'https://example.com/new.jpg', public_id: 'new' },
      error: null,
    });

    expect((await screen.findByAltText('Product image 1')).getAttribute('src')).toBe('https://example.com/new.jpg');
    expect(screen.queryByAltText('Product image 2')).toBeNull();
  });
});
