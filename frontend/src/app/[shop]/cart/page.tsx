'use client';

import { use } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShoppingCart, Trash2, ArrowLeft, ShoppingBag, AlertTriangle } from 'lucide-react';
import {
  useCartStore,
  useCartItems,
  useCartSubtotal,
  useCartItemCount,
  useCartShopSlug,
} from '@/store';
import { QuantitySelector } from '@/components/common/QuantitySelector';
import { PriceDisplay } from '@/components/common/PriceDisplay';
import { EmptyState } from '@/components/common/EmptyState';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { ErrorDisplay } from '@/components/common/ErrorDisplay';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { formatPrice, safeImageUrl } from '@/lib/utils';

interface CartPageProps {
  params: Promise<{ shop: string }>;
}

export default function CartPage({ params }: CartPageProps) {
  const { shop } = use(params);
  const router = useRouter();

  const cartItems = useCartItems();
  const subtotal = useCartSubtotal();
  const itemCount = useCartItemCount();
  const cartShopSlug = useCartShopSlug();
  const { updateQuantity, removeItem, clearCart, initCart, isLoading, isSyncing, error, notice } = useCartStore();

  if (isLoading) return <PageLoader />;
  if (error) return <ErrorDisplay title="Could not update cart" message={error} onRetry={() => { void initCart(shop); }} />;

  // Check if cart belongs to a different shop
  const isDifferentShop = cartShopSlug && cartShopSlug !== shop && cartItems.length > 0;

  // Handle different shop scenario
  if (isDifferentShop) {
    return (
      <div className="container mx-auto px-4 py-8">
        <Card className="max-w-lg mx-auto">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              Cart from Different Shop
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-muted-foreground">
              You have items in your cart from a different shop ({cartShopSlug}).
              Each cart can only contain items from one shop at a time.
            </p>
            <p className="text-sm text-muted-foreground">
              You can either continue shopping in that shop, or clear your cart to start fresh here.
            </p>
          </CardContent>
          <CardFooter className="flex flex-col sm:flex-row gap-3">
            <Button variant="outline" asChild className="w-full sm:w-auto">
              <Link href={`/${cartShopSlug}/cart`}>
                Go to {cartShopSlug} Cart
              </Link>
            </Button>
            <Button
              variant="destructive"
              onClick={clearCart}
              className="w-full sm:w-auto"
            >
              Clear Cart & Start Fresh
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  // Handle empty cart
  if (cartItems.length === 0) {
    return (
      <div className="container mx-auto px-4 py-8">
        {notice && <p role="status" className="mb-4">{notice}</p>}
        <EmptyState
          icon={<ShoppingCart className="h-16 w-16" />}
          title="Your cart is empty"
          description="Looks like you haven't added any items to your cart yet. Start shopping to fill it up!"
          action={{
            label: 'Continue Shopping',
            onClick: () => router.push(`/${shop}`),
          }}
          className="min-h-[60vh]"
        />
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Page Header */}
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-3">
            <ShoppingCart className="h-7 w-7" />
            Shopping Cart
          </h1>
          <p className="text-muted-foreground mt-1">
            {itemCount} {itemCount === 1 ? 'item' : 'items'} in your cart
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => clearCart()}
          disabled={isSyncing}
          className="w-full sm:w-auto text-destructive hover:text-destructive"
        >
          <Trash2 className="h-4 w-4 mr-2" />
          Clear Cart
        </Button>
      </div>

      <div className="grid lg:grid-cols-3 gap-8">
        {notice && <p role="status" className="lg:col-span-3">{notice}</p>}
        {/* Cart Items Section */}
        <div className="lg:col-span-2 space-y-4">
          {cartItems.map((item) => {
            const lineTotal = item.line_total;
            const productImage = safeImageUrl(item.product.images?.[0]);

            return (
              <Card key={item.id || item.product.id} className="overflow-hidden">
                <CardContent className="p-4">
                  <div className="flex gap-4">
                    {/* Product Image */}
                    <div className="relative flex-shrink-0">
                      <Link href={`/${shop}/product/${item.product.slug}`}>
                        <div className="relative w-24 h-24 md:w-32 md:h-32 rounded-lg overflow-hidden bg-muted">
                          <Image
                            src={productImage}
                            alt={item.product.name}
                            fill
                            className="object-cover"
                            sizes="(max-width: 768px) 96px, 128px"
                          />
                        </div>
                      </Link>
                    </div>

                    {/* Product Details */}
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-col h-full">
                        {/* Product Name & Price */}
                        <div className="flex-1">
                          <Link
                            href={`/${shop}/product/${item.product.slug}`}
                            className="font-semibold text-base md:text-lg hover:text-primary transition-colors line-clamp-2"
                          >
                            {item.product.name}
                          </Link>
                          <div className="mt-1">
                            <PriceDisplay
                              price={item.product.price}
                              comparePrice={item.product.compare_price}
                              size="sm"
                            />
                          </div>
                          {/* Product Attributes */}
                          {Object.keys(item.attributes).length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {Object.entries(item.attributes).map(([key, value]) => (
                                <span
                                  key={key}
                                  className="text-xs bg-muted px-2 py-0.5 rounded"
                                >
                                  {key}: {value}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Quantity and Actions - Mobile/Desktop */}
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-4">
                          <QuantitySelector
                            value={item.quantity}
                            onChange={(newQuantity) =>
                              updateQuantity(item.id, newQuantity)
                            }
                            min={1}
                            max={Math.min(item.product.stock, 99)}
                            disabled={isSyncing}
                          />
                          <div className="flex items-center justify-between sm:justify-end gap-4">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => removeItem(item.id)}
                              disabled={isSyncing}
                              className="text-destructive hover:text-destructive hover:bg-destructive/10"
                            >
                              <Trash2 className="h-4 w-4 mr-1" />
                              Remove
                            </Button>
                            <div className="text-right">
                              <span className="font-semibold text-lg">
                                {formatPrice(lineTotal)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Cart Summary Section */}
        <div className="lg:col-span-1">
          <Card className="sticky top-24">
            <CardHeader>
              <CardTitle>Order Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">
                  Subtotal ({itemCount} {itemCount === 1 ? 'item' : 'items'})
                </span>
                <span className="font-medium">{formatPrice(subtotal)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Delivery</span>
                <span className="text-muted-foreground">Calculated at checkout</span>
              </div>
              <Separator />
              <div className="flex justify-between text-lg font-semibold">
                <span>Total</span>
                <span>{formatPrice(subtotal)}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Taxes and delivery charges will be calculated at checkout
              </p>
            </CardContent>
            <CardFooter className="flex flex-col gap-3">
              <Button asChild className="w-full" size="lg">
                <Link href={`/${shop}/checkout`} aria-disabled={isSyncing} onClick={event => { if (isSyncing) event.preventDefault(); }}>
                  <ShoppingBag className="h-4 w-4 mr-2" />
                  Proceed to Checkout
                </Link>
              </Button>
              <Button variant="outline" asChild className="w-full">
                <Link href={`/${shop}`}>
                  <ArrowLeft className="h-4 w-4 mr-2" />
                  Continue Shopping
                </Link>
              </Button>
            </CardFooter>
          </Card>
        </div>
      </div>
    </div>
  );
}
