'use client';

import { useEffect, useState, use } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
import { toast } from 'sonner';
import { useCartStore, useAuthStore } from '@/store';
import { useShop } from '@/components/shop/ShopContext';
import { shopApi, wishlistApi } from '@/lib/api';
import { Breadcrumb } from '@/components/common/Breadcrumb';
import { PriceDisplay } from '@/components/common/PriceDisplay';
import { SafeImage } from '@/components/common/SafeImage';
import { StockBadge } from '@/components/common/StockBadge';
import { QuantitySelector } from '@/components/common/QuantitySelector';
import { WhatsAppButton } from '@/components/common/WhatsAppButton';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { ErrorDisplay } from '@/components/common/ErrorDisplay';
import { ProductGrid } from '@/components/shop/ProductGrid';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Label } from '@/components/ui/label';
import { Heart, ShoppingCart, Share2, ChevronLeft, ChevronRight } from 'lucide-react';
import { pickRelatedProducts } from '@/lib/relatedProducts';
import { cn, safeImageUrl } from '@/lib/utils';
import type { Product } from '@/types';

interface ProductViewProps {
  params: Promise<{ shop: string; slug: string }>;
  // Loaded on the server. Without a product the browser loads both itself.
  initialProduct?: Product | null;
  initialRelatedProducts?: Product[];
}

