'use client';

import { Mail, MessageCircle, MapPin, Phone, Store } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { InquiryForm } from '@/components/shop/InquiryForm';
import { useShop } from '@/components/shop/ShopContext';
import { useAuthStore } from '@/store';
import { formatIndianPhone, getWhatsAppLink, normalizeIndianMobile10 } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default function ShopContactPage() {
  const t = useTranslations('Contact');
  const { currentShop } = useShop();
  const user = useAuthStore((state) => state.user);
  const phone = normalizeIndianMobile10(currentShop?.whatsapp_number || '');

  return (
    <div className="container mx-auto max-w-4xl px-4 py-10">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">{t('title', { name: currentShop?.name || t('shopFallback') })}</h1>
        <p className="text-muted-foreground">
          {t('intro')}
        </p>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageCircle className="h-4 w-4" />
              {t('whatsapp')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {currentShop?.whatsapp_number ? (
              <Button asChild className="bg-green-600 hover:bg-green-700">
                <a
                  href={getWhatsAppLink(
                    currentShop.whatsapp_number,
                    t('whatsAppMessage', { name: currentShop.name })
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t('chatOnWhatsApp')}
                </a>
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">{t('whatsappMissing')}</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Phone className="h-4 w-4" />
              {t('phone')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {phone ? (
              <a className="font-medium" href={`tel:+91${phone}`}>
                {formatIndianPhone(phone)}
              </a>
            ) : (
              <p className="text-sm text-muted-foreground">{t('phoneMissing')}</p>
            )}
          </CardContent>
        </Card>

        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Store className="h-4 w-4" />
              {t('store')}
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
              <p className="text-sm text-muted-foreground">{t('addressMissing')}</p>
            )}
            {currentShop?.settings?.pickup_hours && (
              <p className="text-sm text-muted-foreground">
                {t('pickupHours', { hours: currentShop.settings.pickup_hours })}
              </p>
            )}
          </CardContent>
        </Card>

        {currentShop && (
          <Card className="md:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Mail className="h-4 w-4" />
                {t('formTitle')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {/* The key fills the form again when the sign-in state arrives after the first render. */}
              <InquiryForm
                key={user?.id ?? 'guest'}
                shopSlug={currentShop.slug}
                defaultName={user?.name ?? ''}
                defaultPhone={user?.phone ?? ''}
              />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
