'use client';

import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Search, ShoppingCart, Menu, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useCartItemCount, useAuthStore } from '@/store';
import { useShop } from '@/components/shop/ShopContext';

export function ShopHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const { shop } = useParams<{ shop: string }>();
  const { currentShop, categories } = useShop();
  const cartItemCount = useCartItemCount();
  const { isAuthenticated } = useAuthStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const shopSlug = shop || currentShop?.slug || '';
  const loginHref = `/auth/login?redirect=${encodeURIComponent(pathname || `/${shopSlug}`)}`;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/${shopSlug}/search?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto px-4">
        {/* Top bar */}
        <div className="flex h-16 items-center justify-between gap-4">
          {/* Logo/Shop Name */}
          <Link href={`/${shopSlug}`} className="flex items-center gap-2">
            <span className="text-xl font-bold">{currentShop?.name || 'Shop'}</span>
          </Link>

          {/* Search - Desktop */}
          <form onSubmit={handleSearch} className="hidden md:flex flex-1 max-w-md">
            <div className="relative w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="search"
                aria-label="Search products"
                placeholder="Search products..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
          </form>

          {/* Actions */}
          <div className="flex items-center gap-2">
            {/* Cart */}
            <Button asChild variant="ghost" size="icon" className="relative">
              <Link href={`/${shopSlug}/cart`} aria-label="Cart">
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
                <Link href="/account" aria-label="My account">
                  <User className="h-5 w-5" />
                </Link>
              </Button>
            ) : (
              <Button asChild variant="ghost" size="sm" className="hidden sm:flex">
                <Link href={loginHref}>
                  Login
                </Link>
              </Button>
            )}

            {/* Mobile Menu */}
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild className="md:hidden">
                <Button variant="ghost" size="icon" aria-label="Open shop menu">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[300px] sm:w-[400px]">
                <SheetTitle className="sr-only">Shop menu</SheetTitle>
                <SheetDescription className="sr-only">
                  Search products, browse categories, and open account links.
                </SheetDescription>
                <nav className="flex flex-col gap-4 mt-8">
                  {/* Mobile Search */}
                  <form onSubmit={handleSearch}>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        type="search"
                        aria-label="Search products"
                        placeholder="Search products..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-10"
                      />
                    </div>
                  </form>

                  {/* Categories */}
                  <div className="border-t pt-4">
                    <h3 className="font-semibold mb-2">Categories</h3>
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
                            My Account
                          </Link>
                        </li>
                        <li>
                          <Link href="/account/orders" onClick={() => setMobileMenuOpen(false)}>
                            My Orders
                          </Link>
                        </li>
                        <li>
                          <Link href="/account/wishlist" onClick={() => setMobileMenuOpen(false)}>
                            Wishlist
                          </Link>
                        </li>
                      </ul>
                    ) : (
                      <Button asChild className="w-full">
                        <Link href={loginHref} onClick={() => setMobileMenuOpen(false)}>Login / Sign Up</Link>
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
            All Products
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
            <span className="text-muted-foreground">+{categories.length - 6} more</span>
          )}
        </nav>
      </div>
    </header>
  );
}
