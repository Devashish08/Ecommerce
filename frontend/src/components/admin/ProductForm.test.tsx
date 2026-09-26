import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductForm } from './ProductForm';
import { adminApi } from '@/lib/api';
import type { Product } from '@/types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: vi.fn() }),
}));

vi.mock('@/lib/api', () => ({
  adminApi: { getCategories: vi.fn() },
}));

vi.mock('./ImageUpload', () => ({
  ImageUpload: () => <div>Image upload</div>,
}));

Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
  configurable: true,
  value: vi.fn(),
});

const product: Product = {
  id: 'product-1',
  name: 'Tea',
  slug: 'tea',
  price: 10000,
  images: [],
  stock: 5,
  low_stock_threshold: 2,
  is_active: true,
  hide_when_out_of_stock: false,
  attributes: { warranty: '1 year', year: 2026, featured: true },
  created_at: '',
  updated_at: '',
};

describe('ProductForm', () => {
  afterEach(() => vi.clearAllMocks());

  it('keeps the product slug stable and submits the loaded stock version on edit', async () => {
    vi.mocked(adminApi.getCategories).mockResolvedValue({ success: true, data: [], error: null });
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ProductForm initialData={product} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Renamed Tea' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update Product' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({
      name: 'Renamed Tea',
      slug: 'tea',
      description: undefined,
      category_id: undefined,
      price: 10000,
      compare_price: undefined,
      images: [],
      stock: 5,
      expected_stock: 5,
      low_stock_threshold: 2,
      sku: undefined,
      is_active: true,
      hide_when_out_of_stock: false,
      attributes: { warranty: '1 year', year: 2026, featured: true },
    }));
  });

  it('allows the backend to assign a safe slug for a Hindi-only product name', async () => {
    vi.mocked(adminApi.getCategories).mockResolvedValue({ success: true, data: [], error: null });
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ProductForm onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'आटा' } });
    fireEvent.change(screen.getByLabelText(/^Price/), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText(/^Stock/), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Product' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({
      name: 'आटा',
      slug: undefined,
      description: undefined,
      category_id: undefined,
      price: 10000,
      compare_price: undefined,
      images: [],
      stock: 5,
      low_stock_threshold: 5,
      sku: undefined,
      is_active: true,
      hide_when_out_of_stock: false,
      attributes: {},
    }));
  });

  it('shows save errors beside the submit controls', () => {
    vi.mocked(adminApi.getCategories).mockResolvedValue({ success: true, data: [], error: null });
    render(<ProductForm initialData={product} onSubmit={vi.fn()} submitError="Price was rejected" />);

    const save = screen.getByRole('button', { name: 'Update Product' });
    expect(save.parentElement?.querySelector('[role="alert"]')?.textContent).toBe('Price was rejected');
  });

  it('marks category optional and prevents a zero price in the input', async () => {
    vi.mocked(adminApi.getCategories).mockResolvedValue({ success: true, data: [], error: null });
    render(<ProductForm initialData={product} onSubmit={vi.fn()} />);

    const category = screen.getByLabelText(/Category/) as HTMLButtonElement;
    await waitFor(() => expect(category.disabled).toBe(false));
    expect((screen.getByLabelText(/^Price/) as HTMLInputElement).min).toBe('0.01');
  });

  it('shows the backend-aligned low-stock threshold guidance', async () => {
    vi.mocked(adminApi.getCategories).mockResolvedValue({ success: true, data: [], error: null });
    render(<ProductForm initialData={product} onSubmit={vi.fn()} />);

    const category = screen.getByLabelText(/Category/) as HTMLButtonElement;
    await waitFor(() => expect(category.disabled).toBe(false));
    expect((screen.getByLabelText('Low Stock Alert') as HTMLInputElement).min).toBe('1');
    expect(screen.getByText('Alert when stock is at or below this number')).toBeTruthy();
    expect(screen.getByText('Enter the price in rupees.')).toBeTruthy();
  });

  it('preserves a valid exponent-form low-stock threshold', async () => {
    vi.mocked(adminApi.getCategories).mockResolvedValue({ success: true, data: [], error: null });
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ProductForm initialData={product} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText('Low Stock Alert'), { target: { value: '1e2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update Product' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      low_stock_threshold: 100,
    })));
  });

  it('lets an existing product be moved out of a category', async () => {
    vi.mocked(adminApi.getCategories).mockResolvedValue({
      success: true,
      data: [{
        id: 'category-1',
        name: 'Tea',
        slug: 'tea',
        sort_order: 0,
        is_active: true,
        created_at: '',
        updated_at: '',
      }],
      error: null,
    });
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ProductForm initialData={{ ...product, category_id: 'category-1' }} onSubmit={onSubmit} />);

    const category = screen.getByLabelText(/Category/) as HTMLButtonElement;
    await waitFor(() => expect(category.disabled).toBe(false));
    fireEvent.keyDown(category, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('option', { name: 'No category' }));
    fireEvent.click(screen.getByRole('button', { name: 'Update Product' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      category_id: undefined,
    })));
  });

  it('edits attributes as key/value rows and preserves untouched typed values', async () => {
    vi.mocked(adminApi.getCategories).mockResolvedValue({ success: true, data: [], error: null });
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ProductForm initialData={product} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText('Attribute value 1'), { target: { value: '2 years' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add attribute' }));
    fireEvent.change(screen.getByLabelText('Attribute name 4'), { target: { value: 'Material' } });
    fireEvent.change(screen.getByLabelText('Attribute value 4'), { target: { value: 'Cotton' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update Product' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      attributes: { warranty: '2 years', year: 2026, featured: true, Material: 'Cotton' },
    })));
  });

  it('shows category-load failures and retries them', async () => {
    vi.mocked(adminApi.getCategories)
      .mockResolvedValueOnce({
        success: false,
        data: null,
        error: { code: 'NETWORK_ERROR', message: 'Could not load categories' },
      })
      .mockResolvedValueOnce({ success: true, data: [], error: null });
    render(<ProductForm initialData={product} onSubmit={vi.fn()} />);

    expect((await screen.findByRole('alert')).textContent).toContain('Could not load categories');
    fireEvent.click(screen.getByRole('button', { name: 'Retry categories' }));
    await waitFor(() => expect(adminApi.getCategories).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText('Could not load categories')).toBeNull());
  });
});
