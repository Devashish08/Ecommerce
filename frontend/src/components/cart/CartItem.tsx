'use client';

import Image from 'next/image';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PriceDisplay } from '@/components/common/PriceDisplay';
import { QuantitySelector } from '@/components/common/QuantitySelector';
import { formatPrice } from '@/lib/utils';
import type { LocalCartItem } from '@/store/cartStore';

interface CartItemProps {
  item: LocalCartItem;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onRemove: (productId: string) => void;
}

export function CartItem({ item, onUpdateQuantity, onRemove }: CartItemProps) {
  const { product, quantity, attributes } = item;
  const lineTotal = product.price * quantity;

  const handleQuantityChange = (newQuantity: number) => {
    onUpdateQuantity(product.id, newQuantity);
  };

  const handleRemove = () => {
    onRemove(product.id);
  };

  // Get product image with fallback
  const imageUrl = product.images?.[0] || '/placeholder-product.png';

  // Format selected attributes for display
  const selectedAttributes = Object.entries(attributes);

  return (
    <div className="flex flex-col gap-4 py-4 border-b last:border-b-0 sm:flex-row sm:items-start">
      {/* Product Image */}
      <div className="relative w-full h-32 bg-muted rounded-lg overflow-hidden shrink-0 sm:w-24 sm:h-24">
        <Image
          src={imageUrl}
          alt={product.name}
          fill
          className="object-cover"
          sizes="(max-width: 640px) 100vw, 96px"
          onError={(e) => {
            const target = e.target as HTMLImageElement;
            target.src = '/placeholder-product.png';
          }}
        />
      </div>

      {/* Product Details */}
      <div className="flex-1 min-w-0">
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-between sm:gap-4">
          {/* Name and Attributes */}
          <div className="flex-1 min-w-0">
            <h3 className="font-medium text-foreground truncate">{product.name}</h3>
            {selectedAttributes.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {selectedAttributes.map(([key, value]) => (
                  <span
                    key={key}
                    className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded"
                  >
                    {key}: {value}
                  </span>
                ))}
              </div>
            )}
            {/* Unit Price */}
            <div className="mt-2">
              <PriceDisplay
                price={product.price}
                comparePrice={product.compare_price}
                size="sm"
              />
            </div>
          </div>

          {/* Line Total (visible on desktop) */}
          <div className="hidden sm:block text-right shrink-0">
            <span className="font-semibold text-foreground">{formatPrice(lineTotal)}</span>
          </div>
        </div>

        {/* Quantity and Actions */}
        <div className="mt-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <QuantitySelector
              value={quantity}
              onChange={handleQuantityChange}
              min={1}
              max={product.stock}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={handleRemove}
              className="text-muted-foreground hover:text-destructive"
              aria-label="Remove item"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>

          {/* Line Total (visible on mobile) */}
          <div className="sm:hidden text-right">
            <span className="font-semibold text-foreground">{formatPrice(lineTotal)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
