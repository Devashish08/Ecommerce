import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pickRelatedProducts } from '@/lib/relatedProducts';
import { fetchProduct, fetchProducts } from '@/lib/serverApi';
import { ProductView } from './ProductView';

interface ProductPageProps {
  params: Promise<{ shop: string; slug: string }>;
}

export const revalidate = 60;

// No product is built ahead of time; each page is rendered on its first visit and then cached.
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { shop, slug } = await params;
  // A failed lookup must not break the page head.
  const product = await fetchProduct(shop, slug).catch(() => null);
  if (!product) {
    return {
      title: 'Product Not Found',
    };
  }

  const image = Array.isArray(product.images) ? product.images[0] : undefined;
  const description = product.description || `Buy ${product.name} online for pickup or local delivery.`;

  return {
    title: `${product.name} | ${product.category?.name || 'Product'}`,
    description,
    openGraph: {
      title: product.name,
      description,
      images: image ? [{ url: image }] : undefined,
      type: 'website',
    },
  };
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { shop, slug } = await params;

  // "Not found" is an answer; any other failure leaves the loading to the browser, which can retry.
  const product = await fetchProduct(shop, slug).catch(() => undefined);
  if (product === null) {
    notFound();
  }
  const related = product
    ? await fetchProducts(shop, { limit: '8' }).catch(() => null)
    : null;

  return (
    <ProductView
      params={params}
      initialProduct={product}
      initialRelatedProducts={product && related ? pickRelatedProducts(related.items, product) : undefined}
    />
  );
}
