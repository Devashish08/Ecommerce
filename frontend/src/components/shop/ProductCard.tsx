'use client';

import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { PriceDisplay } from '@/components/common/PriceDisplay';
import { SafeImage } from '@/components/common/SafeImage';
import { StockBadge } from '@/components/common/StockBadge';
import { useCartStore } from '@/store';
import { useShop } from '@/components/shop/ShopContext';
import { WishlistButton } from '@/components/wishlist';
import { cn, getDiscountPercentage, safeImageUrl } from '@/lib/utils';
import type { Product } from '@/types';

interface ProductCardProps {
  product: Product;
  className?: string;
}

export function ProductCard({ product, className }: ProductCardProps) {
  const t = useTranslations('Storefront.product');
  const { currentShop } = useShop();
  const { addItem, updateQuantity, items } = useCartStore();
  const [isBusy, setIsBusy] = useState(false);
  const shopSlug = currentShop?.slug || '';
  const productHref = `/${shopSlug}/product/${product.slug}`;

  const cartItem = items.find((item) => item.product.id === product.id);
  const discount = getDiscountPercentage(product.price, product.compare_price ?? null);
  const soldOut = product.stock <= 0;

  const handleAddToCart = async () => {
    if (soldOut || isBusy) return;
    setIsBusy(true);
    try {
      if (!await addItem(product, shopSlug, 1)) toast.error(t('addFailed'));
    } finally {
      setIsBusy(false);
    }
  };

  const changeQuantity = async (quantity: number) => {
    if (!cartItem || isBusy) return;
    setIsBusy(true);
    try {
      await updateQuantity(cartItem.id, quantity);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <article
      className={cn(
        'group flex flex-col overflow-hidden rounded-xl border bg-card shadow-card transition-shadow hover:shadow-raised',
        className,
      )}
    >
      <div className="relative aspect-square overflow-hidden bg-muted">
        <Link href={productHref}>
          <SafeImage
            width={320}
            src={safeImageUrl(product.images?.[0], '')}
            alt={product.name}
            className="transition-transform duration-300 group-hover:scale-105"
          />
        </Link>

        <WishlistButton productId={product.id} className="absolute top-2 right-2" />

        {discount ? (
          <span className="absolute left-2 top-2 rounded-md bg-destructive px-1.5 py-0.5 text-xs font-semibold text-white">
            {t('off', { percent: discount })}
          </span>
        ) : null}

        {product.stock <= 5 && (
          <div className="absolute bottom-2 left-2">
            <StockBadge stock={product.stock} />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <h3 className="line-clamp-2 min-h-10 text-sm font-medium leading-5">
          <Link href={productHref}>{product.name}</Link>
        </h3>

        <PriceDisplay price={product.price} comparePrice={product.compare_price} size="sm" showDiscount={false} />

        <div className="mt-auto pt-1">
          {cartItem ? (
            <div className="flex h-10 items-center justify-between rounded-md border border-primary/30 bg-brand-soft">
              <button
                type="button"
                aria-label={t('decrease', { name: product.name })}
                disabled={isBusy}
                onClick={() => void changeQuantity(cartItem.quantity - 1)}
                className="flex h-10 w-11 items-center justify-center rounded-l-md text-primary disabled:opacity-50"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="min-w-6 text-center text-sm font-semibold" aria-label={t('inCart', { count: cartItem.quantity })}>
                {cartItem.quantity}
              </span>
              <button
                type="button"
                aria-label={t('increase', { name: product.name })}
                disabled={isBusy || cartItem.quantity >= product.stock}
                onClick={() => void changeQuantity(cartItem.quantity + 1)}
                className="flex h-10 w-11 items-center justify-center rounded-r-md text-primary disabled:opacity-50"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <Button className="h-10 w-full" onClick={() => void handleAddToCart()} disabled={soldOut || isBusy}>
              {soldOut ? t('soldOut') : t('add')}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
