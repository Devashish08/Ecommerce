'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { orderApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  ArrowLeft,
  Package,
  ChevronRight,
  ShoppingBag,
  Calendar,
  Store,
} from 'lucide-react';
import type { Order, OrderStatus } from '@/types';

const statusConfig: Record<
  OrderStatus,
  { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }
> = {
  pending: { label: 'Pending', variant: 'outline' },
  confirmed: { label: 'Confirmed', variant: 'secondary' },
  processing: { label: 'Processing', variant: 'secondary' },
  ready: { label: 'Ready', variant: 'default' },
  shipped: { label: 'Shipped', variant: 'default' },
  out_for_delivery: { label: 'Out for Delivery', variant: 'default' },
  delivered: { label: 'Delivered', variant: 'default' },
  cancelled: { label: 'Cancelled', variant: 'destructive' },
};

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadOrders() {
      setIsLoading(true);
      setError(null);

      try {
        const response = await orderApi.getOrders();

        if (response.success && response.data) {
          setOrders(response.data);
        } else {
          setError(response.error?.message || 'Failed to load orders');
        }
      } catch (err) {
        console.error('Failed to load orders:', err);
        setError('Something went wrong. Please try again.');
      } finally {
        setIsLoading(false);
      }
    }

    loadOrders();
  }, []);

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(price);
  };

  // Loading State
  if (isLoading) {
    return (
      <div className="space-y-6">
        <Link
          href="/account"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Account
        </Link>

        <div>
          <h1 className="text-2xl font-bold">Order History</h1>
          <p className="text-muted-foreground">
            View and track all your orders
          </p>
        </div>

        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-3 flex-1">
                    <Skeleton className="h-5 w-32" />
                    <Skeleton className="h-4 w-48" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                  <Skeleton className="h-6 w-20" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  // Error State
  if (error) {
    return (
      <div className="space-y-6">
        <Link
          href="/account"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Account
        </Link>

        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <div className="rounded-full bg-destructive/10 p-4 mb-4">
              <Package className="h-8 w-8 text-destructive" />
            </div>
            <h3 className="text-lg font-semibold mb-2">
              Unable to load orders
            </h3>
            <p className="text-muted-foreground mb-4">{error}</p>
            <Button onClick={() => window.location.reload()}>Try Again</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Empty State
  if (orders.length === 0) {
    return (
      <div className="space-y-6">
        <Link
          href="/account"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Account
        </Link>

        <div>
          <h1 className="text-2xl font-bold">Order History</h1>
          <p className="text-muted-foreground">
            View and track all your orders
          </p>
        </div>

        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <div className="rounded-full bg-muted p-4 mb-4">
              <ShoppingBag className="h-8 w-8 text-muted-foreground" />
            </div>
            <h3 className="text-lg font-semibold mb-2">No orders yet</h3>
            <p className="text-muted-foreground mb-4">
              When you place orders, they will appear here
            </p>
            <Button asChild>
              <Link href="/">Start Shopping</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Orders List
  return (
    <div className="space-y-6">
      <Link
        href="/account"
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Account
      </Link>

      <div>
        <h1 className="text-2xl font-bold">Order History</h1>
        <p className="text-muted-foreground">
          {orders.length} order{orders.length !== 1 ? 's' : ''} placed
        </p>
      </div>

      <div className="space-y-4">
        {orders.map((order) => {
          const statusInfo = statusConfig[order.status];
          const orderHref = order.shop?.slug
            ? `/${order.shop.slug}/orders/${order.id}`
            : `/account/orders/${order.id}`;
          return (
            <Link key={order.id} href={orderHref}>
              <Card className="transition-colors hover:bg-accent/50 cursor-pointer">
                <CardContent className="p-6">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    {/* Order Info */}
                    <div className="space-y-3 flex-1 min-w-0">
                      {/* Order Number & Status */}
                      <div className="flex items-center gap-3 flex-wrap">
                        <h3 className="font-semibold">
                          Order #{order.order_number}
                        </h3>
                        <Badge variant={statusInfo.variant}>
                          {statusInfo.label}
                        </Badge>
                      </div>

                      {/* Order Details */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
                        {/* Date */}
                        <div className="flex items-center gap-1.5">
                          <Calendar className="h-4 w-4" />
                          <span>{formatDate(order.created_at)}</span>
                        </div>

                        {order.shop && (
                          <div className="flex items-center gap-1.5">
                            <Store className="h-4 w-4" />
                            <span>{order.shop.name}</span>
                          </div>
                        )}

                        {/* Items count */}
                        <div className="flex items-center gap-1.5">
                          <Package className="h-4 w-4" />
                          <span>
                            {order.items?.length ?? 0} item
                            {(order.items?.length ?? 0) !== 1 ? 's' : ''}
                          </span>
                        </div>
                      </div>

                      {/* Item Preview */}
                      <div className="text-sm truncate">
                        {order.items
                          ?.slice(0, 2)
                          .map((item) => item.product_name)
                          .join(', ')}
                        {(order.items?.length ?? 0) > 2 &&
                          ` +${(order.items?.length ?? 0) - 2} more`}
                      </div>
                    </div>

                    {/* Price & Arrow */}
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="font-semibold text-lg">
                          {formatPrice(order.total)}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {order.payment_status === 'paid' ? 'Paid' : 'Unpaid'}
                        </p>
                      </div>
                      <ChevronRight className="h-5 w-5 text-muted-foreground hidden sm:block" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
