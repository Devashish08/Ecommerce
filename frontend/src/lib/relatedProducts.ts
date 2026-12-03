import type { Product } from '@/types';

// Up to four other products of the shop, those of the same category first.
export function pickRelatedProducts(candidates: Product[], product: Product): Product[] {
  return candidates
    .filter((candidate) => candidate.id !== product.id)
    .sort((a, b) => {
      const aMatch = a.category_id === product.category_id ? 1 : 0;
      const bMatch = b.category_id === product.category_id ? 1 : 0;
      return bMatch - aMatch;
    })
    .slice(0, 4);
}
