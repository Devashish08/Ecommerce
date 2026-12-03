'use client';

/* eslint-disable @next/next/no-img-element */

import { Link } from '@/i18n/navigation';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PriceDisplay } from '@/components/common/PriceDisplay';
import { StockBadge } from '@/components/common/StockBadge';
import { useCartStore } from '@/store';
import { useShop } from '@/components/shop/ShopContext';
import { WishlistButton } from '@/components/wishlist';
import { cn, safeImageUrl } from '@/lib/utils';
import type { Product } from '@/types';

interface ProductCardProps {
  product: Product;
  className?: string;
}

export function ProductCard({ product, className }: ProductCardProps) {
  const { currentShop } = useShop();
  const { addItem } = useCartStore();
  const shopSlug = currentShop?.slug || '';

  const handleAddToCart = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (product.stock > 0) {
      if (!await addItem(product, shopSlug, 1)) toast.error('Failed to add to cart');
    }
  };

  const primaryImage = safeImageUrl(product.images?.[0]);

  return (
      <Card className={cn('group overflow-hidden hover:shadow-lg transition-shadow', className)}>
        <div className="relative aspect-square overflow-hidden bg-muted">
          <Link href={`/${shopSlug}/product/${product.slug}`}>
          <img
            src={primaryImage}
            alt={product.name}
            className="object-cover w-full h-full group-hover:scale-105 transition-transform duration-300"
          />
          </Link>

          {/* Wishlist Button */}
          <WishlistButton productId={product.id} className="absolute top-2 right-2" />

          {/* Stock Badge */}
          {product.stock <= 5 && (
            <div className="absolute bottom-2 left-2">
              <StockBadge stock={product.stock} />
            </div>
          )}
        </div>

        <CardContent className="p-4">
          <h3 className="font-medium truncate mb-2"><Link href={`/${shopSlug}/product/${product.slug}`}>{product.name}</Link></h3>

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
  );
}
