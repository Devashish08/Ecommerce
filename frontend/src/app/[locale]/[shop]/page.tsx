import { fetchProducts } from '@/lib/serverApi';
import { ShopHomeView } from './ShopHomeView';

export const revalidate = 60;

export default async function ShopHomePage({ params }: { params: Promise<{ shop: string }> }) {
  const { shop } = await params;
  // The page shell works without the products; the browser then loads them and offers a retry.
  const products = await fetchProducts(shop, { limit: '12', sort: 'newest' }).catch(() => null);

  return <ShopHomeView initialProducts={products?.items ?? null} />;
}
