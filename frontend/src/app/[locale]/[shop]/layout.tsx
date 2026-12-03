import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { ShopHeader } from '@/components/shop/ShopHeader';
import { ShopFooter } from '@/components/shop/ShopFooter';
import { CartBar } from '@/components/shop/CartBar';
import { ShopProvider } from '@/components/shop/ShopProvider';
import { routing } from '@/i18n/routing';
import { shopManifestUrl } from '@/lib/installManifest';
import { fetchCategories, fetchShop } from '@/lib/serverApi';

interface ShopLayoutProps {
  children: React.ReactNode;
  params: Promise<{ locale: string; shop: string }>;
}

// Storefront pages are rendered on the server and served from cache for this
// many seconds. No shop is built ahead of time; each is rendered on its first visit.
export const revalidate = 60;

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: ShopLayoutProps): Promise<Metadata> {
  const { locale, shop } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'ShopChrome.metadata' });
  // A failed lookup must not break the page head; the layout reports the failure.
  const shopData = await fetchShop(shop).catch(() => null);
  if (!shopData) {
    return {
      title: t('notFound'),
    };
  }

  const location = [shopData.address, shopData.city, shopData.pincode].filter(Boolean).join(', ');

  return {
    title: t('title', { name: shopData.name }),
    description: location
      ? t('descriptionWithLocation', { name: shopData.name, location })
      : t('description', { name: shopData.name }),
    // The shop can be put on a phone's home screen as an app of its own.
    manifest: shopManifestUrl(shopData.slug),
    openGraph: {
      title: shopData.name,
      description: location || t('shortDescription', { name: shopData.name }),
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
