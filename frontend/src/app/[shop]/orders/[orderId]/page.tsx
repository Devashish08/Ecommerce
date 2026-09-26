'use client';

import { useState, useEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { orderApi } from '@/lib/api';
import { useAuthStore } from '@/store';
import { formatPrice, formatDateTime, getOrderStatusSteps } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { EmptyState } from '@/components/common/EmptyState';
import {
  CheckCircle,
  Package,
  Truck,
  MapPin,
  Phone,
  Calendar,
  CreditCard,
  ShoppingBag,
  ArrowLeft,
  XCircle,
  Clock,
  Store,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import type { Order, OrderStatus } from '@/types';

interface OrderConfirmationPageProps {
  params: Promise<{ shop: string; orderId: string }>;
}

const statusConfig: Record<OrderStatus, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline'; color: string }> = {
  pending: { label: 'Pending', variant: 'secondary', color: 'text-yellow-600' },
  confirmed: { label: 'Confirmed', variant: 'default', color: 'text-blue-600' },
  processing: { label: 'Processing', variant: 'default', color: 'text-blue-600' },
  ready: { label: 'Ready for Pickup', variant: 'default', color: 'text-green-600' },
  shipped: { label: 'Shipped', variant: 'default', color: 'text-blue-600' },
  out_for_delivery: { label: 'Out for Delivery', variant: 'default', color: 'text-blue-600' },
  delivered: { label: 'Delivered', variant: 'secondary', color: 'text-green-600' },
  cancelled: { label: 'Cancelled', variant: 'destructive', color: 'text-red-600' },
};

const statusHeadings: Record<OrderStatus, string> = {
  pending: 'Order Placed',
  confirmed: 'Order Confirmed',
  processing: 'Order Being Prepared',
  ready: 'Ready for Pickup',
  shipped: 'Order Shipped',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Order Delivered',
  cancelled: 'Order Cancelled',
};

export default function OrderConfirmationPage({ params }: OrderConfirmationPageProps) {
  const { shop: shopSlug, orderId } = use(params);
  const router = useRouter();

  const { isLoading: authLoading } = useAuthStore();

  const [order, setOrder] = useState<Order | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCancelling, setIsCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchOrder = async () => {
      try {
        const response = await orderApi.getOrder(orderId);
        if (response.success && response.data) {
          setOrder(response.data);
        } else {
          setError(response.error?.message || 'Order not found');
        }
      } catch (err) {
        console.error('Error fetching order:', err);
        setError('Failed to load order details');
      } finally {
        setIsLoading(false);
      }
    };

    if (!authLoading) {
      fetchOrder();
    }
  }, [orderId, authLoading]);

  const handleCancelOrder = async () => {
    if (!order) return;

    const confirmed = window.confirm('Are you sure you want to cancel this order?');
    if (!confirmed) return;

    setIsCancelling(true);
    try {
      const response = await orderApi.cancelOrder(order.id);
      if (response.success && response.data) {
        const updatedOrder = response.data;
        setOrder((currentOrder) => currentOrder
          ? { ...currentOrder, ...updatedOrder, status: updatedOrder.status }
          : updatedOrder
        );
        toast.success('Order cancelled successfully');
      } else {
        toast.error(response.error?.message || 'Failed to cancel order');
      }
    } catch (err) {
      console.error('Error cancelling order:', err);
      toast.error('Failed to cancel order');
    } finally {
      setIsCancelling(false);
    }
  };

  // Loading state
  if (authLoading || isLoading) {
    return <PageLoader />;
  }

  // Error state / Order not found
  if (error || !order) {
    return (
      <div className="container mx-auto px-4 py-8">
        <EmptyState
          icon={<AlertCircle className="h-12 w-12" />}
          title="Order not found"
          description={error || 'The order you are looking for does not exist or you do not have permission to view it.'}
          action={{
            label: 'View All Orders',
            onClick: () => router.push(`/${shopSlug}/orders`),
          }}
        />
      </div>
    );
  }

  const statusInfo = statusConfig[order.status];
  const isPickup = order.delivery_method === 'pickup';
  const statusSteps = getOrderStatusSteps(order.status, order.delivery_method);
  const canCancel = order.status === 'pending';

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Back Button */}
      <Button
        variant="ghost"
        className="mb-6"
        onClick={() => router.push(`/${shopSlug}/orders`)}
      >
        <ArrowLeft className="h-4 w-4 mr-2" />
        Back to Orders
      </Button>

      {/* Success Header */}
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-green-100 dark:bg-green-900/30 mb-4">
          <CheckCircle className="h-8 w-8 text-green-600" />
        </div>
        <h1 className="text-2xl md:text-3xl font-bold">
          {statusHeadings[order.status]}
        </h1>
        <p className="text-muted-foreground mt-2">
          Order #{order.order_number}
        </p>
        <Badge variant={statusInfo.variant} className="mt-3">
          {statusInfo.label}
        </Badge>
      </div>

      <div className="grid lg:grid-cols-3 gap-8">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-6">
          {/* Track Order Section - Status Timeline */}
          {order.status !== 'cancelled' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Truck className="h-5 w-5" />
                  Track Order
                </CardTitle>
                <CardDescription>
                  Current order status. Refresh this page for updates.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="relative">
                  {/* Timeline */}
                  <div className="space-y-4">
                    {statusSteps.map((step, index) => {
                      const isCompleted = step.completed;
                      const isCurrent = step.current;
                      const isLast = index === statusSteps.length - 1;

                      return (
                        <div key={step.key} className="flex gap-4">
                          {/* Timeline indicator */}
                          <div className="flex flex-col items-center">
                            <div
                              className={`w-8 h-8 rounded-full flex items-center justify-center border-2 ${
                                isCompleted
                                  ? 'bg-green-600 border-green-600 text-white'
                                  : isCurrent
                                  ? 'bg-primary border-primary text-primary-foreground'
                                  : 'bg-muted border-muted-foreground/30 text-muted-foreground'
                              }`}
                            >
                              {isCompleted ? (
                                <CheckCircle className="h-4 w-4" />
                              ) : isCurrent ? (
                                <Clock className="h-4 w-4" />
                              ) : (
                                <span className="text-xs">{index + 1}</span>
                              )}
                            </div>
                            {!isLast && (
                              <div
                                className={`w-0.5 h-8 ${
                                  isCompleted ? 'bg-green-600' : 'bg-muted-foreground/30'
                                }`}
                              />
                            )}
                          </div>

                          {/* Step content */}
                          <div className="flex-1 pb-4">
                            <p
                              className={`font-medium ${
                                isCompleted || isCurrent
                                  ? 'text-foreground'
                                  : 'text-muted-foreground'
                              }`}
                            >
                              {step.label}
                            </p>
                            {isCurrent && (
                              <p className="text-sm text-muted-foreground mt-1">
                                Current status
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Order Items */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Package className="h-5 w-5" />
                Order Items
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {order.items?.map((item) => (
                  <div key={item.id} className="flex gap-4 py-3 border-b last:border-0">
                    {/* Product Image Placeholder */}
                    <div className="w-16 h-16 rounded-lg overflow-hidden bg-muted flex-shrink-0 flex items-center justify-center">
                      <Package className="h-6 w-6 text-muted-foreground" />
                    </div>

                    {/* Product Details */}
                    <div className="flex-1 min-w-0">
                      <p className="font-medium line-clamp-2">{item.product_name}</p>
                      <div className="mt-2 flex items-center justify-between">
                        <span className="text-sm text-muted-foreground">
                          Qty: {item.quantity} x {formatPrice(item.price)}
                        </span>
                        <span className="font-medium">{formatPrice(item.total)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Shipping Address (for delivery orders) */}
          {!isPickup && order.shipping_address && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="h-5 w-5" />
                  Shipping Address
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  <p className="font-medium">{order.shipping_address.name}</p>
                  <p className="text-muted-foreground">
                    {order.shipping_address.address_line1}
                    {order.shipping_address.address_line2 && (
                      <>, {order.shipping_address.address_line2}</>
                    )}
                  </p>
                  <p className="text-muted-foreground">
                    {order.shipping_address.city}, {order.shipping_address.state} - {order.shipping_address.pincode}
                  </p>
                  <div className="flex items-center gap-2 text-muted-foreground mt-3">
                    <Phone className="h-4 w-4" />
                    <span>{order.shipping_address.phone}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Pickup Info (for pickup orders) */}
          {isPickup && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Store className="h-5 w-5" />
                  Store Pickup
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-muted-foreground">
                  Check the order status above. Collect your order when it is marked Ready for Pickup. Contact the shop if you need help.
                </p>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Order Summary Sidebar */}
        <div className="lg:col-span-1">
          <Card className="sticky top-4">
            <CardHeader>
              <CardTitle>Order Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Order Date */}
              <div className="flex items-center gap-3 text-sm">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-muted-foreground">Order Date</p>
                  <p className="font-medium">{formatDateTime(order.created_at)}</p>
                </div>
              </div>

              {/* Payment Method */}
              <div className="flex items-center gap-3 text-sm">
                <CreditCard className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-muted-foreground">Payment Method</p>
                  <p className="font-medium">
                    {order.payment_method === 'cod' ? 'Cash on Delivery' : 'Pay at Store'}
                  </p>
                </div>
              </div>

              {/* Delivery Method */}
              <div className="flex items-center gap-3 text-sm">
                {isPickup ? (
                  <Store className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <Truck className="h-4 w-4 text-muted-foreground" />
                )}
                <div>
                  <p className="text-muted-foreground">Delivery Method</p>
                  <p className="font-medium">
                    {isPickup ? 'Store Pickup' : 'Home Delivery'}
                  </p>
                </div>
              </div>

              <Separator />

              {/* Order Totals */}
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>{formatPrice(order.subtotal)}</span>
                </div>
                {order.discount > 0 && (
                  <div className="flex justify-between text-sm text-green-600">
                    <span>Discount</span>
                    <span>-{formatPrice(order.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Delivery Charge</span>
                  <span>
                    {order.delivery_charge === 0 ? 'Free' : formatPrice(order.delivery_charge)}
                  </span>
                </div>
                <Separator />
                <div className="flex justify-between font-semibold text-lg">
                  <span>Total</span>
                  <span>{formatPrice(order.total)}</span>
                </div>
              </div>

              {/* Payment Status */}
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Payment Status</span>
                <Badge variant={order.payment_status === 'paid' ? 'default' : 'secondary'}>
                  {order.payment_status === 'paid' ? 'Paid' : 'Pending'}
                </Badge>
              </div>

              {/* Order Notes */}
              {order.notes && (
                <>
                  <Separator />
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">Order Notes</p>
                    <p className="text-sm">{order.notes}</p>
                  </div>
                </>
              )}
            </CardContent>
            <CardFooter className="flex-col gap-3">
              {/* Continue Shopping Button */}
              <Button asChild className="w-full">
                <Link href={`/${shopSlug}`}>
                  <ShoppingBag className="h-4 w-4 mr-2" />
                  Continue Shopping
                </Link>
              </Button>

              {/* Cancel Order Button (only for pending orders) */}
              {canCancel && (
                <Button
                  variant="outline"
                  className="w-full text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={handleCancelOrder}
                  disabled={isCancelling}
                >
                  {isCancelling ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Cancelling...
                    </>
                  ) : (
                    <>
                      <XCircle className="h-4 w-4 mr-2" />
                      Cancel Order
                    </>
                  )}
                </Button>
              )}
            </CardFooter>
          </Card>
        </div>
      </div>
    </div>
  );
}
