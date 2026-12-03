'use client';

import { useState, useEffect, use, useCallback } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { orderApi } from '@/lib/api';
import { useAuthStore } from '@/store';
import { formatPrice, formatDate } from '@/lib/utils';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { OrderStatusBadge } from '@/components/order/OrderStatusBadge';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { EmptyState } from '@/components/common/EmptyState';
import {
  Package,
  ChevronRight,
  ShoppingBag,
  LogIn,
  XCircle,
} from 'lucide-react';
import type { Order } from '@/types';

interface OrdersPageProps {
  params: Promise<{ shop: string }>;
}

export default function OrdersPage({ params }: OrdersPageProps) {
  const t = useTranslations('Orders');
  const locale = useLocale();
  const { shop: shopSlug } = use(params);
  const router = useRouter();

  const { isAuthenticated, isLoading: authLoading } = useAuthStore();

  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  // An empty string is a failure without a server message; the screen then words it in the customer's language.
  const [error, setError] = useState<string | null>(null);

  const fetchOrders = useCallback(async () => {
    if (!isAuthenticated) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await orderApi.getOrders();
      if (response.success && response.data) {
        // Filter orders for current shop if needed, or show all
        setOrders(response.data);
      } else {
        setError(response.error?.message || '');
      }
    } catch (err) {
      console.error('Error fetching orders:', err);
      setError('');
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!authLoading) {
      fetchOrders();
    }
  }, [authLoading, fetchOrders]);

  // Loading state
  if (authLoading || isLoading) {
    return <PageLoader />;
  }

  // Not authenticated
  if (!isAuthenticated) {
    return (
      <div className="container mx-auto px-4 py-8">
        <EmptyState
          icon={<LogIn className="h-12 w-12" />}
          title={t('signInTitle')}
          description={t('signInDescription')}
          action={{
            label: t('signIn'),
            onClick: () => router.push(`/auth/login?redirect=/${shopSlug}/orders`),
          }}
        />
      </div>
    );
  }

  // Error state
  if (error !== null) {
    return (
      <div className="container mx-auto px-4 py-8">
        <EmptyState
          icon={<XCircle className="h-12 w-12" />}
          title={t('loadFailed')}
          description={error || t('loadFailed')}
          action={{
            label: t('retry'),
            onClick: fetchOrders,
          }}
        />
      </div>
    );
  }

  // Empty orders
  if (orders.length === 0) {
    return (
      <div className="container mx-auto px-4 py-8">
        <EmptyState
          icon={<ShoppingBag className="h-12 w-12" />}
          title={t('emptyTitle')}
          description={t('emptyDescription')}
          action={{
            label: t('startShopping'),
            onClick: () => router.push(`/${shopSlug}`),
          }}
        />
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Page Header */}
      <div className="mb-8">
        <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-3">
          <Package className="h-7 w-7" />
          {t('title')}
        </h1>
        <p className="text-muted-foreground mt-1">
          {t('found', { count: orders.length })}
        </p>
      </div>

      {/* Orders List */}
      <div className="space-y-4">
        {orders.map((order) => {
          return (
            <Card key={order.id} className="overflow-hidden hover:shadow-md transition-shadow">
              <CardContent className="p-4 md:p-6">
                <div className="flex flex-col md:flex-row md:items-center gap-4">
                  {/* Order Image Preview */}
                  <div className="flex-shrink-0">
                    <div className="relative w-20 h-20 rounded-lg overflow-hidden bg-muted">
                      <Package className="h-8 w-8 text-muted-foreground absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  {/* Order Details */}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <p className="font-semibold text-base">
                          {t('orderNumber', { number: order.order_number })}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {formatDate(order.created_at, locale)}
                        </p>
                      </div>
                      <OrderStatusBadge status={order.status} showIcon className="w-fit" />
                    </div>

                    {/* Order Items Summary */}
                    <div className="mt-2">
                      <p className="text-sm text-muted-foreground line-clamp-1">
                        {t('items', { count: order.item_count ?? 0 })}
                      </p>
                    </div>

                    {/* Order Total and Actions */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-4">
                      <div>
                        <span className="text-sm text-muted-foreground">{t('total')}{' '}</span>
                        <span className="font-semibold">{formatPrice(order.total)}</span>
                      </div>
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/${shopSlug}/orders/${order.id}`}>
                          {t('viewDetails')}
                          <ChevronRight className="h-4 w-4 ml-1" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Continue Shopping Button */}
      <div className="mt-8 text-center">
        <Button variant="outline" asChild>
          <Link href={`/${shopSlug}`}>
            <ShoppingBag className="h-4 w-4 mr-2" />
            {t('continueShopping')}
          </Link>
        </Button>
      </div>
    </div>
  );
}