export function ProductView({ params, initialProduct, initialRelatedProducts }: ProductViewProps) {
  const { shop: shopSlug, slug: productSlug } = use(params);
  const router = useRouter();

  const { currentShop } = useShop();
  const { addItem } = useCartStore();
  const { isAuthenticated } = useAuthStore();

  const [product, setProduct] = useState<Product | null>(initialProduct ?? null);
  const [relatedProducts, setRelatedProducts] = useState<Product[]>(initialRelatedProducts ?? []);
  const [isLoading, setIsLoading] = useState(initialProduct == null);
  const [error, setError] = useState<string | null>(null);

  // UI State
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [isAddingToCart, setIsAddingToCart] = useState(false);

  // Load product
  useEffect(() => {
    async function loadProduct() {
      if (!currentShop || initialProduct != null) return;

      setIsLoading(true);
      setError(null);

      const response = await shopApi.getProduct(currentShop.slug, productSlug);

      if (response.success && response.data) {
        setProduct(response.data);

        // Load related products (from same category if available)
        const params = new URLSearchParams();
        params.set('limit', '8');
        const relatedResponse = await shopApi.getProducts(currentShop.slug, params);
        if (relatedResponse.success && relatedResponse.data) {
          const filtered = pickRelatedProducts(relatedResponse.data.items, response.data);
          setRelatedProducts(filtered);
        }
      } else {
        setError(response.error?.message || 'Product not found');
      }

      setIsLoading(false);
    }

    loadProduct();
  }, [currentShop, productSlug, initialProduct]);

  const handleAddToCart = async () => {
    if (!product || product.stock <= 0) return;

    setIsAddingToCart(true);
    try {
      const added = await addItem(product, shopSlug, quantity);
      if (added) toast.success('Added to cart');
      else toast.error('Failed to add to cart');
    } finally {
      setIsAddingToCart(false);
    }
  };

  const handleAddToWishlist = async () => {
    if (!product) return;
    if (isAuthenticated) {
      const response = await wishlistApi.addToWishlist(product.id);
      if (response.success) {
        toast.success('Added to wishlist');
      } else {
        toast.error(response.error?.message || 'Failed to add to wishlist');
      }
    } else {
      toast.error('Login required to use wishlist');
      router.push(`/auth/login?redirect=${encodeURIComponent(`/${shopSlug}/product/${productSlug}`)}`);
    }
  };

  const handleShare = async () => {
    if (!product) return;

    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({
          title: product.name,
          text: product.description || '',
          url,
        });
        return;
      }

      await navigator.clipboard.writeText(url);
      toast.success('Product link copied');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      toast.error('Unable to share product');
    }
  };

  if (!currentShop) {
    return <PageLoader />;
  }

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <Skeleton className="h-6 w-64 mb-8" />
        <div className="grid md:grid-cols-2 gap-8">
          <Skeleton className="aspect-square w-full" />
          <div className="space-y-4">
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-6 w-1/4" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="container mx-auto px-4 py-8">
        <ErrorDisplay
          title="Product not found"
          message={error || 'The product you are looking for does not exist.'}
          onRetry={() => router.back()}
        />
      </div>
    );
  }

  // An unsafe or missing address becomes '' and shows the placeholder.
  const images = product.images?.length > 0
    ? product.images.map((image) => safeImageUrl(image, ''))
    : [''];

  return (
    <div className="container mx-auto px-4 py-4 md:py-8">
      {/* Breadcrumb */}
      <Breadcrumb
        items={[
          { label: currentShop.name, href: `/${shopSlug}` },
          { label: 'Products', href: `/${shopSlug}/category/all` },
          { label: product.name },
        ]}
        className="mb-4 md:mb-6"
      />

      <div className="grid gap-6 md:grid-cols-2 md:gap-8 lg:gap-12">
        {/* Image Gallery */}
        <div className="space-y-4">
          {/* Main Image */}
          <div className="relative aspect-square overflow-hidden rounded-2xl bg-muted">
            <SafeImage key={selectedImageIndex} src={images[selectedImageIndex]} alt={product.name} eager />

            {/* Navigation Arrows */}
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous picture"
                  onClick={() => setSelectedImageIndex(i => i === 0 ? images.length - 1 : i - 1)}
                  className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 hover:bg-white"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Next picture"
                  onClick={() => setSelectedImageIndex(i => i === images.length - 1 ? 0 : i + 1)}
                  className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 hover:bg-white"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
              </>
            )}
          </div>

          {/* Thumbnails */}
          {images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto">
              {images.map((img, index) => (
                <button
                  type="button"
                  key={index}
                  aria-label={`Show picture ${index + 1}`}
                  aria-pressed={selectedImageIndex === index}
                  onClick={() => setSelectedImageIndex(index)}
                  className={cn(
                    'h-16 w-16 shrink-0 overflow-hidden rounded-md border-2 md:h-20 md:w-20',
                    selectedImageIndex === index ? 'border-primary' : 'border-transparent'
                  )}
                >
                  <SafeImage src={img} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Info */}
        <div className="space-y-5 md:space-y-6">
          {/* Title */}
          <div>
            <h1 className="text-2xl md:text-3xl font-bold">{product.name}</h1>
            <div className="mt-3 flex flex-wrap gap-2 text-sm text-muted-foreground">
              {product.category && (
                <span>Category: {product.category.name}</span>
              )}
              {product.sku && (
                <span>SKU: {product.sku}</span>
              )}
            </div>
          </div>

          {/* Price & Stock */}
          <div className="flex items-center gap-4">
            <PriceDisplay
              price={product.price}
              comparePrice={product.compare_price}
              size="lg"
            />
            <StockBadge stock={product.stock} />
          </div>

          <Separator />

          {/* Quantity & Add to Cart */}
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <Label className="text-sm font-medium">Quantity:</Label>
              <QuantitySelector
                value={quantity}
                onChange={setQuantity}
                max={Math.min(product.stock, 10)}
                disabled={product.stock <= 0}
              />
            </div>

            {/* On a phone these actions stay fixed at the bottom edge while the page scrolls. */}
            <div className="fixed inset-x-0 bottom-0 z-40 flex gap-2 border-t bg-card/95 px-4 pt-3 pb-safe backdrop-blur md:static md:z-auto md:gap-3 md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
              <Button
                size="lg"
                className="h-12 flex-1"
                onClick={handleAddToCart}
                disabled={product.stock <= 0 || isAddingToCart}
              >
                <ShoppingCart className="h-5 w-5 mr-2" />
                {product.stock <= 0 ? 'Out of Stock' : 'Add to Cart'}
              </Button>

              <Button variant="outline" size="lg" className="h-12" aria-label="Add to wishlist" onClick={handleAddToWishlist}>
                <Heart className="h-5 w-5" aria-hidden="true" />
              </Button>

              <Button variant="outline" size="lg" className="h-12" aria-label="Share this product" onClick={handleShare}>
                <Share2 className="h-5 w-5" aria-hidden="true" />
              </Button>
            </div>

            {/* WhatsApp Inquiry */}
            {currentShop.whatsapp_number && (
              <WhatsAppButton
                phone={currentShop.whatsapp_number}
                message={`Hi, I'm interested in: ${product.name}`}
                variant="outline"
                className="w-full bg-transparent hover:bg-green-50 text-green-600 border-green-600"
              >
                Ask about this product on WhatsApp
              </WhatsAppButton>
            )}
          </div>

          <Separator />

          {/* Product Details Tabs */}
          <Tabs defaultValue="description">
            <TabsList>
              <TabsTrigger value="description">Description</TabsTrigger>
              <TabsTrigger value="details">Details</TabsTrigger>
              <TabsTrigger value="policy">Policy</TabsTrigger>
            </TabsList>

            <TabsContent value="description" className="mt-4">
              <p className="text-muted-foreground">
                {product.description || 'No description available.'}
              </p>
            </TabsContent>

            <TabsContent value="details" className="mt-4">
              <div className="space-y-4">
                <dl className="grid grid-cols-2 gap-3">
                  {product.category && (
                    <div>
                      <dt className="text-sm text-muted-foreground">Category</dt>
                      <dd className="font-medium">{product.category.name}</dd>
                    </div>
                  )}
                  {product.sku && (
                    <div>
                      <dt className="text-sm text-muted-foreground">SKU</dt>
                      <dd className="font-medium">{product.sku}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-sm text-muted-foreground">Stock</dt>
                    <dd className="font-medium">{product.stock} available</dd>
                  </div>
                  {Object.entries(product.attributes).map(([key, value]) => (
                    <div key={key}>
                      <dt className="text-sm text-muted-foreground capitalize">{key.replace(/_/g, ' ')}</dt>
                      <dd className="font-medium">{String(value)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </TabsContent>

            <TabsContent value="policy" className="mt-4">
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>Read this shop&apos;s policy before placing your order.</p>
                <Link href={`/${shopSlug}/policies/refund`} className="underline">
                  Refund and Cancellation Policy
                </Link>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </div>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <section className="mt-10 md:mt-16">
          <h2 className="mb-4 text-lg font-semibold md:mb-6 md:text-2xl">Related Products</h2>
          <ProductGrid products={relatedProducts} />
        </section>
      )}
      {/* Keeps the end of the page clear of the fixed action row. */}
      <div className="h-20 md:hidden" aria-hidden="true" />
    </div>
  );
}
