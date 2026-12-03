import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import { fetchCategories, fetchProducts, fetchShop } from '@/lib/serverApi';
import { DEFAULT_PRODUCT_SORT, PRODUCT_LIST_PAGE_SIZE } from '@/lib/productList';
import { CategoryView } from './CategoryView';

interface CategoryPageProps {
  params: Promise<{ locale: string; shop: string; slug: string }>;
}

// "all" is the list of every product of the shop, not a category of its own.
const ALL_PRODUCTS = 'all';

export const revalidate = 60;

// No category is built ahead of time; each page is rendered on its first visit and then cached.
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { locale, shop: shopSlug, slug } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'Category' });
  // A failed lookup must not break the page head.
  const [shop, categories] = await Promise.all([
    fetchShop(shopSlug).catch(() => null),
    fetchCategories(shopSlug).catch(() => null),
  ]);
  const name = slug === ALL_PRODUCTS ? t('allProducts') : categories?.find((category) => category.slug === slug)?.name;
  if (!name) return {};

  return {
    title: shop ? `${name} | ${shop.name}` : name,
    description: t('metadataDescription', { name, shop: shop?.name ?? '' }),
  };
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { shop, slug } = await params;

  // A category that the shop does not have is "not found". When the list of categories
  // cannot be read, the browser loads the page and can retry.
  const categories = await fetchCategories(shop).catch(() => undefined);
  if (slug !== ALL_PRODUCTS && categories && !categories.some((category) => category.slug === slug)) {
    notFound();
  }

  // Page one in the same order and size as the list in the browser asks for.
  const query: Record<string, string> = { sort: DEFAULT_PRODUCT_SORT, page: '1', limit: String(PRODUCT_LIST_PAGE_SIZE) };
  if (slug !== ALL_PRODUCTS) query.category = slug;
  const products = await fetchProducts(shop, query).catch(() => null);

  return <CategoryView params={params} initialProducts={products ?? undefined} />;
}
