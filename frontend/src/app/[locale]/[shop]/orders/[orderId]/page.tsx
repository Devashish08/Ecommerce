'use client';

import { useState, useEffect, useRef, use } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { orderApi } from '@/lib/api';
import { useAuthStore } from '@/store';
import { formatPrice, formatDateTime } from '@/lib/utils';
import { getOrderStatusSteps, isEndedOrderStatus } from '@/lib/orderStatus';
import { OrderStatusBadge } from '@/components/order/OrderStatusBadge';
import { CancelReason } from '@/components/order/CancelReason';
import { PaymentMethodLabel } from '@/components/order/PaymentMethodLabel';
import { TellShopCard } from '@/components/order/TellShopCard';
import { UpiPayCard } from '@/components/order/UpiPayCard';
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
import type { Order } from '@/types';

interface OrderConfirmationPageProps {
  params: Promise<{ shop: string; orderId: string }>;
}

const ORDER_REFRESH_MS = 30_000;

export default function OrderConfirmationPage({ params }: OrderConfirmationPageProps) {
  const { shop: shopSlug, orderId } = use(params);
  const t = useTranslations('Orders.detail');
  const locale = useLocale();
  const tStatus = useTranslations('OrderStatus');
  const router = useRouter();

  const { isLoading: authLoading } = useAuthStore();

  const [order, setOrder] = useState<Order | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCancelling, setIsCancelling] = useState(false);
  // A failure without a server message keeps its reason; the screen then words it in the customer's language.
  const [error, setError] = useState<{ message: string; reason: 'missing' | 'failed' } | null>(null);

  useEffect(() => {
    const fetchOrder = async () => {
      try {
        const response = await orderApi.getOrder(orderId);
        if (response.success && response.data) {
          setOrder(response.data);
        } else {
          setError({ message: response.error?.message || '', reason: 'missing' });
        }
      } catch (err) {
        console.error('Error fetching order:', err);
        setError({ message: '', reason: 'failed' });
      } finally {
        setIsLoading(false);
      }
    };

    if (!authLoading) {
      fetchOrder();
    }
  }, [orderId, authLoading]);

  // While the order can still change, read it again from time to time, so that the
  // customer sees a new status without a reload. A hidden tab does not ask.
  const hasOrder = order !== null;
  const orderEnded = order ? isEndedOrderStatus(order.status) : false;
  // Counts the changes this page made itself; an answer that was asked for before such a change is old.
  const ownChanges = useRef(0);
  useEffect(() => {
    if (!hasOrder || orderEnded) return;
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return;
      const changesAtStart = ownChanges.current;
      try {
        const response = await orderApi.getOrder(orderId);
        if (response.success && response.data && changesAtStart === ownChanges.current) setOrder(response.data);
      } catch {
        // The order on the screen stays; the next read tries again.
      }
    };
    const timer = window.setInterval(() => void refresh(), ORDER_REFRESH_MS);
    const onVisible = () => void refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [orderId, hasOrder, orderEnded]);

  const handleCancelOrder = async () => {
    if (!order) return;

    const confirmed = window.confirm(t('confirmCancel'));
    if (!confirmed) return;

    setIsCancelling(true);
    try {
      const response = await orderApi.cancelOrder(order.id);
      if (response.success && response.data) {
        ownChanges.current += 1;
        const updatedOrder = response.data;
        setOrder((currentOrder) => currentOrder
          ? { ...currentOrder, ...updatedOrder, status: updatedOrder.status }
          : updatedOrder
        );
        toast.success(t('cancelled'));
      } else {
        toast.error(response.error?.message || t('cancelFailed'));
      }
    } catch (err) {
      console.error('Error cancelling order:', err);
      toast.error(t('cancelFailed'));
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
          title={t('notFoundTitle')}
          description={error ? error.message || t(error.reason === 'failed' ? 'loadFailed' : 'notFoundTitle') : t('notFoundMessage')}
          action={{
            label: t('viewAll'),
            onClick: () => router.push(`/${shopSlug}/orders`),
          }}
        />
      </div>
    );
  }

  const isPickup = order.delivery_method === 'pickup';
  const statusSteps = getOrderStatusSteps(order.status, order.delivery_method);
  const canCancel = order.status === 'pending';
  // Paying is still to do for an order on UPI that is neither paid nor ended.
  const awaitsUpiPayment = order.payment_method === 'upi' && order.payment_status === 'pending'
    && order.status !== 'cancelled' && order.status !== 'not_collected';

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Back Button */}
      <Button
        variant="ghost"
        className="mb-6"
        onClick={() => router.push(`/${shopSlug}/orders`)}
      >
        <ArrowLeft className="h-4 w-4 mr-2" />
        {t('back')}
      </Button>

      {/* Success Header */}
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-green-100 dark:bg-green-900/30 mb-4">
          <CheckCircle className="h-8 w-8 text-green-600" />
        </div>
        <h1 className="text-2xl md:text-3xl font-bold">
          {tStatus(`heading.${order.status}`)}
        </h1>
        <p className="text-muted-foreground mt-2">
          {t('orderNumber', { number: order.order_number })}
        </p>
        <OrderStatusBadge status={order.status} className="mt-3" />
        {order.status === 'cancelled' && <CancelReason reason={order.cancel_reason} audience="customer" className="mt-2" />}
      </div>

      <div className="grid lg:grid-cols-3 gap-8">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-6">
          {/* Track Order Section - Status Timeline */}
          {awaitsUpiPayment && <UpiPayCard order={order} />}
          {order.status === 'pending' && <TellShopCard order={order} />}

          {order.status !== 'cancelled' && order.status !== 'not_collected' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Truck className="h-5 w-5" />
                  {t('trackOrder')}
                </CardTitle>
                <CardDescription>
                  {t('trackDescription')}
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
                              {tStatus(`step.${step.key}`)}
                            </p>
                            {isCurrent && (
                              <p className="text-sm text-muted-foreground mt-1">
                                {t('currentStatus')}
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
                {t('items')}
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
                          {t('quantityLine', { quantity: item.quantity, price: formatPrice(item.price) })}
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
                  {t('shippingAddress')}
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
                  {t('storePickup')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-muted-foreground">
                  {t('pickupInfo')}
                </p>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Order Summary Sidebar */}
        <div className="lg:col-span-1">
          <Card className="sticky top-4">
            <CardHeader>
              <CardTitle>{t('summary')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Order Date */}
              <div className="flex items-center gap-3 text-sm">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-muted-foreground">{t('orderDate')}</p>
                  <p className="font-medium">{formatDateTime(order.created_at, locale)}</p>
                </div>
              </div>

              {/* Payment Method */}
              <div className="flex items-center gap-3 text-sm">
                <CreditCard className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-muted-foreground">{t('paymentMethod')}</p>
                  <p className="font-medium">
                    <PaymentMethodLabel method={order.payment_method} />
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
                  <p className="text-muted-foreground">{t('deliveryMethod')}</p>
                  <p className="font-medium">
                    {isPickup ? t('storePickup') : t('homeDelivery')}
                  </p>
                </div>
              </div>

              <Separator />

              {/* Order Totals */}
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{t('subtotal')}</span>
                  <span>{formatPrice(order.subtotal)}</span>
                </div>
                {order.discount > 0 && (
                  <div className="flex justify-between text-sm text-green-600">
                    <span>{t('discount')}</span>
                    <span>-{formatPrice(order.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{t('deliveryCharge')}</span>
                  <span>
                    {order.delivery_charge === 0 ? t('free') : formatPrice(order.delivery_charge)}
                  </span>
                </div>
                <Separator />
                <div className="flex justify-between font-semibold text-lg">
                  <span>{t('total')}</span>
                  <span>{formatPrice(order.total)}</span>
                </div>
              </div>

              {/* Payment Status */}
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">{t('paymentStatus')}</span>
                <Badge variant={order.payment_status === 'paid' ? 'default' : 'secondary'}>
                  {order.payment_status === 'paid' ? t('paid') : t('pending')}
                </Badge>
              </div>

              {/* Order Notes */}
              {order.notes && (
                <>
                  <Separator />
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">{t('notes')}</p>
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
                  {t('continueShopping')}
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
                      {t('cancelling')}
                    </>
                  ) : (
                    <>
                      <XCircle className="h-4 w-4 mr-2" />
                      {t('cancel')}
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
