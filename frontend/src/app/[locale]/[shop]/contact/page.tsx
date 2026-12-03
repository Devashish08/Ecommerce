'use client';

import { MessageCircle, MapPin, Phone, Store } from 'lucide-react';
import { useShop } from '@/components/shop/ShopContext';
import { formatIndianPhone, getWhatsAppLink, normalizeIndianMobile10 } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default function ShopContactPage() {
  const { currentShop } = useShop();
  const phone = normalizeIndianMobile10(currentShop?.whatsapp_number || '');

  return (
    <div className="container mx-auto max-w-4xl px-4 py-10">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Contact {currentShop?.name || 'Shop'}</h1>
        <p className="text-muted-foreground">
          Reach the shop for order questions, returns, pickup details, and product support.
        </p>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageCircle className="h-4 w-4" />
              WhatsApp
            </CardTitle>
          </CardHeader>
          <CardContent>
            {currentShop?.whatsapp_number ? (
              <Button asChild className="bg-green-600 hover:bg-green-700">
                <a
                  href={getWhatsAppLink(
                    currentShop.whatsapp_number,
                    `Hi, I need support from ${currentShop.name}`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Chat on WhatsApp
                </a>
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">WhatsApp support is not configured.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Phone className="h-4 w-4" />
              Phone
            </CardTitle>
          </CardHeader>
          <CardContent>
            {phone ? (
              <a className="font-medium" href={`tel:+91${phone}`}>
                {formatIndianPhone(phone)}
              </a>
            ) : (
              <p className="text-sm text-muted-foreground">Phone support is not configured.</p>
            )}
          </CardContent>
        </Card>

        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Store className="h-4 w-4" />
              Store
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {currentShop?.address ? (
              <div className="flex items-start gap-2">
                <MapPin className="mt-1 h-4 w-4 text-muted-foreground" />
                <p>
                  {currentShop.address}
                  {currentShop.city ? `, ${currentShop.city}` : ''}
                  {currentShop.pincode ? ` - ${currentShop.pincode}` : ''}
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Store address is not configured.</p>
            )}
            {currentShop?.settings?.pickup_hours && (
              <p className="text-sm text-muted-foreground">
                Pickup hours: {currentShop.settings.pickup_hours}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
