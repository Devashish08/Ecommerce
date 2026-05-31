import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { shopApi } from '@/lib/api';
import { ShopHeader } from '@/components/shop/ShopHeader';
import { ShopFooter } from '@/components/shop/ShopFooter';
import { FloatingWhatsAppButton } from '@/components/common/WhatsAppButton';
import { ShopProvider } from '@/components/shop/ShopProvider';

interface ShopLayoutProps {
  children: React.ReactNode;
  params: Promise<{ shop: string }>;
}

export async function generateMetadata({ params }: ShopLayoutProps): Promise<Metadata> {
  const { shop } = await params;
  // In production, fetch shop data here
  return {
    title: `${shop} | Shop`,
    description: `Welcome to ${shop}`,
  };
}

export default async function ShopLayout({ children, params }: ShopLayoutProps) {
  const { shop: shopSlug } = await params;

  // Reserved slugs that cannot be shop names
  const reservedSlugs = ['admin', 'auth', 'account', 'api', 'cart', 'checkout'];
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
