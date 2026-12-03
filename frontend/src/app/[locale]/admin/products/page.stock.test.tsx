import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminProductsPage from './page';
import { adminApi } from '@/lib/api';
import { toast } from 'sonner';
import type { Product } from '@/types';

const router = { replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/api', () => ({ adminApi: {
  getProducts: vi.fn(), getCategories: vi.fn(), deleteProduct: vi.fn(), changeProductStock: vi.fn(),
} }));

const tea: Product = {
  id: 'product-1', name: 'Tea', slug: 'tea', price: 10000, images: [], stock: 10,
  low_stock_threshold: 5, is_active: true, hide_when_out_of_stock: false, attributes: {}, created_at: '', updated_at: '',
};
const rice: Product = { ...tea, id: 'product-2', name: 'Rice', slug: 'rice', stock: 3 };

async function showProducts(items: Product[] = [tea]) {
  vi.mocked(adminApi.getCategories).mockResolvedValue({ success: true, data: [], error: null });
  vi.mocked(adminApi.getProducts).mockResolvedValue({ success: true, error: null,
    data: { items, pagination: { page: 1, limit: 10, total: items.length, total_pages: 1 } } });
  await act(async () => { render(<AdminProductsPage />); });
}
const stockOf = (name: string) => within(screen.getByText(name).closest('tr')!).getByRole('status').textContent;
const answer = (id: string, stock: number) => ({ success: true as const, data: { id, stock }, error: null });
const refusal = (code: string, message: string) => ({ success: false as const, data: null, error: { code, message } });

afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe('quick stock control', () => {
  it('adds one with the plus button and shows the stock from the answer', async () => {
    vi.mocked(adminApi.changeProductStock).mockResolvedValue(answer('product-1', 14));
    await showProducts();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Increase stock of Tea' })); });
    expect(adminApi.changeProductStock).toHaveBeenCalledExactlyOnceWith('product-1', { delta: 1 });
    // The server answer wins over the local sum: another order may have changed the stock.
    expect(stockOf('Tea')).toBe('14');
  });

  it('removes one with the minus button', async () => {
    vi.mocked(adminApi.changeProductStock).mockResolvedValue(answer('product-1', 9));
    await showProducts();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Decrease stock of Tea' })); });
    expect(adminApi.changeProductStock).toHaveBeenCalledExactlyOnceWith('product-1', { delta: -1 });
    expect(stockOf('Tea')).toBe('9');
  });

  it('marks a product sold out by setting the stock to zero', async () => {
    vi.mocked(adminApi.changeProductStock).mockResolvedValue(answer('product-1', 0));
    await showProducts();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Mark sold out' })); });
    expect(adminApi.changeProductStock).toHaveBeenCalledExactlyOnceWith('product-1', { stock: 0 });
    expect(stockOf('Tea')).toBe('0');
    expect(screen.getByText('Out of Stock')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark sold out' })).toBeNull();
  });

  it('cannot go below zero or mark a product sold out that has no stock', async () => {
    await showProducts([{ ...tea, stock: 0 }]);
    expect((screen.getByRole('button', { name: 'Decrease stock of Tea' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Mark sold out' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Increase stock of Tea' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('shows the server message and keeps the number when the change fails', async () => {
    vi.mocked(adminApi.changeProductStock).mockResolvedValue(refusal('INSUFFICIENT_STOCK', 'Stock cannot go below zero'));
    await showProducts([{ ...tea, stock: 1 }]);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Decrease stock of Tea' })); });
    expect(toast.error).toHaveBeenCalledWith('Stock cannot go below zero');
    expect(stockOf('Tea')).toBe('1');
  });

  it('keeps the number and says so when the request cannot reach the server', async () => {
    vi.mocked(adminApi.changeProductStock).mockRejectedValue(new Error('network'));
    await showProducts();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Increase stock of Tea' })); });
    expect(toast.error).toHaveBeenCalledWith('Could not change the stock. Try again.');
    expect(stockOf('Tea')).toBe('10');
  });

  it('disables the controls of a row while its request runs, and allows a repeat after the answer', async () => {
    let finish!: (value: ReturnType<typeof answer>) => void;
    vi.mocked(adminApi.changeProductStock).mockReturnValueOnce(new Promise((done) => { finish = done; }))
      .mockResolvedValueOnce(answer('product-1', 12));
    await showProducts([tea, rice]);
    const plus = screen.getByRole('button', { name: 'Increase stock of Tea' }) as HTMLButtonElement;
    fireEvent.click(plus);
    fireEvent.click(plus);
    expect(adminApi.changeProductStock).toHaveBeenCalledTimes(1);
    expect(plus.disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Decrease stock of Tea' }) as HTMLButtonElement).disabled).toBe(true);
    // Another row is not blocked.
    expect((screen.getByRole('button', { name: 'Increase stock of Rice' }) as HTMLButtonElement).disabled).toBe(false);
    await act(async () => { finish(answer('product-1', 11)); });
    expect(plus.disabled).toBe(false);
    expect(stockOf('Tea')).toBe('11');
    await act(async () => { fireEvent.click(plus); });
    expect(stockOf('Tea')).toBe('12');
    expect(stockOf('Rice')).toBe('3');
  });
});
