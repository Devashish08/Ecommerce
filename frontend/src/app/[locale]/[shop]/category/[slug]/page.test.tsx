import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CategoryPage from './page';
import { fetchCategories, fetchProducts } from '@/lib/serverApi';
import type { Category } from '@/types';

vi.mock('@/lib/serverApi', () => ({ fetchCategories: vi.fn(), fetchProducts: vi.fn(), fetchShop: vi.fn() }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('Not found'); } }));
vi.mock('./CategoryView', () => ({ CategoryView: () => null }));

const categories = [{ id: 'cat-1', name: 'Tea', slug: 'tea' }] as Category[];
const list = { items: [], pagination: { page: 1, limit: 20, total: 0, total_pages: 0 } };
const open = (slug: string) =>
  CategoryPage({ params: Promise.resolve({ locale: 'en', shop: 'main', slug }) }) as Promise<ReactElement<{ initialProducts?: unknown }>>;

describe('category route', () => {
  afterEach(() => { vi.resetAllMocks(); });

  it('loads page one of the category in the order and size the browser list continues with', async () => {
    vi.mocked(fetchCategories).mockResolvedValue(categories);
    vi.mocked(fetchProducts).mockResolvedValue(list);

    const element = await open('tea');

    expect(fetchProducts).toHaveBeenCalledWith('main', { sort: 'newest', page: '1', limit: '20', category: 'tea' });
    expect(element.props.initialProducts).toBe(list);
  });

  it('lists every product for "all" without a category filter', async () => {
    vi.mocked(fetchCategories).mockResolvedValue(categories);
    vi.mocked(fetchProducts).mockResolvedValue(list);

    await open('all');

    expect(fetchProducts).toHaveBeenCalledWith('main', { sort: 'newest', page: '1', limit: '20' });
  });

  it('answers "not found" for a category that the shop does not have', async () => {
    vi.mocked(fetchCategories).mockResolvedValue(categories);

    await expect(open('gone')).rejects.toThrow('Not found');
    expect(fetchProducts).not.toHaveBeenCalled();
  });

  it('leaves the loading to the browser when the API does not answer', async () => {
    vi.mocked(fetchCategories).mockRejectedValue(new Error('API answered 503'));
    vi.mocked(fetchProducts).mockRejectedValue(new Error('API answered 503'));

    const element = await open('tea');

    expect(element.props.initialProducts).toBeUndefined();
  });
});
