import type { Metadata } from 'next';

interface ProductLayoutProps {
  children: React.ReactNode;
  params: Promise<{ shop: string; slug: string }>;
}

export async function generateMetadata({ params }: ProductLayoutProps): Promise<Metadata> {
  const { shop, slug } = await params;
  const product = await fetchProductForMetadata(shop, slug);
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

export default function ProductLayout({ children }: ProductLayoutProps) {
  return children;
}

interface MetadataProduct {
  name: string;
  description?: string;
  images?: string[];
  category?: {
    name?: string;
  };
}

async function fetchProductForMetadata(shopSlug: string, productSlug: string): Promise<MetadataProduct | null> {
  try {
    const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080/api';
    const response = await fetch(`${apiBaseUrl}/shops/${shopSlug}/products/${productSlug}`, {
      next: { revalidate: 300 },
    });
    if (!response.ok) {
      return null;
    }
    const body = await response.json();
    return body?.data ?? null;
  } catch {
    return null;
  }
}
