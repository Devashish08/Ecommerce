import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductForm } from './ProductForm';
import type { Product } from '@/types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    back: vi.fn(),
  }),
}));

vi.mock('@/lib/api', () => ({
  adminApi: {
    getCategories: vi.fn().mockResolvedValue({
      success: true,
      data: [{
        id: 'category-1',
        shop_id: 'shop-1',
        name: 'Fresh Vegetables',
        slug: 'fresh-vegetables',
        sort_order: 0,
        is_active: true,
        created_at: '2026-05-31T00:00:00Z',
        updated_at: '2026-05-31T00:00:00Z',
      }],
      error: null,
    }),
  },
}));

vi.mock('./ImageUpload', () => ({
  ImageUpload: ({ value, onChange, onUploadingChange }: {
    value: string[];
    onChange: (urls: string[]) => void;
    onUploadingChange?: (uploading: boolean) => void;
  }) => (
    <div>
      <button
        type="button"
        onClick={() => onChange(['https://res.cloudinary.com/demo/image/upload/product.png'])}
      >
        Use uploaded image
      </button>
      <button type="button" onClick={() => onUploadingChange?.(true)}>Start upload</button>
      <button type="button" onClick={() => onUploadingChange?.(false)}>Finish upload</button>
      <output aria-label="selected image count">{value.length}</output>
    </div>
  ),
}));

const editableProduct: Product = {
  id: 'product-1',
  category_id: 'category-1',
  name: 'Tomatoes',
  slug: 'tomatoes',
  description: 'Fresh tomatoes',
  price: 6000,
  compare_price: 7000,
  images: [],
  stock: 10,
  low_stock_threshold: 5,
  sku: 'TOM-1KG',
  is_active: true,
  hide_when_out_of_stock: false,
  attributes: {},
  created_at: '2026-05-31T00:00:00Z',
  updated_at: '2026-05-31T00:00:00Z',
};

describe('ProductForm image handling', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('includes uploaded product image URLs in the submitted product payload', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <ProductForm
        initialData={editableProduct}
        onSubmit={onSubmit}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /use uploaded image/i }));
    expect(screen.getByLabelText('selected image count').textContent).toBe('1');

    fireEvent.click(screen.getByRole('button', { name: /update product/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
        images: ['https://res.cloudinary.com/demo/image/upload/product.png'],
      }));
    });
  });

  it('blocks product submission while photos are uploading', () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ProductForm initialData={editableProduct} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: 'Start upload' }));
    expect((screen.getByRole('button', { name: /waiting for photos/i }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Finish upload' }));
    expect((screen.getByRole('button', { name: /update product/i }) as HTMLButtonElement).disabled).toBe(false);
  });
});
