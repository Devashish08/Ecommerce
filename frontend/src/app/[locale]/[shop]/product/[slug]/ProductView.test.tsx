import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductView as ProductPage } from './ProductView';
import { shopApi } from '@/lib/api';
import { useCartStore, useShopStore } from '@/store';
import { toast } from 'sonner';
import type { Product } from '@/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/api', () => ({ shopApi: { getProduct: vi.fn(), getProducts: vi.fn() }, wishlistApi: { addToWishlist: vi.fn() } }));
vi.mock('@/components/shop/ProductCard', () => ({ ProductCard: ({ product }: { product: Product }) => <div data-testid="related-product">{product.name}</div> }));

const product: Product = {
  id: 'product-1', name: 'Tea', slug: 'tea', category_id: 'category-1', price: 10000,
  images: [], stock: 10, low_stock_threshold: 5, is_active: true,
  hide_when_out_of_stock: false, attributes: {}, created_at: '', updated_at: '',
};

async function renderProduct(items: Product[] = []) {
  useShopStore.setState({ currentShop: { id: 'shop-1', slug: 'main', name: 'Main Shop', settings: {}, is_active: true } });
  vi.mocked(shopApi.getProduct).mockResolvedValue({ success: true, data: product, error: null });
  vi.mocked(shopApi.getProducts).mockResolvedValue({
    success: true, data: { items, pagination: { page: 1, limit: 8, total: items.length, total_pages: 1 } }, error: null,
  });
  await act(async () => { render(<Suspense fallback={null}><ProductPage params={Promise.resolve({ shop: 'main', slug: 'tea' })} /></Suspense>); });
}

describe('product information', () => {
  afterEach(() => { cleanup(); useShopStore.setState({ currentShop: null }); vi.resetAllMocks(); });

  it.each([true, false])('awaits add confirmation before reporting the result %s', async accepted => {
    let finish!: (value: boolean) => void;
    const original = useCartStore.getState().addItem;
    useCartStore.setState({ addItem: vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; })) });
    try {
      await renderProduct();
      fireEvent.click(screen.getByRole('button', { name: 'Add to Cart' }));
      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
      await act(async () => finish(accepted));
      expect(accepted ? toast.success : toast.error).toHaveBeenCalledWith(accepted ? 'Added to cart' : 'Failed to add to cart');
      expect(accepted ? toast.error : toast.success).not.toHaveBeenCalled();
    } finally {
      useCartStore.setState({ addItem: original });
    }
  });

  it('links to the shop refund policy without promising unconfigured return terms', async () => {
    await renderProduct();
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Policy' }), { button: 0, ctrlKey: false });
    expect(screen.getByRole('link', { name: 'Refund and Cancellation Policy' }).getAttribute('href')).toBe('/main/policies/refund');
    expect(screen.queryByText(/7 days|original packaging|WhatsApp for return requests|MVP/i)).toBeNull();
  });

  it('uses backend category IDs to prioritize related products and excludes itself', async () => {
    await renderProduct([
      { ...product, id: 'other-1', name: 'Other category', category_id: 'category-2' },
      product,
      { ...product, id: 'same-1', name: 'Same category' },
      ...Array.from({ length: 5 }, (_, index) => ({ ...product, id: `other-${index + 2}`, name: `Other ${index}`, category_id: 'category-2' })),
    ]);
    const related = screen.getAllByTestId('related-product');
    expect(related).toHaveLength(4);
    expect(related[0].textContent).toBe('Same category');
    expect(related.map((item) => item.textContent)).not.toContain('Tea');
  });

  it('shows the product that the server loaded without asking the API again', async () => {
    useShopStore.setState({ currentShop: { id: 'shop-1', slug: 'main', name: 'Main Shop', settings: {}, is_active: true } });
    const related = { ...product, id: 'product-2', name: 'Coffee', slug: 'coffee' };

    await act(async () => {
      render(
        <Suspense fallback={null}>
          <ProductPage
            params={Promise.resolve({ shop: 'main', slug: 'tea' })}
            initialProduct={product}
            initialRelatedProducts={[related]}
          />
        </Suspense>,
      );
    });

    expect(screen.getByRole('heading', { name: 'Tea' })).toBeTruthy();
    expect(screen.getByTestId('related-product').textContent).toBe('Coffee');
    expect(shopApi.getProduct).not.toHaveBeenCalled();
    expect(shopApi.getProducts).not.toHaveBeenCalled();
  });
});
