'use client';

/* eslint-disable @next/next/no-img-element */

import Link from 'next/link';
import { Heart } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PriceDisplay } from '@/components/common/PriceDisplay';
import { StockBadge } from '@/components/common/StockBadge';
import { useShopStore, useCartStore, useAuthStore } from '@/store';
import { wishlistApi } from '@/lib/api';
import { cn, safeImageUrl } from '@/lib/utils';
import type { Product } from '@/types';

interface ProductCardProps {
  product: Product;
  className?: string;
}

export function ProductCard({ product, className }: ProductCardProps) {
  const { currentShop } = useShopStore();
  const { addItem } = useCartStore();
  const { isAuthenticated } = useAuthStore();
  const shopSlug = currentShop?.slug || '';

  const handleAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (product.stock > 0) {
      addItem(product, shopSlug, 1);
    }
  };

  const handleAddToWishlist = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isAuthenticated) {
      await wishlistApi.addToWishlist(product.id);
    }
  };

  const primaryImage = safeImageUrl(product.images?.[0]);

  return (
    <Link href={`/${shopSlug}/product/${product.slug}`}>
      <Card className={cn('group overflow-hidden hover:shadow-lg transition-shadow', className)}>
        <div className="relative aspect-square overflow-hidden bg-muted">
          <img
            src={primaryImage}
            alt={product.name}
            className="object-cover w-full h-full group-hover:scale-105 transition-transform duration-300"
          />

          {/* Wishlist Button */}
          <Button
            variant="ghost"
            size="icon"
            className="absolute top-2 right-2 bg-white/80 hover:bg-white"
            onClick={handleAddToWishlist}
          >
            <Heart className="h-4 w-4" />
          </Button>

          {/* Stock Badge */}
          {product.stock <= 5 && (
            <div className="absolute bottom-2 left-2">
              <StockBadge stock={product.stock} />
            </div>
          )}
        </div>

        <CardContent className="p-4">
          <h3 className="font-medium truncate mb-2">{product.name}</h3>

          <div className="flex items-center justify-between gap-2">
            <PriceDisplay
              price={product.price}
              comparePrice={product.compare_price}
              size="sm"
            />

            <Button
              size="sm"
              onClick={handleAddToCart}
              disabled={product.stock <= 0}
            >
              {product.stock > 0 ? 'Add' : 'Sold Out'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
