import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import EditProductPage from './page';
import { adminApi } from '@/lib/api';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'product-1' }),
  useRouter: () => ({ push }),
}));

vi.mock('@/lib/api', () => ({
  adminApi: {
    getProduct: vi.fn(),
    updateProduct: vi.fn(),
  },
}));

vi.mock('@/components/admin/ProductForm', () => ({
  ProductForm: ({ onSubmit, submitError }: {
    onSubmit: (data: Record<string, unknown>) => Promise<void>;
    submitError?: string | null;
  }) => (
    <section aria-label="Product form">
      {submitError && <p>{submitError}</p>}
      <button type="button" onClick={() => onSubmit({ name: 'Tea' })}>Save product</button>
    </section>
  ),
}));

describe('EditProductPage', () => {
  afterEach(() => vi.clearAllMocks());

  it('passes a backend save error into the product form', async () => {
    vi.mocked(adminApi.getProduct).mockResolvedValue({
      success: true,
      data: {
        id: 'product-1',
        name: 'Tea',
        slug: 'tea',
        price: 10000,
        images: [],
        stock: 5,
        low_stock_threshold: 2,
        is_active: true,
        hide_when_out_of_stock: false,
        attributes: {},
        created_at: '',
        updated_at: '',
      },
      error: null,
    });
    vi.mocked(adminApi.updateProduct).mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'VALIDATION_ERROR', message: 'Compare price was rejected' },
    });
    render(<EditProductPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Save product' }));

    const form = screen.getByRole('region', { name: 'Product form' });
    expect(await within(form).findByText('Compare price was rejected')).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });
});
