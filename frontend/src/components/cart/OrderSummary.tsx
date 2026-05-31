'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { formatPrice, cn } from '@/lib/utils';
import type { LocalCartItem } from '@/store/cartStore';

interface OrderSummaryProps {
  items: LocalCartItem[];
  subtotal: number;
  deliveryCharge?: number;
  className?: string;
}

export function OrderSummary({
  items,
  subtotal,
  deliveryCharge = 0,
  className,
}: OrderSummaryProps) {
  const orderTotal = subtotal + deliveryCharge;

  return (
    <Card className={cn('', className)}>
      <CardHeader>
        <CardTitle>Order Summary</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Items List */}
        <div className="space-y-3">
          {items.map((item) => {
            const lineTotal = item.product.price * item.quantity;
            return (
              <div
                key={item.product.id}
                className="flex items-start justify-between gap-2"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">
                    {item.product.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Qty: {item.quantity}
                  </p>
                </div>
                <p className="text-sm font-medium shrink-0">
                  {formatPrice(lineTotal)}
                </p>
              </div>
            );
          })}
        </div>

        <Separator />

        {/* Price Breakdown */}
        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Subtotal</span>
            <span>{formatPrice(subtotal)}</span>
          </div>

          {deliveryCharge > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Delivery Charges</span>
              <span>{formatPrice(deliveryCharge)}</span>
            </div>
          )}

          {deliveryCharge === 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Delivery Charges</span>
              <span className="text-green-600">Free</span>
            </div>
          )}
        </div>

        <Separator />

        {/* Order Total */}
        <div className="flex justify-between font-semibold">
          <span>Order Total</span>
          <span className="text-lg">{formatPrice(orderTotal)}</span>
        </div>
      </CardContent>
    </Card>
  );
}
