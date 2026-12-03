'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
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
import { Badge } from '@/components/ui/badge';

export default function AdminOrderDetailPage() {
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
          toast.error(response.error?.message || 'Failed to fetch order');
          router.push('/admin/orders');
        }
      } catch {
        toast.error('An error occurred while fetching order');
        router.push('/admin/orders');
      } finally {
        setIsLoading(false);
      }
    };

    if (orderId) {
      fetchOrder();
    }
  }, [orderId, router]);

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
        toast.success('Order marked as paid');
      } else {
        toast.error(response.error?.message || 'Failed to mark as paid');
      }
    } catch {
      toast.error('An error occurred');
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

  const customerName = order.customer_name || order.guest_name || 'Registered User';
  const customerPhone = order.customer_phone || order.guest_phone || '';

  return (
    <div className="space-y-6 print:space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between print:hidden">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push('/admin/orders')}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold">Order {order.order_number}</h1>
            <p className="text-sm text-muted-foreground">
              Created on {formatOrderDateTimeIST(order.created_at)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={handlePrint}>
            <Printer className="h-4 w-4 mr-2" />
            Print Order
          </Button>
        </div>
      </div>

      {/* Print Header */}
      <div className="hidden print:block">
        <h1 className="text-xl font-bold">Order {order.order_number}</h1>
        <p className="text-sm">
          Date: {formatOrderDateTimeIST(order.created_at)}
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-3 print:grid-cols-3">
        {/* Order Info Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Package className="h-4 w-4" />
              Order Information
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-sm text-muted-foreground">Order Number</p>
              <p className="font-medium">{order.order_number}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Order Date</p>
              <p className="font-medium">
                {formatOrderDateIST(order.created_at)}
              </p>
              <p className="text-sm text-muted-foreground">
                {formatOrderTimeIST(order.created_at)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground mb-1">Status</p>
              <div className="print:hidden">
                <OrderStatusSelect
                  orderId={order.id}
                  currentStatus={order.status}
                  deliveryMethod={order.delivery_method}
                  onStatusChange={handleStatusChange}
                />
              </div>
              <div className="hidden print:block">
                <OrderStatusBadge status={order.status} />
              </div>
              {order.status === 'cancelled' && <CancelReason reason={order.cancel_reason} audience="admin" className="mt-2" />}
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Delivery Method</p>
              <div className="flex items-center gap-2">
                {order.delivery_method === 'delivery' ? (
                  <>
                    <Truck className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium">Home Delivery</span>
                  </>
                ) : (
                  <>
                    <Store className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium">Store Pickup</span>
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
              <User className="h-4 w-4" />
              Customer Information
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-start gap-2">
              <User className="h-4 w-4 text-muted-foreground mt-0.5" />
              <div>
                <p className="text-sm text-muted-foreground">Name</p>
                <p className="font-medium">{customerName}</p>
              </div>
            </div>
            {customerPhone && (
              <div className="flex items-start gap-2">
                <Phone className="h-4 w-4 text-muted-foreground mt-0.5" />
                <div>
                  <p className="text-sm text-muted-foreground">Phone</p>
                  <p className="font-medium">{customerPhone}</p>
                </div>
              </div>
            )}
            {order.customer_email && (
              <div className="flex items-start gap-2">
                <Mail className="h-4 w-4 text-muted-foreground mt-0.5" />
                <div>
                  <p className="text-sm text-muted-foreground">Email</p>
                  <p className="font-medium">{order.customer_email}</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Payment Info Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CreditCard className="h-4 w-4" />
              Payment Information
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-sm text-muted-foreground">Payment Method</p>
              <p className="font-medium">
                <PaymentMethodLabel method={order.payment_method} />
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground mb-1">Payment Status</p>
              <Badge
                variant={order.payment_status === 'paid' ? 'default' : 'outline'}
                className={
                  order.payment_status === 'paid'
                    ? 'bg-green-100 text-green-800 border-green-200'
                    : 'bg-yellow-100 text-yellow-800 border-yellow-200'
                }
              >
                {order.payment_status === 'paid' ? 'Paid' : 'Pending'}
              </Badge>
            </div>
            {order.payment_status === 'pending' && (
              <Button
                onClick={handleMarkAsPaid}
                disabled={isMarkingPaid}
                className="w-full print:hidden"
              >
                {isMarkingPaid ? 'Marking as Paid...' : 'Mark as Paid'}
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
              <MapPin className="h-4 w-4" />
              Shipping Address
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
                Phone: {order.shipping_address.phone}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Order Items */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Order Items</CardTitle>
          <CardDescription>
            {order.items?.length ?? 0} item(s) in this order
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="text-center">Quantity</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {order.items?.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <p className="font-medium">{item.product_name}</p>
                  </TableCell>
                  <TableCell className="text-right">
                    {formatPrice(item.price)}
                  </TableCell>
                  <TableCell className="text-center">{item.quantity}</TableCell>
                  <TableCell className="text-right font-medium">
                    {formatPrice(item.total)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Order Totals */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Order Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span>{formatPrice(order.subtotal)}</span>
            </div>
            {order.discount > 0 && (
              <div className="flex justify-between text-green-600">
                <span>Discount</span>
                <span>-{formatPrice(order.discount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">Delivery Charge</span>
              <span>
                {order.delivery_charge === 0
                  ? 'Free'
                  : formatPrice(order.delivery_charge)}
              </span>
            </div>
            <Separator />
            <div className="flex justify-between text-lg font-bold">
              <span>Total</span>
              <span>{formatPrice(order.total)}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Order Notes */}
      {order.notes && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Order Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground">{order.notes}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
