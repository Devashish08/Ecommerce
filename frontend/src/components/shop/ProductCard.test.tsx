import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProductCard } from './ProductCard';
import type { Product } from '@/types';

vi.mock('@/store', () => ({
  useShopStore: () => ({
    currentShop: { slug: 'green-grocery' },
  }),
  useCartStore: () => ({
    addItem: vi.fn(),
  }),
  useAuthStore: () => ({
    isAuthenticated: false,
  }),
}));

vi.mock('@/lib/api', () => ({
  wishlistApi: {
    addToWishlist: vi.fn(),
  },
}));

const product: Product = {
  id: 'product-1',
  category_id: 'category-1',
  name: 'Tomatoes',
  slug: 'tomatoes',
  description: 'Fresh tomatoes',
  price: 6000,
  compare_price: 7000,
  images: ['https://res.cloudinary.com/demo/image/upload/product.png'],
  stock: 10,
  low_stock_threshold: 5,
  sku: 'TOM-1KG',
  is_active: true,
  hide_when_out_of_stock: false,
  attributes: {},
  created_at: '2026-05-31T00:00:00Z',
  updated_at: '2026-05-31T00:00:00Z',
};

describe('ProductCard', () => {
  it('renders the uploaded product image in the storefront card', () => {
    render(<ProductCard product={product} />);

    const image = screen.getByAltText('Tomatoes') as HTMLImageElement;
    expect(image.getAttribute('src')).toBe('https://res.cloudinary.com/demo/image/upload/product.png');
  });
});
