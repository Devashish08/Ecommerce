'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { OrderStatusBadge } from '@/components/order/OrderStatusBadge';
import { OrderStatusSelect } from '@/components/admin/OrderStatusSelect';
import { CancelReason } from '@/components/order/CancelReason';
import { PaymentMethodLabel } from '@/components/order/PaymentMethodLabel';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { adminApi } from '@/lib/api';
import {
  formatOrderDateIST,
  formatOrderDateTimeIST,
  formatOrderTimeIST,
} from '@/lib/orderDate';
import { formatPrice } from '@/lib/utils';
import type { Order, OrderStatus } from '@/types';
import {
  ArrowLeft,
  Printer,
  CreditCard,
  Phone,
  Mail,
  MapPin,
  User,
  Package,
  Truck,
  Store,
} from 'lucide-react';
import { toast } from 'sonner';

export default function AdminOrderDetailPage() {
  const t = useTranslations('AdminOrderDetail');
  const locale = useLocale();
  const params = useParams();
  const router = useRouter();
  const orderId = params.id as string;

  const [order, setOrder] = useState<Order | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isMarkingPaid, setIsMarkingPaid] = useState(false);

  useEffect(() => {
    const fetchOrder = async () => {
      setIsLoading(true);
      try {
        const response = await adminApi.getOrder(orderId);

        if (response.success && response.data) {
          setOrder(response.data);
        } else {
          toast.error(response.error?.message || t('fetchFailed'));
          router.push('/admin/orders');
        }
      } catch {
        toast.error(t('fetchError'));
        router.push('/admin/orders');
      } finally {
        setIsLoading(false);
      }
    };

    if (orderId) {
      fetchOrder();
    }
  }, [orderId, router, t]);

  const handleStatusChange = (newStatus: OrderStatus) => {
    if (order) {
      // The shop cancelled it here; the server keeps the same reason.
      setOrder({ ...order, status: newStatus, cancel_reason: newStatus === 'cancelled' ? 'shop' : order.cancel_reason });
    }
  };

  const handleMarkAsPaid = async () => {
    if (!order) return;

    setIsMarkingPaid(true);
    try {
      const response = await adminApi.markOrderPaid(order.id);

      if (response.success && response.data) {
        setOrder({ ...order, payment_status: 'paid' });
        toast.success(t('markPaidDone'));
      } else {
        toast.error(response.error?.message || t('markPaidFailed'));
      }
    } catch {
      toast.error(t('markPaidError'));
    } finally {
      setIsMarkingPaid(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (isLoading) {
    return <PageLoader />;
  }

  if (!order) {
    return null;
  }

  const customerName = order.customer_name || order.guest_name || t('registeredUser');
  const customerPhone = order.customer_phone || order.guest_phone || '';
  // The server refuses to mark a cancelled or not collected order paid.
  const canMarkPaid = order.payment_status === 'pending'
    && order.status !== 'cancelled'
    && order.status !== 'not_collected';
  const paid = order.payment_status === 'paid';

  return (
    <div className="space-y-4 md:space-y-6 print:space-y-4">
      {/* Header */}
      <div className="flex items-start gap-2 print:hidden md:gap-4">
        <Button
          variant="ghost"
          size="icon"
          className="shrink-0"
          aria-label={t('back')}
          onClick={() => router.push('/admin/orders')}
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-xl font-bold md:text-2xl">{t('title', { number: order.order_number })}</h1>
          <p className="text-sm text-muted-foreground">
            {t('created', { date: formatOrderDateTimeIST(order.created_at, locale) })}
          </p>
        </div>
        <Button variant="outline" className="size-11 shrink-0 p-0 md:w-auto md:px-4" onClick={handlePrint}>
          <Printer className="h-4 w-4 md:mr-2" aria-hidden="true" />
          <span className="sr-only md:not-sr-only">{t('print')}</span>
        </Button>
      </div>

      {/* Print Header */}
      <div className="hidden print:block">
        <h1 className="text-xl font-bold">{t('title', { number: order.order_number })}</h1>
        <p className="text-sm">
          {t('printDate', { date: formatOrderDateTimeIST(order.created_at, locale) })}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3 md:gap-6 print:grid-cols-3">
        {/* Order Info Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Package className="h-4 w-4" aria-hidden="true" />
              {t('info.title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-sm text-muted-foreground">{t('info.number')}</p>
              <p className="font-medium">{order.order_number}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">{t('info.date')}</p>
              <p className="font-medium">
                {formatOrderDateIST(order.created_at, locale)}
              </p>
              <p className="text-sm text-muted-foreground">
                {formatOrderTimeIST(order.created_at, locale)}
              </p>
            </div>
            <div>
              <p className="mb-1 text-sm text-muted-foreground">{t('info.status')}</p>
              <div className="print:hidden">
                <OrderStatusSelect
                  orderId={order.id}
                  currentStatus={order.status}
                  deliveryMethod={order.delivery_method}
                  paymentStatus={order.payment_status}
                  onStatusChange={handleStatusChange}
                />
              </div>
              <div className="hidden print:block">
                <OrderStatusBadge status={order.status} />
              </div>
              {order.status === 'cancelled' && <CancelReason reason={order.cancel_reason} audience="admin" className="mt-2" />}
            </div>
            <div>
              <p className="text-sm text-muted-foreground">{t('info.delivery')}</p>
              <div className="flex items-center gap-2">
                {order.delivery_method === 'delivery' ? (
                  <>
                    <Truck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    <span className="font-medium">{t('info.homeDelivery')}</span>
                  </>
                ) : (
                  <>
                    <Store className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    <span className="font-medium">{t('info.storePickup')}</span>
                  </>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Customer Info Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <User className="h-4 w-4" aria-hidden="true" />
              {t('customer.title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-start gap-2">
              <User className="mt-0.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">{t('customer.name')}</p>
                <p className="break-words font-medium">{customerName}</p>
              </div>
            </div>
            {customerPhone && (
              <div className="flex items-start gap-2">
                <Phone className="mt-0.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <div>
                  <p className="text-sm text-muted-foreground">{t('customer.phone')}</p>
                  <a
                    href={`tel:${customerPhone}`}
                    aria-label={t('customer.call', { phone: customerPhone })}
                    className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {customerPhone}
                  </a>
                </div>
              </div>
            )}
            {order.customer_email && (
              <div className="flex items-start gap-2">
                <Mail className="mt-0.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">{t('customer.email')}</p>
                  <p className="break-all font-medium">{order.customer_email}</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Payment Info Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CreditCard className="h-4 w-4" aria-hidden="true" />
              {t('payment.title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-sm text-muted-foreground">{t('payment.method')}</p>
              <p className="font-medium">
                <PaymentMethodLabel method={order.payment_method} />
              </p>
            </div>
            <div>
              <p className="mb-1 text-sm text-muted-foreground">{t('payment.status')}</p>
              <span
                className={
                  paid
                    ? 'inline-flex rounded-full border border-success/25 bg-success-soft px-2 py-0.5 text-xs font-medium text-success'
                    : 'inline-flex rounded-full border border-warning/25 bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning'
                }
              >
                {paid ? t('payment.paid') : t('payment.pending')}
              </span>
            </div>
            {canMarkPaid && (
              <Button
                onClick={handleMarkAsPaid}
                disabled={isMarkingPaid}
                className="w-full print:hidden"
              >
                {isMarkingPaid ? t('payment.markingPaid') : t('payment.markPaid')}
              </Button>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Shipping Address */}
      {order.delivery_method === 'delivery' && order.shipping_address && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MapPin className="h-4 w-4" aria-hidden="true" />
              {t('shipping.title')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-1">
              <p className="font-medium">{order.shipping_address.name}</p>
              <p>{order.shipping_address.address_line1}</p>
              {order.shipping_address.address_line2 && (
                <p>{order.shipping_address.address_line2}</p>
              )}
              <p>
                {order.shipping_address.city}, {order.shipping_address.state}{' '}
                {order.shipping_address.pincode}
              </p>
              <p className="text-muted-foreground">
                {t('shipping.phone', { phone: order.shipping_address.phone })}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Order Items: one table for every screen, laid out as cards on a phone */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('items.title')}</CardTitle>
          <CardDescription>
            {t('items.count', { count: order.items?.length ?? 0 })}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-6 md:p-0">
          <table className="block w-full text-sm md:table">
            <thead className="hidden border-b md:table-header-group">
              <tr>
                <th className="h-10 px-3 text-left font-medium text-muted-foreground">{t('items.product')}</th>
                <th className="h-10 px-3 text-right font-medium text-muted-foreground">{t('items.price')}</th>
                <th className="h-10 px-3 text-center font-medium text-muted-foreground">{t('items.quantity')}</th>
                <th className="h-10 px-3 text-right font-medium text-muted-foreground">{t('items.total')}</th>
              </tr>
            </thead>
            <tbody className="block md:table-row-group">
              {order.items?.map((item) => (
                <tr
                  key={item.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 border-b py-3 last:border-b-0 md:table-row md:py-0"
                >
                  <td className="col-start-1 row-start-1 block min-w-0 break-words font-medium md:table-cell md:p-3">
                    {item.product_name}
                  </td>
                  <td className="col-start-1 row-start-2 block text-xs text-muted-foreground md:table-cell md:p-3 md:text-right md:text-sm md:text-foreground">
                    <span className="md:hidden">{t('items.price')}: </span>
                    {formatPrice(item.price)}
                  </td>
                  <td className="col-start-1 row-start-3 block text-xs text-muted-foreground md:table-cell md:p-3 md:text-center md:text-sm md:text-foreground">
                    <span className="md:hidden">{t('items.quantity')}: </span>
                    {item.quantity}
                  </td>
                  <td className="col-start-2 row-span-3 row-start-1 block self-center text-right font-medium md:table-cell md:p-3">
                    {formatPrice(item.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Order Totals */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('summary.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('summary.subtotal')}</span>
              <span>{formatPrice(order.subtotal)}</span>
            </div>
            {order.discount > 0 && (
              <div className="flex justify-between text-success">
                <span>{t('summary.discount')}</span>
                <span>-{formatPrice(order.discount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('summary.deliveryCharge')}</span>
              <span>
                {order.delivery_charge === 0
                  ? t('summary.free')
                  : formatPrice(order.delivery_charge)}
              </span>
            </div>
            <Separator />
            <div className="flex justify-between text-lg font-bold">
              <span>{t('summary.total')}</span>
              <span>{formatPrice(order.total)}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Order Notes */}
      {order.notes && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('notes.title')}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap break-words text-muted-foreground">{order.notes}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
