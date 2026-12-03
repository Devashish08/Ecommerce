'use client';

import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Search, ShoppingCart, Menu, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SafeImage } from '@/components/common/SafeImage';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useCartItemCount, useAuthStore } from '@/store';
import { useShop } from '@/components/shop/ShopContext';
import { OrdersPausedBanner } from '@/components/shop/OrdersPausedBanner';
import { safeImageUrl } from '@/lib/utils';

export function ShopHeader() {
  const t = useTranslations('Storefront.search');
  const tc = useTranslations('ShopChrome.header');
  const router = useRouter();
  const pathname = usePathname();
  const { shop } = useParams<{ shop: string }>();
  const { currentShop, categories } = useShop();
  const cartItemCount = useCartItemCount();
  const { isAuthenticated } = useAuthStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const shopSlug = shop || currentShop?.slug || '';
  const logoUrl = safeImageUrl(currentShop?.settings?.logo_url, '');
  const loginHref = `/auth/login?redirect=${encodeURIComponent(pathname || `/${shopSlug}`)}`;

  // On a page change Next keeps the scroll position while the top of the new
  // page counts as visible. It does not know that this sticky header covers
  // that part, so a small scroll offset would hide the start of the page.
  useEffect(() => {
    if (window.scrollY > 0 && window.scrollY < 200) window.scrollTo(0, 0);
  }, [pathname]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/${shopSlug}/search?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  return (
    <>
    <header className="sticky top-0 z-40 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto px-4">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2 md:h-16 md:flex-nowrap md:py-0">
          {/* Logo/Shop Name */}
          <Link href={`/${shopSlug}`} className="flex min-h-11 min-w-0 flex-1 basis-0 items-center gap-2 md:flex-none">
            {logoUrl ? (
              <span className="block h-9 w-9 shrink-0 overflow-hidden rounded-md border bg-card">
                <SafeImage src={logoUrl} alt="" eager width={96} />
              </span>
            ) : null}
            <span className="truncate text-lg font-bold md:text-xl">{currentShop?.name || tc('shopFallback')}</span>
          </Link>

          {/* Search: a row of its own on a phone, between name and actions on a wide screen */}
          <form onSubmit={handleSearch} className="order-last w-full md:order-none md:max-w-md md:flex-1">
            <div className="relative w-full">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                type="search"
                enterKeyHint="search"
                aria-label={t('label')}
                placeholder={t('placeholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="rounded-full bg-muted/60 pl-10"
              />
            </div>
          </form>

          {/* Actions */}
          <div className="flex shrink-0 items-center gap-1 md:gap-2">
            {/* Cart */}
            <Button asChild variant="ghost" size="icon" className="relative">
              <Link href={`/${shopSlug}/cart`} aria-label={tc('cart')}>
                <ShoppingCart className="h-5 w-5" />
                {cartItemCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-primary text-primary-foreground text-xs flex items-center justify-center">
                    {cartItemCount > 99 ? '99+' : cartItemCount}
                  </span>
                )}
              </Link>
            </Button>

            {/* Account */}
            {isAuthenticated ? (
              <Button asChild variant="ghost" size="icon">
                <Link href="/account" aria-label={tc('myAccountLabel')}>
                  <User className="h-5 w-5" />
                </Link>
              </Button>
            ) : (
              <Button asChild variant="ghost" size="sm" className="hidden sm:flex">
                <Link href={loginHref}>
                  {tc('login')}
                </Link>
              </Button>
            )}

            {/* Mobile Menu */}
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild className="md:hidden">
                <Button variant="ghost" size="icon" aria-label={tc('openMenu')}>
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[300px] sm:w-[400px]">
                <SheetTitle className="sr-only">{tc('menuTitle')}</SheetTitle>
                <SheetDescription className="sr-only">
                  {tc('menuDescription')}
                </SheetDescription>
                <nav className="flex flex-col gap-4 mt-8">
                  {/* Categories */}
                  <div className="border-t pt-4">
                    <h3 className="font-semibold mb-2">{tc('categories')}</h3>
                    <ul className="space-y-2">
                      {categories.map((category) => (
                        <li key={category.id}>
                          <Link
                            href={`/${shopSlug}/category/${category.slug}`}
                            className="text-muted-foreground hover:text-foreground"
                            onClick={() => setMobileMenuOpen(false)}
                          >
                            {category.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Account Links */}
                  <div className="border-t pt-4">
                    {isAuthenticated ? (
                      <ul className="space-y-2">
                        <li>
                          <Link href="/account" onClick={() => setMobileMenuOpen(false)}>
                            {tc('myAccount')}
                          </Link>
                        </li>
                        <li>
                          <Link href="/account/orders" onClick={() => setMobileMenuOpen(false)}>
                            {tc('myOrders')}
                          </Link>
                        </li>
                        <li>
                          <Link href="/account/wishlist" onClick={() => setMobileMenuOpen(false)}>
                            {tc('wishlist')}
                          </Link>
                        </li>
                      </ul>
                    ) : (
                      <Button asChild className="w-full">
                        <Link href={loginHref} onClick={() => setMobileMenuOpen(false)}>{tc('loginSignUp')}</Link>
                      </Button>
                    )}
                  </div>
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>

        {/* Category Navigation - Desktop */}
        <nav className="hidden md:flex h-10 items-center gap-6 text-sm">
          <Link
            href={`/${shopSlug}`}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            {tc('allProducts')}
          </Link>
          {categories.slice(0, 6).map((category) => (
            <Link
              key={category.id}
              href={`/${shopSlug}/category/${category.slug}`}
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              {category.name}
            </Link>
          ))}
          {categories.length > 6 && (
            <span className="text-muted-foreground">{tc('moreCategories', { count: categories.length - 6 })}</span>
          )}
        </nav>
      </div>
    </header>
    <OrdersPausedBanner variant="strip" />
    </>
  );
}
