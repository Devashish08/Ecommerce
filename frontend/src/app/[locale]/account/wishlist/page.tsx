'use client';

/* eslint-disable @next/next/no-img-element */

import { useState, useEffect, useCallback } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
import { wishlistApi } from '@/lib/api';
import { safeImageUrl } from '@/lib/utils';
import { useAuthStore, useCartStore } from '@/store';
import { useShop } from '@/components/shop/ShopContext';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { EmptyState } from '@/components/common/EmptyState';
import { PriceDisplay } from '@/components/common/PriceDisplay';
import { StockBadge } from '@/components/common/StockBadge';
import { toast } from 'sonner';
import {
  Heart,
  HeartOff,
  ShoppingCart,
  LogIn,
  Trash2,
  ShoppingBag,
  XCircle,
} from 'lucide-react';
import type { WishlistItem, Product } from '@/types';

export default function WishlistPage() {
  const router = useRouter();

  const { isAuthenticated, isLoading: authLoading } = useAuthStore();
  const { addItem } = useCartStore();
  const { currentShop } = useShop();
  const shopSlug = currentShop?.slug || '';

  const [wishlistItems, setWishlistItems] = useState<WishlistItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [removingItems, setRemovingItems] = useState<Set<string>>(new Set());
  const [addingToCart, setAddingToCart] = useState<Set<string>>(new Set());

  const fetchWishlist = useCallback(async () => {
    if (!isAuthenticated) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await wishlistApi.getWishlist();
      if (response.success && response.data) {
        setWishlistItems(response.data);
      } else {
        setError(response.error?.message || 'Failed to load wishlist');
      }
    } catch (err) {
      console.error('Error fetching wishlist:', err);
      setError('Failed to load wishlist');
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!authLoading) {
      fetchWishlist();
    }
  }, [authLoading, fetchWishlist]);

  const handleRemoveFromWishlist = async (productId: string) => {
    setRemovingItems((prev) => new Set(prev).add(productId));

    try {
      const response = await wishlistApi.removeFromWishlist(productId);
      if (response.success) {
        setWishlistItems((prev) =>
          prev.filter((item) => item.product.id !== productId)
        );
        toast.success('Removed from wishlist');
      } else {
        toast.error(response.error?.message || 'Failed to remove from wishlist');
      }
    } catch (err) {
      console.error('Error removing from wishlist:', err);
      toast.error('Failed to remove from wishlist');
    } finally {
      setRemovingItems((prev) => {
        const newSet = new Set(prev);
        newSet.delete(productId);
        return newSet;
      });
    }
  };

  const handleAddToCart = async (item: WishlistItem) => {
    if (item.product.stock <= 0) {
      toast.error('This product is out of stock');
      return;
    }

    const itemShopSlug = item.product.shop?.slug;
    if (!itemShopSlug) {
      toast.error('Product shop is unavailable');
      return;
    }

    setAddingToCart((prev) => new Set(prev).add(item.product.id));

    try {
      // Convert WishlistItemProduct to Product with default values for missing fields
      const product: Product = {
        id: item.product.id,
        name: item.product.name,
        slug: item.product.slug,
        price: item.product.price,
        compare_price: item.product.compare_price,
        images: item.product.images,
        stock: item.product.stock,
        is_active: item.product.is_active,
        hide_when_out_of_stock: item.product.hide_when_out_of_stock,
        // Defaults for fields not in WishlistItemProduct
        category_id: undefined,
        description: undefined,
        sku: undefined,
        low_stock_threshold: 5,
        attributes: {},
        created_at: '',
        updated_at: '',
      };
      const added = await addItem(product, itemShopSlug, 1);
      if (added) toast.success('Added to cart');
      else toast.error('Failed to add to cart');
    } catch (err) {
      console.error('Error adding to cart:', err);
      toast.error('Failed to add to cart');
    } finally {
      setAddingToCart((prev) => {
        const newSet = new Set(prev);
        newSet.delete(item.product.id);
        return newSet;
      });
    }
  };

  // Loading state
  if (authLoading || isLoading) {
    return <PageLoader />;
  }

  // Not authenticated
  if (!isAuthenticated) {
    return (
      <div className="container mx-auto px-4 py-8">
        <EmptyState
          icon={<LogIn className="h-12 w-12" />}
          title="Sign in to view your wishlist"
          description="Please sign in to your account to view and manage your wishlist."
          action={{
            label: 'Sign In',
            onClick: () => router.push('/auth/login?redirect=/account/wishlist'),
          }}
        />
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="container mx-auto px-4 py-8">
        <EmptyState
          icon={<XCircle className="h-12 w-12" />}
          title="Failed to load wishlist"
          description={error}
          action={{
            label: 'Try Again',
            onClick: fetchWishlist,
          }}
        />
      </div>
    );
  }

  // Empty wishlist
  if (wishlistItems.length === 0) {
    return (
      <div className="container mx-auto px-4 py-8">
        <EmptyState
          icon={<Heart className="h-12 w-12" />}
          title="Your wishlist is empty"
          description="Save items you love by clicking the heart icon on products."
          action={
            shopSlug
              ? {
                  label: 'Start Shopping',
                  onClick: () => router.push(`/${shopSlug}`),
                }
              : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Page Header */}
      <div className="mb-8">
        <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-3">
          <Heart className="h-7 w-7 fill-current" />
          My Wishlist
        </h1>
        <p className="text-muted-foreground mt-1">
          {wishlistItems.length} {wishlistItems.length === 1 ? 'item' : 'items'} saved
        </p>
      </div>

      {/* Wishlist Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {wishlistItems.map((item) => {
          const product = item.product;
          const primaryImage = safeImageUrl(product.images?.[0]);
          const isRemoving = removingItems.has(item.product.id);
          const isAddingToCartItem = addingToCart.has(item.product.id);

          return (
            <Card
              key={item.product.id}
              className="group overflow-hidden hover:shadow-lg transition-shadow"
            >
              {/* Product Image */}
              <div className="relative aspect-square overflow-hidden bg-muted">
                <Link href={`/${product.shop.slug}/product/${product.slug}`}>
                  <img
                    src={primaryImage}
                    alt={product.name}
                    className="object-cover w-full h-full group-hover:scale-105 transition-transform duration-300"
                  />
                </Link>

                {/* Remove from Wishlist Button */}
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute top-2 right-2 bg-white/80 hover:bg-white text-red-500 hover:text-red-600"
                  onClick={() => handleRemoveFromWishlist(item.product.id)}
                  disabled={isRemoving}
                >
                  {isRemoving ? (
                    <HeartOff className="h-4 w-4 animate-pulse" />
                  ) : (
                    <Heart className="h-4 w-4 fill-current" />
                  )}
                </Button>

                {/* Stock Badge */}
                {product.stock <= 5 && (
                  <div className="absolute bottom-2 left-2">
                    <StockBadge stock={product.stock} />
                  </div>
                )}
              </div>

              <CardContent className="p-4">
                {/* Product Name */}
                <Link href={`/${product.shop.slug}/product/${product.slug}`}>
                  <h3 className="font-medium truncate mb-1 hover:text-primary transition-colors">
                    {product.name}
                  </h3>
                </Link>

                {/* Price */}
                <PriceDisplay
                  price={product.price}
                  comparePrice={product.compare_price}
                  size="sm"
                  className="mb-3"
                />

                {/* Action Buttons */}
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    className="flex-1"
                    onClick={() => handleAddToCart(item)}
                    disabled={product.stock <= 0 || isAddingToCartItem}
                  >
                    {isAddingToCartItem ? (
                      <span className="animate-pulse">Adding...</span>
                    ) : product.stock > 0 ? (
                      <>
                        <ShoppingCart className="h-4 w-4 mr-1" />
                        Add to Cart
                      </>
                    ) : (
                      'Out of Stock'
                    )}
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="shrink-0"
                    onClick={() => handleRemoveFromWishlist(item.product.id)}
                    disabled={isRemoving}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Continue Shopping Button */}
      {shopSlug && (
        <div className="mt-8 text-center">
          <Button variant="outline" asChild>
            <Link href={`/${shopSlug}`}>
              <ShoppingBag className="h-4 w-4 mr-2" />
              Continue Shopping
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}
