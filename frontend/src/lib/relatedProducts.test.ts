import { expect, it } from 'vitest';
import { pickRelatedProducts } from './relatedProducts';
import type { Product } from '@/types';

const make = (id: string, category_id: string) => ({ id, category_id }) as Product;

it('leaves out the product itself, puts its category first and stops at four', () => {
  const product = make('p', 'tea');
  const candidates = [
    make('a', 'rice'), make('p', 'tea'), make('b', 'tea'), make('c', 'rice'), make('d', 'tea'), make('e', 'rice'),
  ];

  expect(pickRelatedProducts(candidates, product).map((item) => item.id)).toEqual(['b', 'd', 'a', 'c']);
});
