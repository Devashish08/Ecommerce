'use client';

import { useCallback, useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import {
  ShoppingCart,
  DollarSign,
  Package,
  Users,
  Clock,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  Activity,
  ShieldAlert,
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import { StatsCard } from '@/components/admin/StatsCard';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatPrice } from '@/lib/utils';
import type { DashboardStats } from '@/types';

const orderStatusColors: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  pending: 'secondary',
  confirmed: 'default',
  processing: 'default',
  ready: 'default',
  shipped: 'default',
  out_for_delivery: 'default',
  delivered: 'default',
  cancelled: 'destructive',
};

export default function AdminDashboardPage() {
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
        setError(response.error?.message || 'Failed to load dashboard data');
      }
    } catch (err) {
      setError('An error occurred while loading the dashboard');
      console.error('Dashboard fetch error:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  if (isLoading) {
    return <DashboardSkeleton />;
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4">
        <AlertTriangle className="h-12 w-12 text-destructive" />
        <h2 className="text-xl font-semibold">Error Loading Dashboard</h2>
        <p className="text-muted-foreground">{error}</p>
        <Button onClick={fetchDashboard}>Try Again</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground">
          Overview of your store performance
        </p>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatsCard
          title="Orders Today"
          value={stats?.orders_today ?? 0}
          icon={ShoppingCart}
          trend={stats?.orders_today && stats.orders_today > 0 ? 'up' : 'neutral'}
        />
        <StatsCard
          title="Revenue Today"
          value={formatPrice(stats?.revenue_today ?? 0)}
          icon={DollarSign}
          trend={stats?.revenue_today && stats.revenue_today > 0 ? 'up' : 'neutral'}
        />
        <StatsCard
          title="Pending Orders"
          value={stats?.pending_orders ?? 0}
          icon={Clock}
          trend={stats?.pending_orders && stats.pending_orders > 0 ? 'down' : 'neutral'}
        />
        <StatsCard
          title="Low Stock Items"
          value={stats?.low_stock_count ?? 0}
          icon={AlertTriangle}
          trend={stats?.low_stock_count && stats.low_stock_count > 0 ? 'down' : 'neutral'}
        />
      </div>

      {/* Extended Stats Row */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatsCard
          title="Orders This Week"
          value={stats?.orders_this_week ?? '-'}
          icon={ShoppingCart}
          trend="neutral"
        />
        <StatsCard
          title="Orders This Month"
          value={stats?.orders_this_month ?? '-'}
          icon={ShoppingCart}
          trend="neutral"
        />
        <StatsCard
          title="Total Products"
          value={stats?.total_products ?? '-'}
          icon={Package}
          trend="neutral"
        />
        <StatsCard
          title="Total Customers"
          value={stats?.total_customers ?? '-'}
          icon={Users}
          trend="neutral"
        />
      </div>

      {/* Operational Health */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <StatsCard
          title="API Availability"
          value={`${stats?.operational?.availability_percent ?? 100}%`}
          icon={Activity}
          trend={(stats?.operational?.server_error_requests ?? 0) > 0 ? 'down' : 'neutral'}
        />
        <StatsCard
          title="Error Rate"
          value={`${stats?.operational?.error_rate_percent ?? 0}%`}
          icon={ShieldAlert}
          trend={(stats?.operational?.error_requests ?? 0) > 0 ? 'down' : 'neutral'}
        />
        <StatsCard
          title="Order Failures"
          value={stats?.operational?.order_creation_failures ?? 0}
          icon={AlertTriangle}
          trend={(stats?.operational?.order_creation_failures ?? 0) > 0 ? 'down' : 'neutral'}
        />
        <StatsCard
          title="Admin Update Failures"
          value={stats?.operational?.admin_order_update_failures ?? 0}
          icon={AlertTriangle}
          trend={(stats?.operational?.admin_order_update_failures ?? 0) > 0 ? 'down' : 'neutral'}
        />
        <StatsCard
          title="Frontend Errors"
          value={stats?.operational?.frontend_error_reports ?? 0}
          icon={ShieldAlert}
          trend={(stats?.operational?.frontend_error_reports ?? 0) > 0 ? 'down' : 'neutral'}
        />
      </div>

      {/* Revenue Stats */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle className="text-base font-medium">Revenue This Week</CardTitle>
              <CardDescription>Weekly revenue performance</CardDescription>
            </div>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatPrice(stats?.revenue_this_week ?? 0)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle className="text-base font-medium">Revenue This Month</CardTitle>
              <CardDescription>Monthly revenue performance</CardDescription>
            </div>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatPrice(stats?.revenue_this_month ?? 0)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Orders & Low Stock */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Recent Orders */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Orders</CardTitle>
              <CardDescription>Latest 5 orders from your store</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/admin/orders">
                View All
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {stats?.recent_orders && stats.recent_orders.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order #</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stats.recent_orders.slice(0, 5).map((order) => (
                    <TableRow key={order.id}>
                      <TableCell className="font-medium">
                        <Link
                          href={`/admin/orders/${order.id}`}
                          className="hover:underline"
                        >
                          {order.order_number}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <span className="font-medium">{order.customer_name || order.guest_name || 'Customer'}</span>
                        {order.customer_phone && (
                          <span className="block text-xs text-muted-foreground">{order.customer_phone}</span>
                        )}
                        {order.customer_email && (
                          <span className="block text-xs text-muted-foreground">{order.customer_email}</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={orderStatusColors[order.status] || 'secondary'}>
                          {order.status.replace(/_/g, ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {formatPrice(order.total)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <ShoppingCart className="h-12 w-12 text-muted-foreground/50" />
                <p className="mt-2 text-sm text-muted-foreground">
                  No recent orders
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Low Stock Alerts */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Low Stock Alerts</CardTitle>
              <CardDescription>Products that need restocking</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/admin/products?stock=low">
                View All
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {stats?.low_stock_products && stats.low_stock_products.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Stock</TableHead>
                    <TableHead className="text-right">Threshold</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stats.low_stock_products.slice(0, 5).map((product) => (
                    <TableRow key={product.id}>
                      <TableCell className="font-medium">
                        <Link
                          href={`/admin/products/${product.id}/edit`}
                          className="hover:underline"
                        >
                          {product.name}
                        </Link>
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge variant={product.stock === 0 ? 'destructive' : 'secondary'}>
                          {product.stock}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        {product.low_stock_threshold}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <Package className="h-12 w-12 text-muted-foreground/50" />
                <p className="mt-2 text-sm text-muted-foreground">
                  All products are well stocked
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-64 mt-2" />
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-8 w-16" />
                </div>
                <Skeleton className="h-12 w-12 rounded-full" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-8 w-16" />
                </div>
                <Skeleton className="h-12 w-12 rounded-full" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <Card key={i}>
            <CardHeader>
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-48" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-8 w-24" />
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <Card key={i}>
            <CardHeader>
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-48" />
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {Array.from({ length: 5 }).map((_, j) => (
                  <div key={j} className="flex items-center justify-between">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-4 w-16" />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
