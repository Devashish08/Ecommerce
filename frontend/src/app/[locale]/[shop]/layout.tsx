import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ShopHeader } from '@/components/shop/ShopHeader';
import { ShopFooter } from '@/components/shop/ShopFooter';
import { CartBar } from '@/components/shop/CartBar';
import { ShopProvider } from '@/components/shop/ShopProvider';
import { fetchCategories, fetchShop } from '@/lib/serverApi';

interface ShopLayoutProps {
  children: React.ReactNode;
  params: Promise<{ shop: string }>;
}

// Storefront pages are rendered on the server and served from cache for this
// many seconds. No shop is built ahead of time; each is rendered on its first visit.
export const revalidate = 60;

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: ShopLayoutProps): Promise<Metadata> {
  const { shop } = await params;
  // A failed lookup must not break the page head; the layout reports the failure.
  const shopData = await fetchShop(shop).catch(() => null);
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

  const shop = await fetchShop(shopSlug);
  if (!shop) {
    notFound();
  }
  // The page works without the category list; the browser loads it when this fails.
  const categories = await fetchCategories(shopSlug).catch(() => null);

  return (
    <ShopProvider shopSlug={shopSlug} initialShop={shop} initialCategories={categories ?? undefined}>
      <div className="min-h-screen flex flex-col">
        <ShopHeader />
        <main className="flex-1">
          {children}
        </main>
        <ShopFooter />
        <CartBar shopSlug={shopSlug} />
      </div>
    </ShopProvider>
  );
}
