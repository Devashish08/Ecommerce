import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminProductsPage from './page';
import { adminApi } from '@/lib/api';
import type { Product } from '@/types';

const router = { replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams('page=2') }));
vi.mock('@/lib/api', () => ({ adminApi: { getProducts: vi.fn(), getCategories: vi.fn(), deleteProduct: vi.fn() } }));

const product: Product = {
  id: 'product-1', name: 'Tea', slug: 'tea', price: 10000, images: [], stock: 10,
  low_stock_threshold: 5, is_active: true, hide_when_out_of_stock: false, attributes: {}, created_at: '', updated_at: '',
};
const response = (item = product) => ({ success: true, data: { items: [item], pagination: { page: 2, limit: 10, total: 11, total_pages: 2 } }, error: null });
async function showProducts() {
  vi.mocked(adminApi.getCategories).mockResolvedValue({ success: true, data: [], error: null });
  await act(async () => { render(<AdminProductsPage />); });
}

describe('admin product list', () => {
  afterEach(() => { cleanup(); vi.resetAllMocks(); });

  it('shows list errors and retries rather than claiming no products', async () => {
    vi.mocked(adminApi.getProducts).mockResolvedValueOnce({ success: false, data: null, error: { code: 'DB_ERROR', message: 'Catalog unavailable' } })
      .mockResolvedValueOnce(response());
    await showProducts();
    expect(screen.queryByText('No products found.')).toBeNull();
    expect(screen.getByText('Catalog unavailable')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try Again' })); });
    expect(screen.getByText('Tea')).toBeTruthy();
  });

  it('prints nothing extra in the price cell when the compare price is zero', async () => {
    vi.mocked(adminApi.getProducts).mockResolvedValue(response({ ...product, compare_price: 0 }));
    await showProducts();
    expect(screen.getByText('₹100').closest('td')?.textContent).toBe('₹100');
  });

  it('resets page two when a search is typed without requiring Enter', async () => {
    vi.mocked(adminApi.getProducts).mockResolvedValue(response());
    await showProducts();
    await act(async () => { fireEvent.change(screen.getByPlaceholderText('Search products...'), { target: { value: 'rice' } }); });
    const params = vi.mocked(adminApi.getProducts).mock.calls.at(-1)?.[0];
    expect(params?.get('page')).toBe('1');
    expect(params?.get('search')).toBe('rice');
  });

  it('shows deactivate failures inside the dialog, preserves the row and permits retry', async () => {
    let resolve!: (value: { success: boolean; data: null; error: { code: string; message: string } }) => void;
    vi.mocked(adminApi.getProducts).mockResolvedValue(response());
    vi.mocked(adminApi.deleteProduct).mockReturnValueOnce(new Promise((done) => { resolve = done; }))
      .mockResolvedValueOnce({ success: true, data: null, error: null });
    await showProducts();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Deactivate Product' });
    const confirm = within(dialog).getByRole('button', { name: 'Deactivate' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(adminApi.deleteProduct).toHaveBeenCalledTimes(1);
    await act(async () => { resolve({ success: false, data: null, error: { code: 'DB_ERROR', message: 'Cannot deactivate now' } }); });
    expect(within(dialog).getByRole('alert').textContent).toContain('Cannot deactivate now');
    expect(screen.getByText('Tea')).toBeTruthy();
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Deactivate' })); });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Tea')).toBeNull();
  });
});
