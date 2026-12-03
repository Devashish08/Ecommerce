'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { PaymentMethodLabel } from '@/components/order/PaymentMethodLabel';
import { OrderStatusSelect } from '@/components/admin/OrderStatusSelect';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorDisplay } from '@/components/common/ErrorDisplay';
import { adminApi } from '@/lib/api';
import { formatOrderDateIST, formatOrderTimeIST } from '@/lib/orderDate';
import { ORDER_STATUSES } from '@/lib/orderStatus';
import { formatPrice } from '@/lib/utils';
import type { Order, OrderStatus, Pagination } from '@/types';
import { ChevronLeft, ChevronRight, Package, Phone, Store, Truck } from 'lucide-react';

export default function AdminOrdersPage() {
  const t = useTranslations('AdminOrders');
  const locale = useLocale();
  const tStatus = useTranslations('OrderStatus');
  const [orders, setOrders] = useState<Order[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const fetchOrders = useCallback(async () => {
    requestId.current += 1;
    const id = requestId.current;
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', currentPage.toString());
      params.set('limit', '10');

      if (statusFilter !== 'all') {
        params.set('status', statusFilter);
      }
      if (startDate) {
        params.set('start_date', startDate);
      }
      if (endDate) {
        params.set('end_date', endDate);
      }

      const response = await adminApi.getOrders(params);
      if (id !== requestId.current) return;

      if (response.success && response.data) {
        setOrders(response.data.items);
        setPagination(response.data.pagination);
      } else {
        setError(response.error?.message || t('loadFailed'));
      }
    } catch {
      if (id === requestId.current) setError(t('loadError'));
    } finally {
      if (id === requestId.current) setIsLoading(false);
    }
  }, [currentPage, statusFilter, startDate, endDate, t]);

  useEffect(() => {
    fetchOrders();
    return () => { requestId.current += 1; };
  }, [fetchOrders]);

  const handleStatusChange = (orderId: string, newStatus: OrderStatus) => {
    setOrders((prevOrders) =>
      prevOrders.map((order) =>
        order.id === orderId ? { ...order, status: newStatus } : order
      )
    );
  };

  const getCustomerName = (order: Order) => order.customer_name || order.guest_name || t('registeredUser');

  if (isLoading && orders.length === 0) {
    return <PageLoader />;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold md:text-2xl">{t('title')}</h1>

      {/* Filters */}
      <div className="grid grid-cols-2 gap-2 rounded-lg border bg-card p-3 md:flex md:flex-wrap md:items-center md:gap-4">
        <div className="col-span-2 md:w-[200px]">
          <Select value={statusFilter} onValueChange={(value) => { setStatusFilter(value); setCurrentPage(1); }}>
            <SelectTrigger aria-label={t('filterStatus')} className="h-11! w-full">
              <SelectValue placeholder={t('filterStatusPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tStatus('filterAll')}</SelectItem>
              {ORDER_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {tStatus(`label.${status}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <label className="flex min-w-0 flex-col gap-1 md:flex-row md:items-center md:gap-2">
          <span className="shrink-0 text-sm text-muted-foreground">{t('from')}</span>
          <Input
            type="date"
            aria-label={t('fromLabel')}
            value={startDate}
            onChange={(e) => { setStartDate(e.target.value); setCurrentPage(1); }}
            className="h-11 min-w-0 md:w-[160px]"
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1 md:flex-row md:items-center md:gap-2">
          <span className="shrink-0 text-sm text-muted-foreground">{t('to')}</span>
          <Input
            type="date"
            aria-label={t('toLabel')}
            value={endDate}
            onChange={(e) => { setEndDate(e.target.value); setCurrentPage(1); }}
            className="h-11 min-w-0 md:w-[160px]"
          />
        </label>
        {(statusFilter !== 'all' || startDate || endDate) && (
          <Button
            variant="outline"
            className="col-span-2 h-11"
            onClick={() => {
              setStatusFilter('all');
              setStartDate('');
              setEndDate('');
              setCurrentPage(1);
            }}
          >
            {t('clear')}
          </Button>
        )}
      </div>

      {/* Orders */}
      {error ? (
        <ErrorDisplay title={t('loadFailedTitle')} message={error} onRetry={fetchOrders} />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<Package className="h-10 w-10" />}
          title={t('emptyTitle')}
          description={t('emptyDescription')}
        />
      ) : (
        <ul className="space-y-3">
          {orders.map((order) => {
            const paid = order.payment_status === 'paid';
            const MethodIcon = order.delivery_method === 'delivery' ? Truck : Store;
            return (
              <li key={order.id} className="rounded-lg border bg-card p-3 shadow-card md:p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/admin/orders/${order.id}`}
                      aria-label={t('open', { number: order.order_number })}
                      className="inline-flex min-h-11 items-center text-base font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      {order.order_number}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      <span>{formatOrderDateIST(order.created_at, locale)}</span>
                      {' · '}
                      <span>{formatOrderTimeIST(order.created_at, locale)}</span>
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-base font-semibold">{formatPrice(order.total)}</p>
                    <p className="text-xs text-muted-foreground">{t('items', { count: order.item_count ?? 0 })}</p>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{getCustomerName(order)}</p>
                    {order.customer_email && (
                      <p className="truncate text-xs text-muted-foreground">{order.customer_email}</p>
                    )}
                  </div>
                  {order.customer_phone && (
                    <a
                      href={`tel:${order.customer_phone}`}
                      aria-label={t('call', { phone: order.customer_phone })}
                      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border px-3 text-sm font-medium"
                    >
                      <Phone className="h-4 w-4 text-primary" aria-hidden="true" />
                      <span>{order.customer_phone}</span>
                    </a>
                  )}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 font-medium">
                    <MethodIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    {order.delivery_method === 'delivery' ? t('delivery') : t('pickup')}
                  </span>
                  <span className="rounded-full bg-muted px-2 py-1 font-medium">
                    <PaymentMethodLabel method={order.payment_method} />
                  </span>
                  <span
                    className={
                      paid
                        ? 'rounded-full border border-success/25 bg-success-soft px-2 py-1 font-medium text-success'
                        : 'rounded-full border border-warning/25 bg-warning-soft px-2 py-1 font-medium text-warning'
                    }
                  >
                    {paid ? t('paid') : t('notPaid')}
                  </span>
                </div>

                <div className="mt-3 border-t pt-3">
                  <OrderStatusSelect
                    orderId={order.id}
                    currentStatus={order.status}
                    deliveryMethod={order.delivery_method}
                    paymentStatus={order.payment_status}
                    disabled={isLoading}
                    onStatusChange={(newStatus) => handleStatusChange(order.id, newStatus)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Pagination */}
      {!error && pagination && pagination.total_pages > 1 && (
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
              className="h-11"
              onClick={() => setCurrentPage((prev) => prev - 1)}
              disabled={currentPage === 1 || isLoading}
            >
              <ChevronLeft className="h-4 w-4" />
              {t('previous')}
            </Button>
            <span className="text-sm">{t('page', { page: pagination.page, pages: pagination.total_pages })}</span>
            <Button
              variant="outline"
              className="h-11"
              onClick={() => setCurrentPage((prev) => prev + 1)}
              disabled={currentPage === pagination.total_pages || isLoading}
            >
              {t('next')}
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
