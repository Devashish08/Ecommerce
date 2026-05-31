'use client';

import { useState, useEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { orderApi } from '@/lib/api';
import { useAuthStore } from '@/store';
import { formatPrice, formatDate } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { EmptyState } from '@/components/common/EmptyState';
import {
  Package,
  ChevronRight,
  ShoppingBag,
  LogIn,
  Clock,
  CheckCircle,
  XCircle,
  Truck,
} from 'lucide-react';
import type { Order, OrderStatus } from '@/types';

interface OrdersPageProps {
  params: Promise<{ shop: string }>;
}

const statusConfig: Record<OrderStatus, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline'; icon: React.ReactNode }> = {
  pending: { label: 'Pending', variant: 'secondary', icon: <Clock className="h-3 w-3" /> },
  confirmed: { label: 'Confirmed', variant: 'default', icon: <CheckCircle className="h-3 w-3" /> },
  processing: { label: 'Processing', variant: 'default', icon: <Package className="h-3 w-3" /> },
  ready: { label: 'Ready', variant: 'default', icon: <Package className="h-3 w-3" /> },
  shipped: { label: 'Shipped', variant: 'default', icon: <Truck className="h-3 w-3" /> },
  out_for_delivery: { label: 'Out for Delivery', variant: 'default', icon: <Truck className="h-3 w-3" /> },
  delivered: { label: 'Delivered', variant: 'secondary', icon: <CheckCircle className="h-3 w-3" /> },
  cancelled: { label: 'Cancelled', variant: 'destructive', icon: <XCircle className="h-3 w-3" /> },
};

export default function OrdersPage({ params }: OrdersPageProps) {
  const { shop: shopSlug } = use(params);
  const router = useRouter();

  const { isAuthenticated, isLoading: authLoading } = useAuthStore();

  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchOrders = async () => {
      if (!isAuthenticated) {
        setIsLoading(false);
        return;
      }

      try {
        const response = await orderApi.getOrders();
        if (response.success && response.data) {
          // Filter orders for current shop if needed, or show all
          setOrders(response.data);
        } else {
          setError(response.error?.message || 'Failed to load orders');
        }
      } catch (err) {
        console.error('Error fetching orders:', err);
        setError('Failed to load orders');
      } finally {
        setIsLoading(false);
      }
    };

    if (!authLoading) {
      fetchOrders();
    }
  }, [isAuthenticated, authLoading]);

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
          title="Sign in to view your orders"
          description="Please sign in to your account to view your order history."
          action={{
            label: 'Sign In',
            onClick: () => router.push(`/auth/login?redirect=/${shopSlug}/orders`),
          }}
        />
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="container mx-auto px-4 py-8">
        <EmptyState
          icon={<XCircle className="h-12 w-12" />}
          title="Failed to load orders"
          description={error}
          action={{
            label: 'Try Again',
            onClick: () => window.location.reload(),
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
          title="No orders yet"
          description="You haven't placed any orders yet. Start shopping to see your orders here!"
          action={{
            label: 'Start Shopping',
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
          My Orders
        </h1>
        <p className="text-muted-foreground mt-1">
          {orders.length} {orders.length === 1 ? 'order' : 'orders'} found
        </p>
      </div>

      {/* Orders List */}
      <div className="space-y-4">
        {orders.map((order) => {
          const statusInfo = statusConfig[order.status];
          const firstItem = order.items?.[0];
          const remainingItems = (order.items?.length ?? 1) - 1;

          return (
            <Card key={order.id} className="overflow-hidden hover:shadow-md transition-shadow">
              <CardContent className="p-4 md:p-6">
                <div className="flex flex-col md:flex-row md:items-center gap-4">
                  {/* Order Image Preview */}
                  <div className="flex-shrink-0">
                    <div className="relative w-20 h-20 rounded-lg overflow-hidden bg-muted">
                      {firstItem ? (
                        <div className="w-full h-full flex items-center justify-center bg-muted">
                          <Package className="h-8 w-8 text-muted-foreground" />
                        </div>
                      ) : (
                        <Package className="h-8 w-8 text-muted-foreground absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
                      )}
                    </div>
                  </div>

                  {/* Order Details */}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <p className="font-semibold text-base">
                          Order #{order.order_number}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {formatDate(order.created_at)}
                        </p>
                      </div>
                      <Badge variant={statusInfo.variant} className="w-fit">
                        {statusInfo.icon}
                        {statusInfo.label}
                      </Badge>
                    </div>

                    {/* Order Items Summary */}
                    <div className="mt-2">
                      <p className="text-sm text-muted-foreground line-clamp-1">
                        {firstItem?.product_name}
                        {remainingItems > 0 && ` and ${remainingItems} more ${remainingItems === 1 ? 'item' : 'items'}`}
                      </p>
                    </div>

                    {/* Order Total and Actions */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-4">
                      <div>
                        <span className="text-sm text-muted-foreground">Total: </span>
                        <span className="font-semibold">{formatPrice(order.total)}</span>
                      </div>
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/${shopSlug}/orders/${order.id}`}>
                          View Details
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
            Continue Shopping
          </Link>
        </Button>
      </div>
    </div>
  );
}
