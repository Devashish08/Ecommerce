'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Clock,
  IndianRupee,
  Package,
  ShieldAlert,
  ShoppingCart,
  Users,
} from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { adminApi } from '@/lib/api';
import { ShareShopCard } from '@/components/admin/ShareShopCard';
import { StatsCard } from '@/components/admin/StatsCard';
import { OrderStatusBadge } from '@/components/order/OrderStatusBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatPrice } from '@/lib/utils';
import { useAuthStore } from '@/store';
import type { DashboardStats } from '@/types';

export default function AdminDashboardPage() {
  const t = useTranslations('AdminDashboard');
  const shop = useAuthStore((state) => state.adminShops[0]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboard = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const response = await adminApi.getDashboard();
      if (response.success && response.data) {
        setStats(response.data);
      } else {
        setError(response.error?.message || t('loadFailed'));
      }
    } catch (err) {
      setError(t('loadError'));
      console.error('Dashboard fetch error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  if (isLoading) {
    return <DashboardSkeleton />;
  }

  if (error || !stats) {
    return (
      <div className="flex min-h-[400px] flex-col items-center justify-center space-y-4 text-center">
        <AlertTriangle className="h-12 w-12 text-destructive" aria-hidden="true" />
        <h2 className="text-xl font-semibold">{t('errorTitle')}</h2>
        <p className="text-muted-foreground">{error || t('loadFailed')}</p>
        <Button className="h-11" onClick={fetchDashboard}>{t('retry')}</Button>
      </div>
    );
  }

  const pending = stats.pending_orders ?? 0;
  const lowStock = stats.low_stock_count ?? 0;
  const recentOrders = (stats.recent_orders ?? []).slice(0, 5);
  const lowStockProducts = (stats.low_stock_products ?? []).slice(0, 5);
  const health = stats.operational;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight md:text-2xl">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
      </div>

      {/* The one thing a shop must not miss comes first. */}
      {pending > 0 && (
        <Link
          href="/admin/orders"
          className="flex items-center justify-between gap-3 rounded-lg border border-warning/30 bg-warning-soft p-4"
        >
          <div className="min-w-0">
            <p className="text-base font-semibold text-warning">{t('waiting', { count: pending })}</p>
            <p className="text-sm text-foreground">{t('waitingHint')}</p>
          </div>
          <span className="inline-flex h-11 shrink-0 items-center gap-1 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">
            {t('openOrders')}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </span>
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatsCard title={t('ordersToday')} value={stats.orders_today ?? 0} icon={ShoppingCart} />
        <StatsCard title={t('revenueToday')} value={formatPrice(stats.revenue_today ?? 0)} icon={IndianRupee} />
        <StatsCard title={t('pendingOrders')} value={pending} icon={Clock} tone={pending > 0 ? 'attention' : 'neutral'} />
        <StatsCard title={t('lowStock')} value={lowStock} icon={AlertTriangle} tone={lowStock > 0 ? 'attention' : 'neutral'} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-lg border bg-card shadow-card">
          <div className="flex items-center justify-between gap-2 px-4 pt-3">
            <h2 className="text-base font-semibold">{t('recentTitle')}</h2>
            <Link href="/admin/orders" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary">
              {t('viewAll')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          {recentOrders.length > 0 ? (
            <ul className="divide-y">
              {recentOrders.map((order) => (
                <li key={order.id}>
                  <Link href={`/admin/orders/${order.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/60">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{order.customer_name || order.guest_name || t('customer')}</p>
                      <p className="text-xs text-muted-foreground">
                        <span>{order.order_number}</span>
                        {order.customer_phone && <span>{' · '}</span>}
                        {order.customer_phone && <span>{order.customer_phone}</span>}
                      </p>
                      {order.customer_email && (
                        <p className="truncate text-xs text-muted-foreground">{order.customer_email}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="font-semibold">{formatPrice(order.total)}</span>
                      <OrderStatusBadge status={order.status} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
              <ShoppingCart className="h-10 w-10 text-muted-foreground/50" aria-hidden="true" />
              <p className="mt-2 text-sm text-muted-foreground">{t('recentEmpty')}</p>
            </div>
          )}
        </section>

        <section className="rounded-lg border bg-card shadow-card">
          <div className="flex items-center justify-between gap-2 px-4 pt-3">
            <div>
              <h2 className="text-base font-semibold">{t('lowStockTitle')}</h2>
              <p className="text-xs text-muted-foreground">{t('lowStockHint')}</p>
            </div>
            <Link href="/admin/products?stock=low" className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-medium text-primary">
              {t('viewAll')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          {lowStockProducts.length > 0 ? (
            <ul className="divide-y">
              {lowStockProducts.map((product) => (
                <li key={product.id}>
                  <Link href={`/admin/products/${product.id}/edit`} className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 hover:bg-muted/60">
                    <span className="min-w-0 truncate font-medium">{product.name}</span>
                    <span
                      className={
                        product.stock === 0
                          ? 'shrink-0 rounded-full border border-destructive/25 bg-destructive-soft px-2 py-0.5 text-xs font-medium text-destructive'
                          : 'shrink-0 rounded-full border border-warning/25 bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning'
                      }
                    >
                      {product.stock === 0 ? t('soldOut') : t('left', { count: product.stock })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
              <Package className="h-10 w-10 text-muted-foreground/50" aria-hidden="true" />
              <p className="mt-2 text-sm text-muted-foreground">{t('lowStockEmpty')}</p>
            </div>
          )}
        </section>
      </div>

      <section className="rounded-lg border bg-card p-4 shadow-card">
        <h2 className="text-base font-semibold">{t('period')}</h2>
        <dl className="mt-2 divide-y text-sm">
          {([
            ['week', stats.orders_this_week, stats.revenue_this_week],
            ['month', stats.orders_this_month, stats.revenue_this_month],
          ] as const).map(([key, orders, revenue]) => (
            <div key={key} className="flex items-center justify-between gap-3 py-2">
              <dt className="text-muted-foreground">{t(key)}</dt>
              <dd className="text-right">
                <span className="font-semibold">{formatPrice(revenue ?? 0)}</span>
                <span className="block text-xs text-muted-foreground">{t('ordersCount', { count: orders ?? 0 })}</span>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid grid-cols-2 gap-3">
        <StatsCard title={t('totalProducts')} value={stats.total_products ?? '-'} icon={Package} />
        <StatsCard title={t('totalCustomers')} value={stats.total_customers ?? '-'} icon={Users} />
      </div>

      {shop && <ShareShopCard shopName={shop.name} shopSlug={shop.slug} />}

      {/* Numbers about the service itself; a shop needs them only when something looks wrong. */}
      {health && (
        <details className="rounded-lg border bg-card p-4 shadow-card">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
            <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            {t('health')}
          </summary>
          <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-5">
            <StatsCard title={t('availability')} value={`${health.availability_percent ?? 100}%`} icon={Activity}
              tone={(health.server_error_requests ?? 0) > 0 ? 'attention' : 'neutral'} />
            <StatsCard title={t('errorRate')} value={`${health.error_rate_percent ?? 0}%`} icon={ShieldAlert}
              tone={(health.error_requests ?? 0) > 0 ? 'attention' : 'neutral'} />
            <StatsCard title={t('orderFailures')} value={health.order_creation_failures ?? 0} icon={AlertTriangle}
              tone={(health.order_creation_failures ?? 0) > 0 ? 'attention' : 'neutral'} />
            <StatsCard title={t('adminFailures')} value={health.admin_order_update_failures ?? 0} icon={AlertTriangle}
              tone={(health.admin_order_update_failures ?? 0) > 0 ? 'attention' : 'neutral'} />
            <StatsCard title={t('frontendErrors')} value={health.frontend_error_reports ?? 0} icon={ShieldAlert}
              tone={(health.frontend_error_reports ?? 0) > 0 ? 'attention' : 'neutral'} />
          </div>
        </details>
      )}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5">
      <div>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="mt-2 h-4 w-64" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-20 w-full rounded-lg" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <Skeleton key={i} className="h-56 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}
