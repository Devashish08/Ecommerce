'use client';

import { Suspense, use } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Search } from 'lucide-react';
import { Breadcrumb } from '@/components/common/Breadcrumb';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { PaginatedProductGrid, ProductGrid } from '@/components/shop/ProductGrid';
import { Input } from '@/components/ui/input';
import { useShop } from '@/components/shop/ShopContext';

interface SearchPageProps {
  params: Promise<{ shop: string }>;
}

// The shop pages are rendered ahead of the request and cached. A page that reads
// the query string must then sit inside a Suspense boundary, or the server
// answers HTTP 500 for it in a production build.
export default function SearchPage({ params }: SearchPageProps) {
  return (
    <Suspense fallback={<PageLoader />}>
      <SearchView params={params} />
    </Suspense>
  );
}

function SearchView({ params }: SearchPageProps) {
  const t = useTranslations('Search');
  const { shop } = use(params);
  const searchParams = useSearchParams();
  const query = searchParams.get('q')?.trim() || '';
  const { currentShop } = useShop();

  if (!currentShop) {
    return <PageLoader />;
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <Breadcrumb
        items={[
          { label: currentShop.name, href: `/${shop}` },
          { label: t('breadcrumb') },
        ]}
        className="mb-6"
      />

      <div className="mb-8 space-y-4">
        <div>
          <h1 className="text-2xl font-bold">{t('title')}</h1>
          <p className="text-muted-foreground">
            {query ? t('resultsFor', { query }) : t('prompt')}
          </p>
        </div>

        <form action={`/${shop}/search`} className="relative max-w-xl">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            key={query}
            type="search"
            aria-label={t('inputLabel')}
            name="q"
            defaultValue={query}
            placeholder={t('placeholder')}
            className="pl-10"
          />
        </form>
      </div>

      {query ? (
        <PaginatedProductGrid
          shopSlug={shop}
          query={new URLSearchParams({ q: query }).toString()}
          errorTitle={t('failedTitle')}
          emptyMessage={t('noMatch')}
        />
      ) : (
        <ProductGrid products={[]} emptyMessage={t('begin')} />
      )}
    </div>
  );
}
