'use client';

import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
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
  const [promoCode, setPromoCode] = useState('');
  const [promoApplied, setPromoApplied] = useState(false);

  const orderTotal = subtotal + deliveryCharge;

  const handleApplyPromo = () => {
    // Future: Implement promo code validation
    if (promoCode.trim()) {
      setPromoApplied(true);
    }
  };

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

        <Separator />

        {/* Promo Code Input (Disabled for future use) */}
        <div className="space-y-2">
          <p className="text-sm font-medium">Promo Code</p>
          <div className="flex gap-2">
            <Input
              type="text"
              placeholder="Enter promo code"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value)}
              disabled
              className="flex-1"
            />
            <Button
              variant="outline"
              onClick={handleApplyPromo}
              disabled
            >
              Apply
            </Button>
          </div>
          {promoApplied && (
            <p className="text-xs text-green-600">Promo code applied!</p>
          )}
          <p className="text-xs text-muted-foreground">
            Promo codes coming soon
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
