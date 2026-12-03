'use client';

/* eslint-disable @next/next/no-img-element */

import { useEffect, useState, use } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
import { toast } from 'sonner';
import { useCartStore, useAuthStore } from '@/store';
import { useShop } from '@/components/shop/ShopContext';
import { shopApi, wishlistApi } from '@/lib/api';
import { Breadcrumb } from '@/components/common/Breadcrumb';
import { PriceDisplay } from '@/components/common/PriceDisplay';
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
import { cn, safeImageUrl } from '@/lib/utils';
import type { Product } from '@/types';

interface ProductPageProps {
  params: Promise<{ shop: string; slug: string }>;
}

export default function ProductPage({ params }: ProductPageProps) {
  const { shop: shopSlug, slug: productSlug } = use(params);
  const router = useRouter();

  const { currentShop } = useShop();
  const { addItem } = useCartStore();
  const { isAuthenticated } = useAuthStore();

  const [product, setProduct] = useState<Product | null>(null);
  const [relatedProducts, setRelatedProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // UI State
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [isAddingToCart, setIsAddingToCart] = useState(false);

  // Load product
  useEffect(() => {
    async function loadProduct() {
      if (!currentShop) return;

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
          // Filter out current product and prefer same category
          const filtered = relatedResponse.data.items
            .filter(p => p.id !== response.data!.id)
            .sort((a, b) => {
              // Prioritize same category
              const aMatch = a.category_id === response.data!.category_id ? 1 : 0;
              const bMatch = b.category_id === response.data!.category_id ? 1 : 0;
              return bMatch - aMatch;
            })
            .slice(0, 4);
          setRelatedProducts(filtered);
        }
      } else {
        setError(response.error?.message || 'Product not found');
      }

      setIsLoading(false);
    }

    loadProduct();
  }, [currentShop, productSlug]);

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

  const fallbackImage = 'https://placehold.co/600x600/e2e8f0/64748b?text=No+Image';
  const images = product.images?.length > 0
    ? product.images.map((image) => safeImageUrl(image, fallbackImage))
    : [fallbackImage];

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Breadcrumb */}
      <Breadcrumb
        items={[
          { label: currentShop.name, href: `/${shopSlug}` },
          { label: 'Products', href: `/${shopSlug}/category/all` },
          { label: product.name },
        ]}
        className="mb-6"
      />

      <div className="grid md:grid-cols-2 gap-8 lg:gap-12">
        {/* Image Gallery */}
        <div className="space-y-4">
          {/* Main Image */}
          <div className="relative aspect-square overflow-hidden rounded-lg bg-muted">
            <img
              src={images[selectedImageIndex]}
              alt={product.name}
              className="object-cover w-full h-full"
            />

            {/* Navigation Arrows */}
            {images.length > 1 && (
              <>
                <button
                  onClick={() => setSelectedImageIndex(i => i === 0 ? images.length - 1 : i - 1)}
                  className="absolute left-2 top-1/2 -translate-y-1/2 bg-white/80 hover:bg-white rounded-full p-2"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  onClick={() => setSelectedImageIndex(i => i === images.length - 1 ? 0 : i + 1)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 bg-white/80 hover:bg-white rounded-full p-2"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            )}
          </div>

          {/* Thumbnails */}
          {images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto">
              {images.map((img, index) => (
                <button
                  key={index}
                  onClick={() => setSelectedImageIndex(index)}
                  className={cn(
                    'shrink-0 w-20 h-20 rounded-md overflow-hidden border-2',
                    selectedImageIndex === index ? 'border-primary' : 'border-transparent'
                  )}
                >
                  <img src={img} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Info */}
        <div className="space-y-6">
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

            <div className="flex gap-3">
              <Button
                size="lg"
                className="flex-1"
                onClick={handleAddToCart}
                disabled={product.stock <= 0 || isAddingToCart}
              >
                <ShoppingCart className="h-5 w-5 mr-2" />
                {product.stock <= 0 ? 'Out of Stock' : 'Add to Cart'}
              </Button>

              <Button variant="outline" size="lg" onClick={handleAddToWishlist}>
                <Heart className="h-5 w-5" />
              </Button>

              <Button variant="outline" size="lg" onClick={handleShare}>
                <Share2 className="h-5 w-5" />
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
        <section className="mt-16">
          <h2 className="text-2xl font-semibold mb-6">Related Products</h2>
          <ProductGrid products={relatedProducts} />
        </section>
      )}
    </div>
  );
}
