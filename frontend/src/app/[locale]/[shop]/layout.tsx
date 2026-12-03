import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ShopHeader } from '@/components/shop/ShopHeader';
import { ShopFooter } from '@/components/shop/ShopFooter';
import { ShopProvider } from '@/components/shop/ShopProvider';

interface ShopLayoutProps {
  children: React.ReactNode;
  params: Promise<{ shop: string }>;
}

export async function generateMetadata({ params }: ShopLayoutProps): Promise<Metadata> {
  const { shop } = await params;
  const shopData = await fetchShopForMetadata(shop);
  if (!shopData) {
    return {
      title: 'Shop Not Found',
    };
  }

  const location = [shopData.address, shopData.city, shopData.pincode].filter(Boolean).join(', ');

  return {
    title: `${shopData.name} | Local Shop`,
    description: location
      ? `Shop ${shopData.name} online. Pickup and local delivery from ${location}.`
      : `Shop ${shopData.name} online for pickup and local delivery.`,
    openGraph: {
      title: shopData.name,
      description: location || `Shop ${shopData.name} online.`,
      type: 'website',
    },
  };
}

export default async function ShopLayout({ children, params }: ShopLayoutProps) {
  const { shop: shopSlug } = await params;

  // Reserved slugs that cannot be shop names; the language codes are URL prefixes.
  const reservedSlugs = ['admin', 'auth', 'account', 'api', 'cart', 'checkout', 'en', 'hi', 'kn'];
  if (reservedSlugs.includes(shopSlug)) {
    notFound();
  }

  return (
    <ShopProvider shopSlug={shopSlug}>
      <div className="min-h-screen flex flex-col">
        <ShopHeader />
        <main className="flex-1">
          {children}
        </main>
        <ShopFooter />
      </div>
    </ShopProvider>
  );
}

interface MetadataShop {
  name: string;
  city?: string;
  address?: string;
  pincode?: string;
}

async function fetchShopForMetadata(shopSlug: string): Promise<MetadataShop | null> {
  try {
    const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080/api';
    const response = await fetch(`${apiBaseUrl}/shops/${shopSlug}`, {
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
