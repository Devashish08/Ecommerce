'use client';

import { Link } from '@/i18n/navigation';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { useParams } from 'next/navigation';
import { Phone, MapPin, MessageCircle } from 'lucide-react';
import { useShop } from '@/components/shop/ShopContext';
import { useBottomBarVisible } from '@/components/shop/CartBar';
import { cn, formatIndianPhone, getWhatsAppLink, normalizeIndianMobile10 } from '@/lib/utils';

export function ShopFooter() {
  const { currentShop } = useShop();
  const bottomBarVisible = useBottomBarVisible();
  const { shop } = useParams<{ shop: string }>();
  const shopSlug = shop || currentShop?.slug || '';
  const phone = normalizeIndianMobile10(currentShop?.whatsapp_number || '');

  return (
    <footer className="border-t bg-muted/50">
      <div className="container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {/* Shop Info */}
          <div>
            <h3 className="font-semibold mb-4">{currentShop?.name || 'Shop'}</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Welcome to our shop
            </p>
            {currentShop?.whatsapp_number && (
              <a
                href={getWhatsAppLink(currentShop.whatsapp_number)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-sm text-green-600 hover:text-green-700"
              >
                <MessageCircle className="h-4 w-4" />
                Chat on WhatsApp
              </a>
            )}
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="font-semibold mb-4">Quick Links</h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link href={`/${shopSlug}`} className="text-muted-foreground hover:text-foreground">
                  All Products
                </Link>
              </li>
              <li>
                <Link href={`/${shopSlug}/cart`} className="text-muted-foreground hover:text-foreground">
                  Cart
                </Link>
              </li>
              <li>
                <Link href="/account/orders" className="text-muted-foreground hover:text-foreground">
                  Track Order
                </Link>
              </li>
              <li>
                <Link href={`/${shopSlug}/contact`} className="text-muted-foreground hover:text-foreground">
                  Contact Us
                </Link>
              </li>
            </ul>
          </div>

          {/* Policies */}
          <div>
            <h3 className="font-semibold mb-4">Policies</h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link href={`/${shopSlug}/policies/terms`} className="text-muted-foreground hover:text-foreground">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link href={`/${shopSlug}/policies/privacy`} className="text-muted-foreground hover:text-foreground">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href={`/${shopSlug}/policies/refund`} className="text-muted-foreground hover:text-foreground">
                  Refund Policy
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h3 className="font-semibold mb-4">Contact</h3>
            <ul className="space-y-3 text-sm">
              {phone && (
                <li className="flex items-center gap-2 text-muted-foreground">
                  <Phone className="h-4 w-4" />
                  <a href={`tel:+91${phone}`}>{formatIndianPhone(phone)}</a>
                </li>
              )}
              {currentShop?.address && (
                <li className="flex items-start gap-2 text-muted-foreground">
                  <MapPin className="h-4 w-4 mt-0.5" />
                  <span>{currentShop.address}{currentShop.city ? `, ${currentShop.city}` : ''}{currentShop.pincode ? ` - ${currentShop.pincode}` : ''}</span>
                </li>
              )}
            </ul>
          </div>
        </div>

        {/* Copyright */}
        <div className="border-t mt-8 pt-4 flex flex-col items-center gap-4 text-sm text-muted-foreground sm:flex-row sm:justify-between">
          <p>&copy; {new Date().getFullYear()} {currentShop?.name}. All rights reserved.</p>
          <LanguageSwitcher />
        </div>
      </div>

      {/* Floating WhatsApp Button */}
      {currentShop?.whatsapp_number && (
        <button
          onClick={() => window.open(getWhatsAppLink(currentShop.whatsapp_number!, `Hi, I'm interested in products from ${currentShop.name}`), '_blank')}
          className={cn(
            'fixed right-4 z-50 rounded-full bg-green-600 p-3.5 text-white shadow-lg transition-transform hover:scale-110 hover:bg-green-700 md:bottom-6 md:right-6 md:p-4',
            // On a phone the cart bar or the product action row owns the bottom edge.
            bottomBarVisible ? 'bottom-24' : 'bottom-6',
          )}
          aria-label="Contact on WhatsApp"
        >
          <MessageCircle className="h-6 w-6" />
        </button>
      )}
    </footer>
  );
}
