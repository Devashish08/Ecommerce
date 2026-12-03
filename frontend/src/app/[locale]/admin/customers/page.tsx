'use client';

import { useState, useEffect, useCallback } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { adminApi } from '@/lib/api';
import { formatDate, formatPrice } from '@/lib/utils';
import type { AdminCustomer, Pagination } from '@/types';
import { Users, Search, ChevronLeft, ChevronRight, Phone } from 'lucide-react';

const pill = 'inline-flex rounded-full border px-2 py-0.5 text-xs font-medium';

export default function CustomersPage() {
  const t = useTranslations('AdminCustomers');
  const locale = useLocale();
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: 10,
    total: 0,
    total_pages: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchCustomers = useCallback(async (page: number = 1) => {
    setIsLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      params.set('page', page.toString());
      params.set('limit', pagination.limit.toString());
      if (debouncedSearch) {
        params.set('search', debouncedSearch);
      }

      const response = await adminApi.getCustomers(params);
      if (response.success && response.data) {
        setCustomers(response.data.items);
        setPagination(response.data.pagination);
      } else {
        setError(response.error?.message || t('loadFailed'));
      }
    } catch {
      setError(t('loadFailed'));
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, pagination.limit, t]);

  useEffect(() => {
    fetchCustomers(1);
  }, [debouncedSearch, fetchCustomers]);

  const handlePageChange = (newPage: number) => {
    fetchCustomers(newPage);
  };

  if (isLoading && customers.length === 0) {
    return <PageLoader />;
  }

  // One table for every screen: on a phone each row is laid out as a card.
  const rowClass =
    'grid grid-cols-[2.5rem_minmax(0,1fr)_auto] gap-x-3 gap-y-1 rounded-lg border bg-card p-3 shadow-card md:table-row md:rounded-none md:border-0 md:border-b md:shadow-none';
  const cellClass = 'block md:table-cell md:p-3 md:align-middle';
  const headClass = 'p-3 text-left font-medium text-muted-foreground';

  return (
    <div className="space-y-4 md:space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight md:text-2xl">{t('title')}</h1>
        <p className="text-muted-foreground">{t('subtitle')}</p>
      </div>

      {error && (
        <div role="alert" className="rounded-md bg-destructive-soft p-4 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Users className="h-5 w-5" aria-hidden="true" />
          {t('listTitle', { count: pagination.total })}
        </h2>
        <div className="relative w-full md:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {customers.length === 0 && !isLoading ? (
        <div className="rounded-lg border bg-card px-4 py-12 text-center shadow-card">
          <Users className="mx-auto mb-4 h-12 w-12 text-muted-foreground" aria-hidden="true" />
          <h3 className="mb-1 text-lg font-medium">{t('emptyTitle')}</h3>
          <p className="text-muted-foreground">
            {debouncedSearch
              ? t('emptyNoMatch', { query: debouncedSearch })
              : t('emptyDefault')}
          </p>
        </div>
      ) : (
        <>
          <div className="md:rounded-lg md:border md:bg-card">
            <table className="block w-full text-sm md:table">
              <thead className="hidden border-b md:table-header-group">
                <tr>
                  <th className={headClass}>{t('colCustomer')}</th>
                  <th className={headClass}>{t('colEmail')}</th>
                  <th className={headClass}>{t('colPhone')}</th>
                  <th className={`${headClass} text-center`}>{t('colOrders')}</th>
                  <th className={`${headClass} text-right`}>{t('colSpent')}</th>
                  <th className={headClass}>{t('colLastOrder')}</th>
                </tr>
              </thead>
              <tbody className="block space-y-3 md:table-row-group md:space-y-0">
                {customers.map((customer) => (
                  <tr key={customer.id} className={rowClass}>
                    <td className={`${cellClass} col-span-2 col-start-1 row-start-1 min-w-0`}>
                      <div className="flex items-center gap-3">
                        <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-soft">
                          <span className="text-sm font-medium text-primary">
                            {(customer.name || t('unknown')).charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="break-words font-medium">{customer.name || t('unknown')}</p>
                          <span className={`${pill} border-transparent bg-muted text-muted-foreground`}>
                            {customer.is_guest ? t('guest') : t('account')}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className={`${cellClass} col-span-3 min-w-0 break-all text-xs text-muted-foreground md:text-sm`}>
                      {customer.email || '-'}
                    </td>
                    <td className={`${cellClass} col-span-3`}>
                      {customer.phone ? (
                        <a
                          href={`tel:${customer.phone}`}
                          aria-label={t('call', { phone: customer.phone })}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-sm font-medium md:min-h-0 md:border-0 md:px-0 md:font-normal md:text-muted-foreground"
                        >
                          <Phone className="h-4 w-4 text-primary md:hidden" aria-hidden="true" />
                          <span>{customer.phone}</span>
                        </a>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </td>
                    <td className={`${cellClass} col-span-3 text-xs text-muted-foreground md:text-center md:text-sm`}>
                      <span className="md:hidden">{t('colOrders')}: </span>
                      <span className={`${pill} border-border text-foreground`}>{customer.orders_count ?? 0}</span>
                    </td>
                    <td className={`${cellClass} col-start-3 row-start-1 text-right font-semibold md:text-right md:font-medium`}>
                      {formatPrice(customer.total_spent ?? 0)}
                    </td>
                    <td className={`${cellClass} col-span-3 text-xs text-muted-foreground md:text-sm`}>
                      <span className="md:hidden">{t('colLastOrder')}: </span>
                      {formatDate(customer.last_order_at, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {pagination.total_pages > 1 && (
            <div className="flex flex-col items-center gap-2 md:flex-row md:justify-between">
              <p className="text-sm text-muted-foreground">
                {t('showing', {
                  from: (pagination.page - 1) * pagination.limit + 1,
                  to: Math.min(pagination.page * pagination.limit, pagination.total),
                  total: pagination.total,
                })}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  onClick={() => handlePageChange(pagination.page - 1)}
                  disabled={pagination.page <= 1 || isLoading}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  {t('previous')}
                </Button>
                <span className="px-2 text-sm text-muted-foreground">
                  {t('page', { page: pagination.page, pages: pagination.total_pages })}
                </span>
                <Button
                  variant="outline"
                  onClick={() => handlePageChange(pagination.page + 1)}
                  disabled={pagination.page >= pagination.total_pages || isLoading}
                >
                  {t('next')}
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
