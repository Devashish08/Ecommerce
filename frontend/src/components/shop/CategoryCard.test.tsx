import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CategoryCard } from './CategoryCard';
import type { Category } from '@/types';

const category: Category = {
  id: 'category-1',
  name: 'Fresh Vegetables',
  slug: 'fresh-vegetables',
  image_url: 'https://res.cloudinary.com/demo/image/upload/category.png',
  sort_order: 0,
  is_active: true,
  created_at: '2026-05-31T00:00:00Z',
  updated_at: '2026-05-31T00:00:00Z',
};

describe('CategoryCard', () => {
  it('renders the uploaded category image in the storefront card', () => {
    render(<CategoryCard category={category} shopSlug="green-grocery" />);

    const image = screen.getByAltText('Fresh Vegetables') as HTMLImageElement;
    expect(image.getAttribute('src')).toBe('https://res.cloudinary.com/demo/image/upload/category.png');
  });
});
