'use client';

import { use } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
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
import { SafeImage } from '@/components/common/SafeImage';
import { useShop } from '@/components/shop/ShopContext';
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
  const { currentShop } = useShop();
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

  const settings = currentShop?.settings;
  const freeDeliveryAbove = settings?.delivery_enabled ? settings.free_delivery_above ?? 0 : 0;
  const missingForFreeDelivery = freeDeliveryAbove > subtotal ? freeDeliveryAbove - subtotal : 0;

  return (
    <div className="container mx-auto px-4 py-4 md:py-8">
      {/* Page Header */}
      <div className="mb-4 flex items-center justify-between gap-3 md:mb-8">
        <div>
          <h1 className="text-xl font-bold md:text-3xl">Shopping Cart</h1>
          <p className="text-sm text-muted-foreground md:mt-1 md:text-base">
            {itemCount} {itemCount === 1 ? 'item' : 'items'} in your cart
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => clearCart()}
          disabled={isSyncing}
          className="text-destructive hover:bg-destructive-soft hover:text-destructive"
        >
          <Trash2 className="mr-1 h-4 w-4" aria-hidden="true" />
          Clear Cart
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-3 lg:gap-8">
        {notice && (
          <p role="status" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning lg:col-span-3">
            {notice}
          </p>
        )}
        {/* Cart Items Section */}
        <ul className="divide-y rounded-xl border bg-card shadow-card lg:col-span-2 lg:self-start">
          {cartItems.map((item) => {
            const productHref = `/${shop}/product/${item.product.slug}`;

            return (
              <li key={item.id || item.product.id} className="flex gap-3 p-3 md:gap-4 md:p-4">
                <Link href={productHref} className="block h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-muted md:h-28 md:w-28">
                  <SafeImage src={safeImageUrl(item.product.images?.[0], '')} alt={item.product.name} />
                </Link>

                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={productHref}
                        className="line-clamp-2 text-sm font-semibold transition-colors hover:text-primary md:text-lg"
                      >
                        {item.product.name}
                      </Link>
                      <PriceDisplay
                        price={item.product.price}
                        comparePrice={item.product.compare_price}
                        size="sm"
                        showDiscount={false}
                        className="mt-0.5"
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${item.product.name}`}
                      onClick={() => removeItem(item.id)}
                      disabled={isSyncing}
                      className="-mr-2 -mt-2 shrink-0 text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>

                  {Object.keys(item.attributes).length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {Object.entries(item.attributes).map(([key, value]) => (
                        <span key={key} className="rounded bg-muted px-2 py-0.5 text-xs">
                          {key}: {value}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-auto flex items-center justify-between gap-3">
                    <QuantitySelector
                      value={item.quantity}
                      onChange={(newQuantity) => updateQuantity(item.id, newQuantity)}
                      min={1}
                      max={Math.min(item.product.stock, 99)}
                      disabled={isSyncing}
                    />
                    <span className="text-base font-semibold md:text-lg">{formatPrice(item.line_total)}</span>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        {/* Cart Summary Section */}
        <div className="lg:col-span-1">
          <Card className="lg:sticky lg:top-36">
            <CardHeader>
              <CardTitle>Order Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {missingForFreeDelivery > 0 && (
                <p className="rounded-lg bg-info-soft px-3 py-2 text-sm text-info">
                  Add {formatPrice(missingForFreeDelivery)} more for free delivery.
                </p>
              )}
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
            </CardContent>
            <CardFooter className="flex flex-col gap-3">
              {/* On a phone the way to checkout stays fixed at the bottom edge. */}
              <div className="fixed inset-x-0 bottom-0 z-40 w-auto border-t bg-card/95 px-4 pt-3 pb-safe backdrop-blur md:static md:z-auto md:w-full md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
                <Button asChild className="h-12 w-full" size="lg">
                  <Link href={`/${shop}/checkout`} aria-disabled={isSyncing} onClick={event => { if (isSyncing) event.preventDefault(); }}>
                    <ShoppingBag className="mr-2 h-4 w-4" aria-hidden="true" />
                    Proceed to Checkout
                    <span className="ml-1 md:hidden">· {formatPrice(subtotal)}</span>
                  </Link>
                </Button>
              </div>
              <Button variant="outline" asChild className="w-full">
                <Link href={`/${shop}`}>
                  <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
                  Continue Shopping
                </Link>
              </Button>
            </CardFooter>
          </Card>
        </div>
      </div>
      {/* Keeps the end of the page clear of the fixed checkout button. */}
      <div className="h-20 md:hidden" aria-hidden="true" />
    </div>
  );
}
