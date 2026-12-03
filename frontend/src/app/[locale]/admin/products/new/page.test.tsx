import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import NewProductPage from './page';
import { adminApi } from '@/lib/api';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));

vi.mock('@/lib/api', () => ({
  adminApi: { createProduct: vi.fn() },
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

describe('NewProductPage', () => {
  afterEach(() => vi.clearAllMocks());

  it('passes a backend save error into the product form', async () => {
    vi.mocked(adminApi.createProduct).mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'VALIDATION_ERROR', message: 'Price was rejected' },
    });
    render(<NewProductPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Save product' }));

    const form = screen.getByRole('region', { name: 'Product form' });
    expect(await within(form).findByText('Price was rejected')).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });
});
