// Public shop data for server components. The browser uses lib/api.ts instead.
import { cache } from 'react';
import type { Category, PaginatedResponse, Product, Shop } from '@/types';

// Where the API runs in the same container, NEXT_PUBLIC_API_URL is a path for
// the browser (/api), which a server cannot call. API_INTERNAL_URL is then the
// direct address of the API.
const API_URL = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080/api';

// How long a rendered storefront page may be served before it is rebuilt.
// Keep `export const revalidate` in the storefront route files at the same value.
const REVALIDATE_SECONDS = 60;

type Envelope<T> = { success: boolean; data: T | null };

// Gives null for "not found". Every other failure throws: a page that is
// already cached then stays in place until the API answers again.
async function getPublic<T>(path: string, tags: string[]): Promise<T | null> {
  const response = await fetch(`${API_URL}${path}`, { next: { revalidate: REVALIDATE_SECONDS, tags } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`API answered ${response.status} for ${path}`);
  const body = (await response.json()) as Envelope<T>;
  if (!body.success || body.data == null) throw new Error(`API answered without data for ${path}`);
  return body.data;
}

const shopPath = (shopSlug: string) => `/shops/${encodeURIComponent(shopSlug)}`;

// cache(): the layout, the page and generateMetadata of one request share one call.
export const fetchShop = cache((shopSlug: string) => getPublic<Shop>(shopPath(shopSlug), [`shop:${shopSlug}`]));

export const fetchCategories = cache(async (shopSlug: string): Promise<Category[] | null> => {
  const data = await getPublic<{ categories: Category[] }>(`${shopPath(shopSlug)}/categories`, [`shop:${shopSlug}`]);
  return data ? data.categories : null;
});

export async function fetchProducts(
  shopSlug: string,
  params: Record<string, string>,
): Promise<PaginatedResponse<Product> | null> {
  const query = new URLSearchParams(params).toString();
  const data = await getPublic<{ products: Product[]; pagination: PaginatedResponse<Product>['pagination'] }>(
    `${shopPath(shopSlug)}/products${query ? `?${query}` : ''}`,
    [`shop:${shopSlug}`],
  );
  return data ? { items: data.products, pagination: data.pagination } : null;
}

export const fetchProduct = cache((shopSlug: string, productSlug: string) =>
  getPublic<Product>(`${shopPath(shopSlug)}/products/${encodeURIComponent(productSlug)}`, [
    `shop:${shopSlug}`,
    `product:${shopSlug}:${productSlug}`,
  ]),
);
